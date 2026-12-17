use crate::adb;
use crate::avd_manager;
use crate::config::{avd_home_dir, emulator_arch_valid, emulator_binary, AppSettings};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex as StdMutex};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub const EMULATOR_PORT: u16 = 5554;
pub const EMULATOR_SERIAL: &str = "emulator-5554";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmulatorStats {
    pub running: bool,
    pub cpu_percent: f32,
    pub ram_mb: u64,
    pub uptime_secs: u64,
    pub serial: String,
}

#[cfg(target_os = "windows")]
struct WindowsJobGuard {
    handle: windows_sys::Win32::Foundation::HANDLE,
}

#[cfg(target_os = "windows")]
unsafe impl Send for WindowsJobGuard {}
#[cfg(target_os = "windows")]
unsafe impl Sync for WindowsJobGuard {}

#[cfg(target_os = "windows")]
impl WindowsJobGuard {
    fn create_and_assign(pid: u32) -> Option<Self> {
        use std::mem::{size_of, zeroed};
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };
        use windows_sys::Win32::System::Threading::{
            OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
        };

        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return None;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const _,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                CloseHandle(job);
                return None;
            }
            let proc_handle = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
            if !proc_handle.is_null() {
                let _ = AssignProcessToJobObject(job, proc_handle);
                CloseHandle(proc_handle);
            }
            Some(Self { handle: job })
        }
    }
}

#[cfg(target_os = "windows")]
impl Drop for WindowsJobGuard {
    fn drop(&mut self) {
        unsafe {
            if !self.handle.is_null() {
                windows_sys::Win32::Foundation::CloseHandle(self.handle);
            }
        }
    }
}

pub struct RunningEmulator {
    pub child: Child,
    pub started_at: std::time::Instant,
    pub sdk_root: String,
    pub log_lines: Arc<StdMutex<Vec<String>>>,
    #[cfg(target_os = "windows")]
    _job: Option<WindowsJobGuard>,
}

impl RunningEmulator {
    pub fn check_exited_error(&mut self) -> Option<String> {
        match self.child.try_wait() {
            Ok(Some(status)) => {
                let logs = self
                    .log_lines
                    .lock()
                    .map(|g| g.clone())
                    .unwrap_or_default();
                let important: Vec<String> = logs
                    .iter()
                    .filter(|l| {
                        l.contains("ERROR")
                            || l.contains("FATAL")
                            || l.contains("WARNING")
                            || l.contains("acceleration")
                            || l.contains("hypervisor")
                            || l.contains("HVF")
                            || l.contains("GPU")
                            || l.contains("OpenGL")
                    })
                    .cloned()
                    .collect();
                let detail = if !important.is_empty() {
                    important.into_iter().rev().take(12).rev().collect::<Vec<_>>().join("\n")
                } else {
                    logs.into_iter().rev().take(14).rev().collect::<Vec<_>>().join("\n")
                };
                Some(format!(
                    "에뮬레이터가 즉시 종료되었습니다 (exit: {}).\n{}",
                    status,
                    if detail.is_empty() {
                        if cfg!(target_os = "macos") {
                            "macOS Hypervisor.framework(HVF) 및 아키텍처(Apple Silicon arm64 / Intel x64) 설정을 확인해 주세요.".to_string()
                        } else {
                            "하드웨어 가상화 가속(WHPX 또는 AEHD)이 활성화되어 있는지 확인해 주세요.".to_string()
                        }
                    } else {
                        detail
                    }
                ))
            }
            _ => None,
        }
    }
}

pub fn build_emulator_args(
    avd_name: &str,
    settings: &AppSettings,
    cold_boot: bool,
) -> Vec<String> {
    // On macOS headless (-no-window), `-gpu host` can fail/deadlock without a Cocoa window;
    // use `swiftshader_indirect` for reliable headless rendering while keeping `host` on Windows & native mode.
    let gpu_mode = if cfg!(target_os = "macos") && settings.render_mode == "integrated" {
        "swiftshader_indirect"
    } else {
        "host"
    };

    let mut args = vec![
        "-avd".to_string(),
        avd_name.to_string(),
        "-port".to_string(),
        EMULATOR_PORT.to_string(),
        "-no-boot-anim".to_string(),
        "-no-metrics".to_string(),
        "-gpu".to_string(),
        gpu_mode.to_string(),
        "-memory".to_string(),
        settings.ram_mb.to_string(),
        "-cores".to_string(),
        settings.cpu_cores.to_string(),
    ];

    if settings.render_mode == "integrated" {
        args.push("-no-window".to_string());
    }
    if !settings.enable_audio {
        args.push("-no-audio".to_string());
    }
    if cold_boot || !settings.use_quick_boot {
        args.push("-no-snapshot-load".to_string());
    }
    if !settings.use_quick_boot {
        args.push("-no-snapshot-save".to_string());
    }
    args
}

pub fn spawn_emulator(
    settings: &AppSettings,
    cold_boot: bool,
) -> Result<RunningEmulator, String> {
    let sdk_root = Path::new(&settings.sdk_root);
    let emu_bin = emulator_binary(sdk_root);
    if !emu_bin.exists() {
        return Err(format!(
            "Emulator 바이너리를 찾을 수 없습니다: {}",
            emu_bin.display()
        ));
    }
    if !emulator_arch_valid(sdk_root) {
        return Err(
            "설치된 Emulator 엔진의 아키텍처가 현재 Mac과 일치하지 않습니다. 필수 파일에서 누락 파일을 다시 다운로드해 주세요."
                .to_string(),
        );
    }

    let avd_name = avd_manager::ensure_avd(settings)?;
    if cold_boot {
        let _ = avd_manager::wipe_quick_boot_snapshot(settings.api_level);
    }

    let args = build_emulator_args(&avd_name, settings, cold_boot);
    let mut cmd = Command::new(&emu_bin);
    cmd.args(&args)
        .env("ANDROID_SDK_ROOT", sdk_root)
        .env("ANDROID_HOME", sdk_root)
        .env("ANDROID_AVD_HOME", avd_home_dir())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    if settings.render_mode == "integrated" {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    #[cfg(unix)]
    cmd.process_group(0);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Emulator 실행 실패: {}", e))?;

    let log_lines: Arc<StdMutex<Vec<String>>> = Arc::new(StdMutex::new(Vec::new()));
    if let Some(stdout) = child.stdout.take() {
        let buf = log_lines.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Ok(mut g) = buf.lock() {
                    if g.len() > 80 {
                        g.remove(0);
                    }
                    g.push(line);
                }
            }
        });
    }
    if let Some(stderr) = child.stderr.take() {
        let buf = log_lines.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Ok(mut g) = buf.lock() {
                    if g.len() > 80 {
                        g.remove(0);
                    }
                    g.push(line);
                }
            }
        });
    }

    #[cfg(target_os = "windows")]
    let job = child.id().and_then(WindowsJobGuard::create_and_assign);

    Ok(RunningEmulator {
        child,
        started_at: std::time::Instant::now(),
        sdk_root: settings.sdk_root.clone(),
        log_lines,
        #[cfg(target_os = "windows")]
        _job: job,
    })
}

pub async fn stop_emulator(mut running: RunningEmulator) {
    #[cfg(unix)]
    let pgid = running.child.id();

    let sdk_root = Path::new(&running.sdk_root);
    // Reset any dynamic wm size override before saving Quick Boot snapshot (bounded timeout)
    let _ = tokio::time::timeout(
        tokio::time::Duration::from_secs(2),
        adb::reset_display_size(sdk_root, EMULATOR_SERIAL),
    )
    .await;
    // Ask emulator to save Quick Boot snapshot and shut down cleanly (bounded timeout)
    let _ = tokio::time::timeout(
        tokio::time::Duration::from_secs(3),
        adb::emu_kill(sdk_root, EMULATOR_SERIAL),
    )
    .await;

    let wait_res = tokio::time::timeout(
        tokio::time::Duration::from_secs(8),
        running.child.wait(),
    )
    .await;

    if wait_res.is_err() {
        let _ = running.child.kill().await;
        #[cfg(unix)]
        if let Some(pid) = pgid {
            let _ = Command::new("/bin/kill")
                .args(["-9", &format!("-{}", pid)])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .await;
        }
    }
    // Dropping `_job` ensures all child qemu-system-x86_64 processes are terminated on Windows
}

pub fn collect_emulator_stats(
    sys: &mut sysinfo::System,
    started_at: Option<std::time::Instant>,
) -> EmulatorStats {
    let Some(started_at) = started_at else {
        return EmulatorStats {
            running: false,
            cpu_percent: 0.0,
            ram_mb: 0,
            uptime_secs: 0,
            serial: EMULATOR_SERIAL.to_string(),
        };
    };

    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let mut total_cpu = 0.0f32;
    let mut total_ram_bytes = 0u64;

    for process in sys.processes().values() {
        let name = process.name().to_string_lossy().to_lowercase();
        if name.contains("qemu-system") || name == "emulator.exe" || name == "emulator" {
            total_cpu += process.cpu_usage();
            total_ram_bytes += process.memory();
        }
    }

    let cpu_count = std::thread::available_parallelism()
        .map(|n| n.get() as f32)
        .unwrap_or(1.0);

    EmulatorStats {
        running: true,
        cpu_percent: ((total_cpu / cpu_count) * 10.0).round() / 10.0,
        ram_mb: total_ram_bytes / (1024 * 1024),
        uptime_secs: started_at.elapsed().as_secs(),
        serial: EMULATOR_SERIAL.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_headless_lightweight_args() {
        let mut s = AppSettings::default();
        s.render_mode = "integrated".to_string();
        s.enable_audio = false;
        s.ram_mb = 2048;
        s.cpu_cores = 2;
        let args = build_emulator_args("Droidy_API33", &s, false);
        assert!(args.contains(&"-no-window".to_string()));
        assert!(args.contains(&"-no-boot-anim".to_string()));
        assert!(args.contains(&"-no-audio".to_string()));
        assert!(args.contains(&"-gpu".to_string()));
        let expected_gpu = if cfg!(target_os = "macos") {
            "swiftshader_indirect"
        } else {
            "host"
        };
        assert!(args.contains(&expected_gpu.to_string()));
        assert!(!args.contains(&"-no-snapshot-load".to_string()));
    }

    #[test]
    fn builds_cold_boot_native_args() {
        let mut s = AppSettings::default();
        s.render_mode = "native".to_string();
        let args = build_emulator_args("Droidy_API33", &s, true);
        assert!(!args.contains(&"-no-window".to_string()));
        assert!(args.contains(&"-no-snapshot-load".to_string()));
    }
}
