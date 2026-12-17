use crate::config::{adb_binary, screenshots_dir, shared_dir};
use std::fs;
use std::path::{Path, PathBuf};
use tokio::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn adb_cmd(sdk_root: &Path, serial: Option<&str>) -> Command {
    let mut cmd = Command::new(adb_binary(sdk_root));
    if let Some(s) = serial {
        cmd.args(["-s", s]);
    }
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

pub async fn run_adb(sdk_root: &Path, serial: Option<&str>, args: &[&str]) -> Result<String, String> {
    let output = adb_cmd(sdk_root, serial)
        .args(args)
        .output()
        .await
        .map_err(|e| format!("ADB 실행 실패: {}", e))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(if !stderr.is_empty() { stderr } else { stdout })
    }
}

pub async fn install_apk(sdk_root: &Path, serial: &str, apk_path: &Path) -> Result<String, String> {
    let apk_str = apk_path.to_string_lossy().to_string();
    run_adb(sdk_root, Some(serial), &["install", "-r", &apk_str]).await
}

pub async fn send_keyevent(sdk_root: &Path, serial: &str, keycode: u32) -> Result<(), String> {
    let code = keycode.to_string();
    run_adb(sdk_root, Some(serial), &["shell", "input", "keyevent", &code]).await?;
    Ok(())
}

pub async fn reset_display_size(sdk_root: &Path, serial: &str) {
    let _ = run_adb(
        sdk_root,
        Some(serial),
        &[
            "shell",
            "wm set-ignore-orientation-request false; wm fixed-to-user-rotation disabled; wm user-rotation free; settings put system user_rotation 0; wm size reset; wm density reset",
        ],
    )
    .await;
}

pub async fn set_orientation(
    sdk_root: &Path,
    serial: &str,
    landscape: bool,
    base_width: u32,
    base_height: u32,
) -> Result<(), String> {
    let script = if landscape {
        let short_side = base_width.min(base_height);
        let long_side = base_width.max(base_height);
        format!(
            "wm set-ignore-orientation-request false; wm fixed-to-user-rotation disabled; wm user-rotation lock 0; settings put system accelerometer_rotation 0; settings put system user_rotation 0; wm size {}x{}",
            long_side, short_side
        )
    } else {
        "wm set-ignore-orientation-request false; wm fixed-to-user-rotation disabled; wm user-rotation free; settings put system accelerometer_rotation 0; settings put system user_rotation 0; wm size reset; wm density reset"
            .to_string()
    };
    run_adb(sdk_root, Some(serial), &["shell", &script]).await?;
    Ok(())
}

pub async fn capture_screenshot(sdk_root: &Path, serial: &str) -> Result<PathBuf, String> {
    let dir = screenshots_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("스크린샷 폴더 생성 실패: {}", e))?;
    let ts = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let dest = dir.join(format!("Droidy_{}.png", ts));

    let output = adb_cmd(sdk_root, Some(serial))
        .args(["exec-out", "screencap", "-p"])
        .output()
        .await
        .map_err(|e| format!("스크린샷 캡처 실패: {}", e))?;

    if !output.status.success() || output.stdout.is_empty() {
        return Err("스크린샷 데이터를 받아오지 못했습니다".to_string());
    }
    fs::write(&dest, &output.stdout).map_err(|e| format!("스크린샷 저장 실패: {}", e))?;
    Ok(dest)
}

pub async fn push_file_to_android(
    sdk_root: &Path,
    serial: &str,
    local_path: &Path,
) -> Result<String, String> {
    let share = shared_dir();
    let _ = fs::create_dir_all(&share);
    let file_name = local_path
        .file_name()
        .ok_or_else(|| "잘못된 파일 경로입니다".to_string())?
        .to_string_lossy()
        .to_string();

    let _ = run_adb(
        sdk_root,
        Some(serial),
        &["shell", "mkdir", "-p", "/sdcard/Download/Droidy"],
    )
    .await;

    let remote_path = format!("/sdcard/Download/Droidy/{}", file_name);
    let local_str = local_path.to_string_lossy().to_string();
    run_adb(sdk_root, Some(serial), &["push", &local_str, &remote_path]).await?;
    Ok(remote_path)
}

fn build_debloat_script(packages: &[String]) -> String {
    let mut script = String::from(
        "settings put global window_animation_scale 0.0; \
         settings put global transition_animation_scale 0.0; \
         settings put global animator_duration_scale 0.0",
    );

    for pkg in packages {
        let p = pkg.trim();
        if !p.is_empty()
            && p.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
        {
            script.push_str(&format!(
                "; pm disable-user --user 0 {} >/dev/null 2>&1 && echo OK",
                p
            ));
        }
    }

    // Ensure the shell command exits 0 even if the last package is absent or cannot be disabled.
    script.push_str("; true");
    script
}

/// Applies non-root lightweight optimizations in a single ADB shell call:
/// 1) Disables animations (0.0 scale)
/// 2) Disables user-selected bloatware packages via `pm disable-user --user 0`
pub async fn apply_lightweight_debloat(
    sdk_root: &Path,
    serial: &str,
    packages: &[String],
) -> Result<usize, String> {
    let script = build_debloat_script(packages);
    let out = run_adb(sdk_root, Some(serial), &["shell", &script]).await?;
    let disabled_count = out.lines().filter(|l| l.trim() == "OK").count();
    Ok(disabled_count)
}

pub async fn emu_kill(sdk_root: &Path, serial: &str) -> Result<(), String> {
    run_adb(sdk_root, Some(serial), &["emu", "kill"]).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debloat_script_always_ends_with_true_and_filters_invalid_packages() {
        let empty = build_debloat_script(&[]);
        assert!(empty.ends_with("; true"));

        let script = build_debloat_script(&[
            "com.example.good".to_string(),
            "com.evil; rm -rf /".to_string(),
            "com.example.last_pkg".to_string(),
        ]);
        assert!(script.contains("pm disable-user --user 0 com.example.good"));
        assert!(!script.contains("rm -rf"));
        assert!(script.contains("pm disable-user --user 0 com.example.last_pkg"));
        assert!(script.ends_with("; true"));
    }
}
