use crate::config::{
    default_isolated_sdk_dir, host_abi, host_sdk_arch, scrcpy_server_path, SCRCPY_VERSION,
};
use crate::preflight::inspect_sdk_components;
use futures_util::StreamExt;
use quick_xml::events::Event;
use quick_xml::Reader;
use serde::{Deserialize, Serialize};
use sha1::{Digest as Sha1Digest, Sha1};
use sha2::{Digest as Sha2Digest, Sha256};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};

const REPO_BASE_URL: &str = "https://dl.google.com/android/repository/";
const REPO_XML_URL: &str = "https://dl.google.com/android/repository/repository2-3.xml";
const PLAYSTORE_BASE_URL: &str =
    "https://dl.google.com/android/repository/sys-img/google_apis_playstore/";
const PLAYSTORE_XML_URL: &str =
    "https://dl.google.com/android/repository/sys-img/google_apis_playstore/sys-img2-3.xml";
const SCRCPY_SERVER_SHA256: &str =
    "958f0944a62f23b1f33a16e9eb14844c1a04b882ca175a738c16d23cb22b86c0";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub step: String,
    pub label: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f64,
    pub status: String, // "downloading" | "extracting" | "done" | "error"
}

#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedPackage {
    pub path: String,
    pub url: String,
    pub size: u64,
    pub sha1: Option<String>,
}

/// Parses Google Android SDK repository XML (repository2-3.xml or sys-img2-3.xml)
/// and resolves the download archive URL for the given package path, host OS, and optional host arch.
pub fn parse_repo_package(
    xml: &str,
    target_path: &str,
    base_url: &str,
    host_os_filter: Option<&str>,
    host_arch_filter: Option<&str>,
) -> Result<ResolvedPackage, String> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);

    let mut buf = Vec::new();
    let mut in_target_package = false;
    let mut pkg_is_stable = true;
    let mut in_archive = false;
    let mut in_complete = false;
    let mut current_tag = String::new();

    let mut archive_host_os: Option<String> = None;
    let mut archive_host_arch: Option<String> = None;
    let mut archive_url: Option<String> = None;
    let mut archive_size: u64 = 0;
    let mut archive_sha1: Option<String> = None;

    let mut matched: Option<ResolvedPackage> = None;
    let mut matched_is_stable = false;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                let local_name = name.rsplit(':').next().unwrap_or(&name).to_string();

                if local_name == "remotePackage" {
                    let mut pkg_path = String::new();
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"path" {
                            pkg_path = String::from_utf8_lossy(&attr.value).to_string();
                        }
                    }
                    in_target_package = pkg_path == target_path;
                    pkg_is_stable = true;
                } else if in_target_package && local_name == "channelRef" {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"ref" {
                            let ch = String::from_utf8_lossy(&attr.value);
                            pkg_is_stable = ch == "channel-0";
                        }
                    }
                } else if in_target_package && local_name == "archive" {
                    in_archive = true;
                    in_complete = false;
                    archive_host_os = None;
                    archive_host_arch = None;
                    archive_url = None;
                    archive_size = 0;
                    archive_sha1 = None;
                } else if in_archive && local_name == "complete" {
                    in_complete = true;
                } else if in_archive {
                    current_tag = local_name;
                }
            }
            Ok(Event::Empty(ref e)) => {
                if in_target_package {
                    let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                    let local_name = name.rsplit(':').next().unwrap_or(&name).to_string();
                    if local_name == "channelRef" {
                        for attr in e.attributes().flatten() {
                            if attr.key.as_ref() == b"ref" {
                                let ch = String::from_utf8_lossy(&attr.value);
                                pkg_is_stable = ch == "channel-0";
                            }
                        }
                    }
                }
            }
            Ok(Event::Text(ref e)) => {
                if in_archive {
                    let text = e.unescape().unwrap_or_default().trim().to_string();
                    match current_tag.as_str() {
                        "host-os" => archive_host_os = Some(text),
                        "host-arch" => archive_host_arch = Some(text),
                        "url" if in_complete => archive_url = Some(text),
                        "size" if in_complete => archive_size = text.parse::<u64>().unwrap_or(0),
                        "checksum" if in_complete => archive_sha1 = Some(text),
                        _ => {}
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                let name = String::from_utf8_lossy(e.name().as_ref()).to_string();
                let local_name = name.rsplit(':').next().unwrap_or(&name).to_string();

                if local_name == "remotePackage" {
                    in_target_package = false;
                } else if local_name == "complete" && in_archive {
                    in_complete = false;
                } else if local_name == "archive" && in_archive {
                    in_archive = false;
                    in_complete = false;
                    let os_matches = match (&archive_host_os, host_os_filter) {
                        (None, _) => true,
                        (Some(found), Some(want)) => found.eq_ignore_ascii_case(want),
                        (Some(_), None) => true,
                    };
                    let arch_matches = match (&archive_host_arch, host_arch_filter) {
                        (None, _) => true,
                        (Some(found), Some(want)) => found.eq_ignore_ascii_case(want),
                        (Some(_), None) => true,
                    };
                    if os_matches
                        && arch_matches
                        && (matched.is_none() || (pkg_is_stable && !matched_is_stable) || pkg_is_stable)
                    {
                        if let Some(rel_or_abs) = archive_url.take() {
                            let full_url = if rel_or_abs.starts_with("http://")
                                || rel_or_abs.starts_with("https://")
                            {
                                rel_or_abs
                            } else {
                                format!("{}{}", base_url, rel_or_abs)
                            };
                            matched = Some(ResolvedPackage {
                                path: target_path.to_string(),
                                url: full_url,
                                size: archive_size,
                                sha1: archive_sha1.take(),
                            });
                            matched_is_stable = pkg_is_stable;
                        }
                    }
                }
                current_tag.clear();
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(format!("XML parse error: {}", e)),
            _ => {}
        }
        buf.clear();
    }

    matched.ok_or_else(|| format!("Package '{}' not found in Google SDK repository", target_path))
}

fn emit_progress(
    app: &AppHandle,
    step: &str,
    label: &str,
    downloaded: u64,
    total: u64,
    status: &str,
) {
    let percent = if total > 0 {
        ((downloaded as f64 / total as f64) * 100.0).min(100.0)
    } else if status == "done" {
        100.0
    } else {
        0.0
    };
    let _ = app.emit(
        "provisioning-progress",
        DownloadProgressEvent {
            step: step.to_string(),
            label: label.to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total,
            percent,
            status: status.to_string(),
        },
    );
}

async fn download_file(
    client: &reqwest::Client,
    app: &AppHandle,
    step: &str,
    label: &str,
    url: &str,
    dest: &Path,
    expected_size: u64,
    expected_sha1: Option<&str>,
    expected_sha256: Option<&str>,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Create dir failed: {}", e))?;
    }

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download request failed ({}): {}", url, e))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {} downloading {}", resp.status(), url));
    }

    let part_path = dest.with_extension("part");
    let total = resp.content_length().unwrap_or(expected_size);
    let mut file = File::create(&part_path).map_err(|e| format!("Create file failed: {}", e))?;
    let mut sha1_hasher = Sha1::new();
    let mut sha256_hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit: u64 = 0;
    let mut stream = resp.bytes_stream();

    emit_progress(app, step, label, 0, total, "downloading");

    while let Some(chunk_res) = stream.next().await {
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                drop(file);
                let _ = fs::remove_file(&part_path);
                return Err(format!("Stream read error: {}", e));
            }
        };
        if let Err(e) = file.write_all(&chunk) {
            drop(file);
            let _ = fs::remove_file(&part_path);
            return Err(format!("Disk write error: {}", e));
        }
        if expected_sha1.is_some() {
            Sha1Digest::update(&mut sha1_hasher, &chunk);
        }
        if expected_sha256.is_some() {
            Sha2Digest::update(&mut sha256_hasher, &chunk);
        }
        downloaded += chunk.len() as u64;

        if downloaded - last_emit >= 512 * 1024 || (total > 0 && downloaded >= total) {
            last_emit = downloaded;
            emit_progress(app, step, label, downloaded, total, "downloading");
        }
    }
    drop(file);

    if let Some(want_sha1) = expected_sha1 {
        let actual = hex::encode(Sha1Digest::finalize(sha1_hasher));
        if !actual.eq_ignore_ascii_case(want_sha1) {
            let _ = fs::remove_file(&part_path);
            return Err(format!(
                "SHA-1 mismatch for {}: expected {}, got {}",
                label, want_sha1, actual
            ));
        }
    }

    if let Some(want_sha256) = expected_sha256 {
        let actual = hex::encode(Sha2Digest::finalize(sha256_hasher));
        if !actual.eq_ignore_ascii_case(want_sha256) {
            let _ = fs::remove_file(&part_path);
            return Err(format!(
                "SHA-256 mismatch for {}: expected {}, got {}",
                label, want_sha256, actual
            ));
        }
    }

    let _ = fs::remove_file(dest);
    fs::rename(&part_path, dest).map_err(|e| {
        let _ = fs::remove_file(&part_path);
        format!("Finalize downloaded file failed: {}", e)
    })?;

    Ok(())
}

#[cfg_attr(not(unix), allow(dead_code))]
fn normalize_lexical(path: &Path) -> PathBuf {
    use std::path::Component;
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

#[cfg_attr(not(unix), allow(dead_code))]
fn is_safe_symlink_target(dest_dir: &Path, link_path: &Path, target: &str) -> bool {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return false;
    }
    let target_path = Path::new(trimmed);
    if target_path.is_absolute() || trimmed.starts_with('/') || trimmed.starts_with('\\') {
        return false;
    }
    let Some(parent) = link_path.parent() else {
        return false;
    };
    let norm_dest = normalize_lexical(dest_dir);
    let norm_resolved = normalize_lexical(&parent.join(target_path));
    norm_resolved.starts_with(&norm_dest)
}

fn extract_zip_sync(zip_path: &Path, dest_dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dest_dir).map_err(|e| format!("Create extract dir failed: {}", e))?;
    let file = File::open(zip_path).map_err(|e| format!("Open zip failed: {}", e))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Invalid zip: {}", e))?;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Zip entry error: {}", e))?;
        let Some(rel_path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out_path = dest_dir.join(rel_path);

        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| format!("Mkdir failed: {}", e))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("Mkdir failed: {}", e))?;
            }
            #[cfg(unix)]
            if entry.is_symlink() {
                let mut target = String::new();
                io::Read::read_to_string(&mut entry, &mut target)
                    .map_err(|e| format!("Read symlink target failed: {}", e))?;
                let trimmed = target.trim();
                if !is_safe_symlink_target(dest_dir, &out_path, trimmed) {
                    return Err(format!("Unsafe symlink target in archive: {}", trimmed));
                }
                let _ = fs::remove_file(&out_path);
                std::os::unix::fs::symlink(trimmed, &out_path)
                    .map_err(|e| format!("Create symlink failed: {}", e))?;
                continue;
            }
            let mut outfile =
                File::create(&out_path).map_err(|e| format!("Create extracted file failed: {}", e))?;
            io::copy(&mut entry, &mut outfile).map_err(|e| format!("Extract copy failed: {}", e))?;
            #[cfg(unix)]
            if let Some(mode) = entry.unix_mode() {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&out_path, fs::Permissions::from_mode(mode));
            }
        }
    }
    Ok(())
}

pub async fn provision_sdk(
    app: AppHandle,
    sdk_root: PathBuf,
    api_level: u32,
) -> Result<(), String> {
    fs::create_dir_all(&sdk_root).map_err(|e| format!("Create SDK root failed: {}", e))?;
    let temp_dir = sdk_root.join(".droidy_tmp");
    fs::create_dir_all(&temp_dir).map_err(|e| format!("Create temp dir failed: {}", e))?;

    let status = inspect_sdk_components(&sdk_root);
    let client = reqwest::Client::builder()
        .user_agent("Droidy/0.1")
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    let host_os = if cfg!(target_os = "windows") {
        Some("windows")
    } else if cfg!(target_os = "macos") {
        Some("macosx")
    } else {
        Some("linux")
    };
    let host_arch = Some(host_sdk_arch());

    // 1. Fetch main repository XML if emulator or platform-tools missing
    if !status.has_platform_tools || !status.has_emulator {
        emit_progress(&app, "repo", "Google SDK 저장소 목록 확인 중...", 0, 0, "downloading");
        let repo_resp = client
            .get(REPO_XML_URL)
            .send()
            .await
            .map_err(|e| format!("Failed to fetch Google repo XML: {}", e))?;
        if !repo_resp.status().is_success() {
            return Err(format!("HTTP {} fetching Google repo XML", repo_resp.status()));
        }
        let repo_xml = repo_resp
            .text()
            .await
            .map_err(|e| format!("Failed to read repo XML: {}", e))?;

        if !status.has_platform_tools {
            let pkg = parse_repo_package(&repo_xml, "platform-tools", REPO_BASE_URL, host_os, host_arch)?;
            let zip_path = temp_dir.join("platform-tools.zip");
            download_file(
                &client,
                &app,
                "platform-tools",
                "ADB & Platform Tools 다운로드 중...",
                &pkg.url,
                &zip_path,
                pkg.size,
                pkg.sha1.as_deref(),
                None,
            )
            .await?;
            emit_progress(&app, "platform-tools", "Platform Tools 압축 해제 중...", 1, 1, "extracting");
            let dest = sdk_root.clone();
            let zp = zip_path.clone();
            tokio::task::spawn_blocking(move || extract_zip_sync(&zp, &dest))
                .await
                .map_err(|e| format!("Join error: {}", e))??;
            let _ = fs::remove_file(&zip_path);
            emit_progress(&app, "platform-tools", "Platform Tools 설치 완료", 1, 1, "done");
        }

        if !status.has_emulator {
            let pkg = parse_repo_package(&repo_xml, "emulator", REPO_BASE_URL, host_os, host_arch)?;
            let zip_path = temp_dir.join("emulator.zip");
            download_file(
                &client,
                &app,
                "emulator",
                "Android Emulator (QEMU) 엔진 다운로드 중...",
                &pkg.url,
                &zip_path,
                pkg.size,
                pkg.sha1.as_deref(),
                None,
            )
            .await?;
            emit_progress(&app, "emulator", "Emulator 엔진 압축 해제 중...", 1, 1, "extracting");
            let emu_dir = sdk_root.join("emulator");
            if emu_dir.exists() {
                let _ = fs::remove_dir_all(&emu_dir);
            }
            let dest = sdk_root.clone();
            let zp = zip_path.clone();
            tokio::task::spawn_blocking(move || extract_zip_sync(&zp, &dest))
                .await
                .map_err(|e| format!("Join error: {}", e))??;
            let _ = fs::remove_file(&zip_path);
            emit_progress(&app, "emulator", "Emulator 엔진 설치 완료", 1, 1, "done");
        }
    }

    // 2. Fetch Play Store system image if missing
    let abi = host_abi();
    let has_target_sysimg = match api_level {
        30 => status.has_android_30,
        33 => status.has_android_33,
        _ => sdk_root
            .join(format!("system-images/android-{}/google_apis_playstore/{}/system.img", api_level, abi))
            .exists(),
    };

    if !has_target_sysimg {
        emit_progress(&app, "sysimg", "Play Store 시스템 이미지 정보 확인 중...", 0, 0, "downloading");
        let sysimg_resp = client
            .get(PLAYSTORE_XML_URL)
            .send()
            .await
            .map_err(|e| format!("Failed to fetch Play Store sys-img XML: {}", e))?;
        if !sysimg_resp.status().is_success() {
            return Err(format!("HTTP {} fetching Play Store sys-img XML", sysimg_resp.status()));
        }
        let sysimg_xml = sysimg_resp
            .text()
            .await
            .map_err(|e| format!("Failed to read sys-img XML: {}", e))?;

        let target_key = format!(
            "system-images;android-{};google_apis_playstore;{}",
            api_level, abi
        );
        let pkg = parse_repo_package(&sysimg_xml, &target_key, PLAYSTORE_BASE_URL, host_os, host_arch)?;
        let zip_path = temp_dir.join(format!("sysimg-android-{}.zip", api_level));

        download_file(
            &client,
            &app,
            "sysimg",
            &format!("Android {} (Play Store 내장) 시스템 이미지 다운로드 중...", if api_level == 30 { "11" } else { "13" }),
            &pkg.url,
            &zip_path,
            pkg.size,
            pkg.sha1.as_deref(),
            None,
        )
        .await?;

        emit_progress(&app, "sysimg", "시스템 이미지 압축 해제 중 (잠시 소요됩니다)...", 1, 1, "extracting");
        let dest = sdk_root
            .join("system-images")
            .join(format!("android-{}", api_level))
            .join("google_apis_playstore");
        if sdk_root == default_isolated_sdk_dir() {
            let opposite_abi = if abi == "arm64-v8a" { "x86_64" } else { "arm64-v8a" };
            let stale_abi_dir = dest.join(opposite_abi);
            if stale_abi_dir.exists() {
                let _ = fs::remove_dir_all(&stale_abi_dir);
            }
        }
        let zp = zip_path.clone();
        tokio::task::spawn_blocking(move || extract_zip_sync(&zp, &dest))
            .await
            .map_err(|e| format!("Join error: {}", e))??;
        let _ = fs::remove_file(&zip_path);
        emit_progress(&app, "sysimg", "Play Store 시스템 이미지 설치 완료", 1, 1, "done");
    }

    // 3. Download scrcpy-server if missing
    let scrcpy_dest = scrcpy_server_path();
    if !scrcpy_dest.exists() {
        let scrcpy_url = format!(
            "https://github.com/Genymobile/scrcpy/releases/download/v{0}/scrcpy-server-v{0}",
            SCRCPY_VERSION
        );
        download_file(
            &client,
            &app,
            "scrcpy",
            "초저지연 화면 브리지 (scrcpy-server) 다운로드 중...",
            &scrcpy_url,
            &scrcpy_dest,
            90_000,
            None,
            Some(SCRCPY_SERVER_SHA256),
        )
        .await?;
        emit_progress(&app, "scrcpy", "화면 브리지 준비 완료", 1, 1, "done");
    }

    let _ = fs::remove_dir_all(&temp_dir);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_emulator_from_repo_xml() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8"?>
        <sdk:sdk-repository xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03">
          <remotePackage path="emulator">
            <archives>
              <archive>
                <complete>
                  <size>100</size>
                  <checksum>aaaa</checksum>
                  <url>emulator-linux.zip</url>
                </complete>
                <host-os>linux</host-os>
              </archive>
              <archive>
                <complete>
                  <size>250000</size>
                  <checksum>bbbb</checksum>
                  <url>emulator-windows_x64-12345.zip</url>
                </complete>
                <host-os>windows</host-os>
              </archive>
            </archives>
          </remotePackage>
        </sdk:sdk-repository>"#;

        let pkg = parse_repo_package(sample, "emulator", REPO_BASE_URL, Some("windows"), Some("x64")).unwrap();
        assert_eq!(
            pkg.url,
            "https://dl.google.com/android/repository/emulator-windows_x64-12345.zip"
        );
        assert_eq!(pkg.size, 250000);
        assert_eq!(pkg.sha1.as_deref(), Some("bbbb"));
    }

    #[test]
    fn parses_os_independent_playstore_sysimg() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8"?>
        <sys-img:sdk-sys-img xmlns:sys-img="http://schemas.android.com/sdk/android/repo/sys-img2/03">
          <remotePackage path="system-images;android-33;google_apis_playstore;x86_64">
            <archives>
              <archive>
                <complete>
                  <size>1400000000</size>
                  <checksum>cccc</checksum>
                  <url>x86_64-33_r09.zip</url>
                </complete>
              </archive>
            </archives>
          </remotePackage>
        </sys-img:sdk-sys-img>"#;

        let pkg = parse_repo_package(
            sample,
            "system-images;android-33;google_apis_playstore;x86_64",
            PLAYSTORE_BASE_URL,
            Some("windows"),
            Some("x64"),
        )
        .unwrap();
        assert_eq!(
            pkg.url,
            "https://dl.google.com/android/repository/sys-img/google_apis_playstore/x86_64-33_r09.zip"
        );
        assert_eq!(pkg.size, 1400000000);
    }

    #[test]
    fn ignores_patches_and_prefers_stable_channel() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8"?>
        <sdk:sdk-repository xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03">
          <remotePackage path="emulator">
            <channelRef ref="channel-0"/>
            <archives>
              <archive>
                <complete>
                  <size>250000</size>
                  <checksum>stable-sha</checksum>
                  <url>emulator-stable.zip</url>
                </complete>
                <patches>
                  <patch>
                    <size>1000</size>
                    <checksum>patch-sha</checksum>
                    <url>emulator-patch.zip</url>
                  </patch>
                </patches>
                <host-os>windows</host-os>
              </archive>
            </archives>
          </remotePackage>
          <remotePackage path="emulator">
            <channelRef ref="channel-3"/>
            <archives>
              <archive>
                <complete>
                  <size>999999</size>
                  <checksum>canary-sha</checksum>
                  <url>emulator-canary.zip</url>
                </complete>
                <host-os>windows</host-os>
              </archive>
            </archives>
          </remotePackage>
        </sdk:sdk-repository>"#;

        let pkg = parse_repo_package(sample, "emulator", REPO_BASE_URL, Some("windows"), Some("x64")).unwrap();
        assert_eq!(pkg.url, "https://dl.google.com/android/repository/emulator-stable.zip");
        assert_eq!(pkg.size, 250000);
        assert_eq!(pkg.sha1.as_deref(), Some("stable-sha"));
    }

    #[test]
    fn selects_macos_aarch64_emulator_archive() {
        let sample = r#"<?xml version="1.0" encoding="UTF-8"?>
        <sdk:sdk-repository xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03">
          <remotePackage path="emulator">
            <channelRef ref="channel-0"/>
            <archives>
              <archive>
                <complete>
                  <size>491000000</size>
                  <checksum>x64sha</checksum>
                  <url>emulator-darwin_x64-1.zip</url>
                </complete>
                <host-os>macosx</host-os>
                <host-arch>x64</host-arch>
              </archive>
              <archive>
                <complete>
                  <size>417000000</size>
                  <checksum>arm64sha</checksum>
                  <url>emulator-darwin_aarch64-1.zip</url>
                </complete>
                <host-os>macosx</host-os>
                <host-arch>aarch64</host-arch>
              </archive>
            </archives>
          </remotePackage>
        </sdk:sdk-repository>"#;

        let arm_pkg = parse_repo_package(sample, "emulator", REPO_BASE_URL, Some("macosx"), Some("aarch64")).unwrap();
        assert_eq!(arm_pkg.url, "https://dl.google.com/android/repository/emulator-darwin_aarch64-1.zip");

        let x64_pkg = parse_repo_package(sample, "emulator", REPO_BASE_URL, Some("macosx"), Some("x64")).unwrap();
        assert_eq!(x64_pkg.url, "https://dl.google.com/android/repository/emulator-darwin_x64-1.zip");
    }

    #[test]
    fn validates_unix_symlink_targets() {
        let dest = PathBuf::from("/tmp/droidy_sdk");
        let link = dest.join("emulator").join("lib64").join("libQt.dylib");
        assert!(is_safe_symlink_target(&dest, &link, "libQt.6.dylib"));
        assert!(is_safe_symlink_target(&dest, &link, "../qemu/libFoo.dylib"));
        assert!(!is_safe_symlink_target(&dest, &link, "/etc/passwd"));
        assert!(!is_safe_symlink_target(&dest, &link, "../../../outside.txt"));
        assert!(!is_safe_symlink_target(&dest, &link, ""));
    }
}
