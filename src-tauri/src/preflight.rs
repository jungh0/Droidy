use crate::config::{
    adb_binary, emulator_arch_valid, emulator_binary, is_host_arm64, scrcpy_server_path,
    system_image_rel_path,
};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SdkComponentsStatus {
    pub sdk_root: String,
    pub has_emulator: bool,
    pub has_platform_tools: bool,
    pub has_android_30: bool,
    pub has_android_33: bool,
    pub has_scrcpy_server: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreflightReport {
    pub os_name: String,
    pub cpu_name: String,
    pub cpu_vendor: String, // "AMD" | "Intel" | "Unknown"
    pub cpu_logical_cores: u32,
    pub cpu_virtualization_enabled: bool,
    pub whpx_enabled: bool,
    pub aehd_installed: bool,
    pub aehd_driver_present: bool,
    pub accelerator_ready: bool,
    pub accelerator_summary: String,
    pub free_disk_gb: f64,
    pub total_ram_gb: f64,
    pub existing_sdk_path: Option<String>,
    pub existing_sdk_status: Option<SdkComponentsStatus>,
    pub current_sdk_status: SdkComponentsStatus,
    pub warnings: Vec<String>,
}

pub fn detect_existing_sdk() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(val) = std::env::var("ANDROID_SDK_ROOT") {
        if !val.trim().is_empty() {
            candidates.push(PathBuf::from(val));
        }
    }
    if let Ok(val) = std::env::var("ANDROID_HOME") {
        if !val.trim().is_empty() {
            candidates.push(PathBuf::from(val));
        }
    }
    #[cfg(target_os = "macos")]
    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join("Library").join("Android").join("sdk"));
    }
    if let Some(local) = dirs::data_local_dir() {
        candidates.push(local.join("Android").join("Sdk"));
    }

    for path in candidates {
        if path.exists() && (emulator_binary(&path).exists() || adb_binary(&path).exists()) {
            return Some(path);
        }
    }
    None
}

pub fn inspect_sdk_components(sdk_root: &Path) -> SdkComponentsStatus {
    let has_emulator = emulator_binary(sdk_root).exists() && emulator_arch_valid(sdk_root);
    let has_platform_tools = adb_binary(sdk_root).exists();
    let has_android_30 = sdk_root
        .join(system_image_rel_path(30))
        .join("system.img")
        .exists();
    let has_android_33 = sdk_root
        .join(system_image_rel_path(33))
        .join("system.img")
        .exists();
    let has_scrcpy_server = scrcpy_server_path().exists();

    SdkComponentsStatus {
        sdk_root: sdk_root.to_string_lossy().to_string(),
        has_emulator,
        has_platform_tools,
        has_android_30,
        has_android_33,
        has_scrcpy_server,
    }
}

#[cfg(target_os = "windows")]
fn run_powershell_snippet(script: &str) -> Option<String> {
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if output.status.success() {
        Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn check_windows_virtualization() -> (bool, bool, bool, bool, String) {
    // Check CPU name, virtualization firmware enabled, active WHPX (Hypervisor + WinHvPlatform.dll), and AEHD service
    let script = r#"
$cpu = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
$cpuName = if ($cpu.Name) { ($cpu.Name -replace '\|', ' ').Trim() } else { 'Unknown CPU' }
$vtx = ($cpu.VirtualizationFirmwareEnabled -eq $true)
$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
$hypervisor = ($cs.HypervisorPresent -eq $true)
$whpxDll = Test-Path (Join-Path $env:SystemRoot 'System32\WinHvPlatform.dll')
$whpx = $hypervisor -and $whpxDll
$aehdSvc = Get-Service -Name 'aehd' -ErrorAction SilentlyContinue
$aehdPresent = ($null -ne $aehdSvc)
$aehdRunning = $aehdPresent -and ($aehdSvc.Status -eq 'Running')
Write-Output "$vtx|$whpx|$aehdRunning|$aehdPresent|$cpuName"
"#;
    if let Some(out) = run_powershell_snippet(script) {
        let parts: Vec<&str> = out.splitn(5, '|').collect();
        if parts.len() == 5 {
            let vtx = parts[0].eq_ignore_ascii_case("true");
            let whpx = parts[1].eq_ignore_ascii_case("true");
            let aehd_running = parts[2].eq_ignore_ascii_case("true");
            let aehd_present = parts[3].eq_ignore_ascii_case("true");
            let cpu_name = parts[4].trim().to_string();
            return (vtx || whpx, whpx, aehd_running, aehd_present, cpu_name);
        }
    }
    (false, false, false, false, "Unknown CPU".to_string())
}

#[cfg(target_os = "macos")]
fn check_windows_virtualization() -> (bool, bool, bool, bool, String) {
    let hv = Command::new("sysctl")
        .args(["-n", "kern.hv_support"])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "1")
        .unwrap_or(false);
    let cpu_name = Command::new("sysctl")
        .args(["-n", "machdep.cpu.brand_string"])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("Apple Silicon ({})", std::env::consts::ARCH));
    (hv, hv, false, false, cpu_name)
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn check_windows_virtualization() -> (bool, bool, bool, bool, String) {
    let kvm = Path::new("/dev/kvm").exists();
    (kvm, kvm, false, false, std::env::consts::ARCH.to_string())
}

fn detect_cpu_vendor(cpu_name: &str) -> String {
    let upper = cpu_name.to_uppercase();
    if upper.contains("APPLE") {
        "Apple".to_string()
    } else if upper.contains("AMD") || upper.contains("RYZEN") || upper.contains("EPYC") {
        "AMD".to_string()
    } else if upper.contains("INTEL") || upper.contains("CORE") || upper.contains("XEON") {
        "Intel".to_string()
    } else {
        "Unknown".to_string()
    }
}

/// Fast non-Windows hardware virtualization check (~2ms on macOS, instant on Linux).
/// Returns `None` on Windows so callers use cached preflight state or full `run_preflight`.
pub fn fast_accelerator_ready() -> Option<bool> {
    #[cfg(target_os = "macos")]
    {
        let hv = Command::new("sysctl")
            .args(["-n", "kern.hv_support"])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "1")
            .unwrap_or(false);
        return Some(hv);
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        return Some(Path::new("/dev/kvm").exists());
    }
    #[cfg(target_os = "windows")]
    {
        None
    }
}

pub fn run_preflight(current_sdk_root: &Path) -> PreflightReport {
    let mut sys = sysinfo::System::new_all();
    sys.refresh_memory();
    let total_ram_gb = (sys.total_memory() as f64) / (1024.0 * 1024.0 * 1024.0);

    let disks = sysinfo::Disks::new_with_refreshed_list();
    let target_norm = current_sdk_root.to_string_lossy().to_ascii_lowercase();
    let free_disk_bytes = disks
        .iter()
        .filter_map(|d| {
            let mp = d.mount_point().to_string_lossy().to_ascii_lowercase();
            if !mp.is_empty() && target_norm.starts_with(&mp) {
                Some((mp.len(), d.available_space()))
            } else {
                None
            }
        })
        .max_by_key(|(len, _)| *len)
        .map(|(_, avail)| avail)
        .or_else(|| disks.iter().map(|d| d.available_space()).max())
        .unwrap_or(0);
    let free_disk_gb = (free_disk_bytes as f64) / (1024.0 * 1024.0 * 1024.0);

    let (cpu_vtx, whpx, aehd, aehd_present, cpu_name) = check_windows_virtualization();
    let cpu_vendor = detect_cpu_vendor(&cpu_name);
    let cpu_logical_cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);
    let accelerator_ready = cpu_vtx && (whpx || aehd);

    let accelerator_summary = if whpx {
        if cfg!(target_os = "macos") {
            "Apple Hypervisor.framework (HVF) 사용 가능".to_string()
        } else {
            "Windows Hypervisor Platform (WHPX) 사용 가능".to_string()
        }
    } else if aehd {
        "Android Emulator Hypervisor Driver (AEHD) 사용 가능".to_string()
    } else if !cpu_vtx {
        if cpu_vendor == "AMD" {
            "BIOS에서 AMD SVM Mode(CPU 가상화)를 활성화해야 합니다".to_string()
        } else if cpu_vendor == "Intel" {
            "BIOS에서 Intel VT-x(CPU 가상화)를 활성화해야 합니다".to_string()
        } else {
            "BIOS에서 CPU 가상화(VT-x / SVM Mode)를 활성화해야 합니다".to_string()
        }
    } else {
        "Windows 하이퍼바이저 플랫폼(WHPX) 또는 AEHD 활성화가 필요합니다".to_string()
    };

    let existing_sdk_path = detect_existing_sdk();
    let existing_sdk_status = existing_sdk_path
        .as_deref()
        .map(inspect_sdk_components);
    let current_sdk_status = inspect_sdk_components(current_sdk_root);

    let mut warnings = Vec::new();
    if !cpu_vtx {
        let bios_term = if cpu_vendor == "AMD" {
            "SVM Mode"
        } else if cpu_vendor == "Intel" {
            "Intel Virtualization Technology (VT-x)"
        } else {
            "SVM Mode / Intel VT-x"
        };
        warnings.push(format!(
            "BIOS에서 CPU 가상화({})가 꺼져 있습니다. PC 재부팅 후 BIOS에서 Enabled로 변경해 주세요.",
            bios_term
        ));
    } else if !accelerator_ready {
        warnings.push(
            "하드웨어 가속(WHPX 또는 AEHD)이 감지되지 않았습니다. AEHD 자동 설치 또는 WHPX 활성화를 진행해 주세요."
                .to_string(),
        );
    }
    if free_disk_gb < 8.0 {
        warnings.push(format!(
            "여유 디스크 공간이 부족합니다 ({:.1} GB). 최소 8 GB 이상을 권장합니다.",
            free_disk_gb
        ));
    }
    if total_ram_gb < 8.0 {
        warnings.push(format!(
            "시스템 RAM이 {:.1} GB입니다. 원활한 실행을 위해 2GB 프리셋을 권장합니다.",
            total_ram_gb
        ));
    }

    let host_arch = if is_host_arm64() {
        "aarch64"
    } else {
        std::env::consts::ARCH
    };

    PreflightReport {
        os_name: format!("{} {}", std::env::consts::OS, host_arch),
        cpu_name,
        cpu_vendor,
        cpu_logical_cores,
        cpu_virtualization_enabled: cpu_vtx,
        whpx_enabled: whpx,
        aehd_installed: aehd,
        aehd_driver_present: aehd_present,
        accelerator_ready,
        accelerator_summary,
        free_disk_gb: (free_disk_gb * 10.0).round() / 10.0,
        total_ram_gb: (total_ram_gb * 10.0).round() / 10.0,
        existing_sdk_path: existing_sdk_path.map(|p| p.to_string_lossy().to_string()),
        existing_sdk_status,
        current_sdk_status,
        warnings,
    }
}

#[cfg(target_os = "windows")]
fn find_file_recursive(dir: &Path, filename: &str) -> Option<PathBuf> {
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.eq_ignore_ascii_case(filename) {
                    return Some(p);
                }
            }
        } else if p.is_dir() {
            if let Some(found) = find_file_recursive(&p, filename) {
                return Some(found);
            }
        }
    }
    None
}

/// Downloads Google's official AEHD (Android Emulator Hypervisor Driver) and runs
/// `silent_install.bat` with Windows UAC elevation. No reboot required.
#[cfg(target_os = "windows")]
pub async fn install_aehd_driver() -> Result<String, String> {
    use crate::config::app_data_dir;
    use sha2::{Digest, Sha256};
    use std::fs::{self, File};
    use std::io;

    const AEHD_URL: &str = "https://github.com/google/android-emulator-hypervisor-driver/releases/download/v2.2/aehd-windows_v2_2_0.zip";
    const AEHD_SHA256: &str = "d3468debb88c706c5f45d2909d19a8db775ce9b31d9458579c705bdfc29d8a19";

    let aehd_dir = app_data_dir().join("aehd");
    let _ = fs::remove_dir_all(&aehd_dir);
    fs::create_dir_all(&aehd_dir).map_err(|e| format!("AEHD 폴더 생성 실패: {}", e))?;

    let client = reqwest::Client::builder()
        .user_agent("Droidy/0.1")
        .build()
        .map_err(|e| format!("HTTP 클라이언트 오류: {}", e))?;

    let resp = client
        .get(AEHD_URL)
        .send()
        .await
        .map_err(|e| format!("AEHD 다운로드 실패: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("AEHD 다운로드 HTTP 오류: {}", resp.status()));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("AEHD 데이터 수신 실패: {}", e))?;

    let actual_sha256 = hex::encode(Sha256::digest(&bytes));
    if !actual_sha256.eq_ignore_ascii_case(AEHD_SHA256) {
        return Err(format!(
            "AEHD 패키지 무결성 검증(SHA-256) 실패: expected {}, got {}",
            AEHD_SHA256, actual_sha256
        ));
    }

    let zip_path = aehd_dir.join("aehd.zip");
    fs::write(&zip_path, &bytes).map_err(|e| format!("AEHD 저장 실패: {}", e))?;

    // Extract zip
    let extract_dir = aehd_dir.join("extracted");
    fs::create_dir_all(&extract_dir).map_err(|e| format!("압축 해제 폴더 생성 실패: {}", e))?;
    {
        let file = File::open(&zip_path).map_err(|e| format!("ZIP 열기 실패: {}", e))?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("ZIP 손상: {}", e))?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                continue;
            };
            let out = extract_dir.join(rel);
            if entry.is_dir() {
                fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            } else {
                if let Some(p) = out.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                let mut f = File::create(&out).map_err(|e| e.to_string())?;
                io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
            }
        }
    }

    let bat = find_file_recursive(&extract_dir, "silent_install.bat")
        .ok_or_else(|| "AEHD 패키지에서 silent_install.bat을 찾을 수 없습니다.".to_string())?;
    let bat_canon = fs::canonicalize(&bat).map_err(|e| format!("AEHD 스크립트 경로 확인 실패: {}", e))?;
    let extract_canon = fs::canonicalize(&extract_dir).map_err(|e| format!("AEHD 폴더 경로 확인 실패: {}", e))?;
    if !bat_canon.starts_with(&extract_canon) {
        return Err("AEHD 설치 스크립트 경로가 안전하지 않습니다.".to_string());
    }
    let work_dir = bat.parent().unwrap_or(&extract_dir).to_path_buf();

    // Run silent_install.bat directly with UAC elevation (no cmd.exe /c string interpolation)
    let ps_cmd = format!(
        "$ErrorActionPreference = 'Stop'; $p = Start-Process -FilePath '{}' -WorkingDirectory '{}' -Verb RunAs -PassThru -Wait; if ($null -eq $p) {{ exit 1 }} else {{ exit $p.ExitCode }}",
        bat.to_string_lossy().replace('\'', "''"),
        work_dir.to_string_lossy().replace('\'', "''")
    );

    let status = tokio::task::spawn_blocking(move || {
        Command::new("powershell")
            .args(["-NoProfile", "-Command", &ps_cmd])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
    })
    .await
    .map_err(|e| format!("작업 실행 오류: {}", e))?
    .map_err(|e| format!("관리자 권한 실행 실패: {}", e))?;

    if !status.success() {
        return Err(
            "AEHD 설치가 취소되었거나 실패했습니다. (Hyper-V/메모리 무결성이 켜져 있으면 WHPX 방식을 사용해 주세요.)"
                .to_string(),
        );
    }

    // Verify AEHD driver actually started (silent_install.bat exits 0 even if sc start fails)
    let (vtx, whpx, aehd_running, _, _) = tokio::task::spawn_blocking(check_windows_virtualization)
        .await
        .map_err(|e| format!("가상화 상태 확인 실패: {}", e))?;
    if !aehd_running {
        if !vtx && !whpx {
            return Err(
                "AEHD 드라이버는 설치되었지만, BIOS에서 CPU 가상화(AMD SVM Mode / Intel VT-x)가 꺼져 있어 시작할 수 없습니다. BIOS에서 가상화를 켠 뒤 재부팅해 주세요."
                    .to_string(),
            );
        }
        return Err(
            "AEHD 드라이버가 시작되지 않았습니다. Hyper-V 또는 메모리 무결성이 켜져 있다면 WHPX 방식을 사용해 주세요."
                .to_string(),
        );
    }

    Ok("AEHD 드라이버가 설치되었습니다! 재부팅 없이 바로 시작할 수 있습니다.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub async fn install_aehd_driver() -> Result<String, String> {
    Err("AEHD 드라이버는 Windows 전용입니다.".to_string())
}

#[cfg(target_os = "windows")]
pub async fn enable_whpx_feature() -> Result<String, String> {
    let ps_cmd = "$ErrorActionPreference = 'Stop'; $p = Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-Command','Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform -All -NoRestart' -Verb RunAs -PassThru -Wait; if ($null -eq $p) { exit 1 } else { exit $p.ExitCode }";
    let status = tokio::task::spawn_blocking(move || {
        Command::new("powershell")
            .args(["-NoProfile", "-Command", ps_cmd])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
    })
    .await
    .map_err(|e| format!("작업 실행 오류: {}", e))?
    .map_err(|e| format!("관리자 권한 실행 실패: {}", e))?;

    if !status.success() {
        return Err("WHPX 활성화가 취소되었거나 실패했습니다.".to_string());
    }
    Ok("Windows 하이퍼바이저 플랫폼(WHPX)이 활성화되었습니다. PC를 재부팅하면 적용됩니다.".to_string())
}

#[cfg(not(target_os = "windows"))]
pub async fn enable_whpx_feature() -> Result<String, String> {
    Err("WHPX는 Windows 전용입니다.".to_string())
}
