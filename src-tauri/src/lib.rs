mod adb;
mod avd_manager;
mod config;
mod emulator_runner;
mod preflight;
mod scrcpy_bridge;
mod sdk_provisioner;
mod storage;

use config::{load_settings, save_settings, shared_dir, AppSettings};
use emulator_runner::{
    collect_emulator_stats, spawn_emulator, stop_emulator, EmulatorStats, RunningEmulator,
    EMULATOR_SERIAL,
};
use preflight::{run_preflight, PreflightReport};
use scrcpy_bridge::{start_scrcpy_bridge, ScrcpySession, StreamInfo};
use storage::StorageSummary;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::Mutex;

struct AppState {
    settings: Mutex<AppSettings>,
    emulator: Mutex<Option<RunningEmulator>>,
    scrcpy: Mutex<Option<ScrcpySession>>,
    sys_monitor: Arc<std::sync::Mutex<sysinfo::System>>,
    lifecycle_gen: AtomicU64,
    accelerator_verified: AtomicBool,
}

async fn stop_all_sessions(state: &AppState) {
    state.lifecycle_gen.fetch_add(1, Ordering::SeqCst);
    let scrcpy = state.scrcpy.lock().await.take();
    if let Some(scrcpy) = scrcpy {
        scrcpy.stop().await;
    }
    let emu = state.emulator.lock().await.take();
    if let Some(emu) = emu {
        stop_emulator(emu).await;
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BootStatusEvent {
    stage: String,
    message: String,
}

fn emit_boot_status(app: &AppHandle, stage: &str, message: &str) {
    let _ = app.emit(
        "emulator-boot-status",
        BootStatusEvent {
            stage: stage.to_string(),
            message: message.to_string(),
        },
    );
}

#[tauri::command]
async fn get_settings(state: State<'_, Arc<AppState>>) -> Result<AppSettings, String> {
    Ok(state.settings.lock().await.clone())
}

#[tauri::command]
async fn update_settings(
    state: State<'_, Arc<AppState>>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let mut guard = state.settings.lock().await;
    save_settings(&settings)?;
    *guard = settings.clone();
    Ok(settings)
}

#[tauri::command]
async fn check_preflight(state: State<'_, Arc<AppState>>) -> Result<PreflightReport, String> {
    let sdk_root = state.settings.lock().await.sdk_root.clone();
    let report = tokio::task::spawn_blocking(move || run_preflight(Path::new(&sdk_root)))
        .await
        .map_err(|e| format!("Preflight failed: {}", e))?;
    state
        .accelerator_verified
        .store(report.accelerator_ready, Ordering::SeqCst);
    Ok(report)
}

#[tauri::command]
async fn start_provisioning(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    sdk_root: String,
    api_level: u32,
) -> Result<PreflightReport, String> {
    let path = PathBuf::from(&sdk_root);
    sdk_provisioner::provision_sdk(app, path.clone(), api_level).await?;

    {
        let mut s = state.settings.lock().await;
        s.sdk_root = sdk_root.clone();
        s.api_level = api_level;
        s.onboarding_completed = true;
        save_settings(&s)?;
    }

    let report = tokio::task::spawn_blocking(move || run_preflight(&path))
        .await
        .map_err(|e| format!("Preflight refresh failed: {}", e))?;
    state
        .accelerator_verified
        .store(report.accelerator_ready, Ordering::SeqCst);
    Ok(report)
}

#[tauri::command]
async fn start_emulator(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    cold_boot: bool,
) -> Result<Option<StreamInfo>, String> {
    // Advance generation to invalidate any overlapping start_emulator, then stop prior sessions.
    let my_gen = state.lifecycle_gen.fetch_add(1, Ordering::SeqCst) + 1;
    let old_scrcpy = state.scrcpy.lock().await.take();
    if let Some(old_scrcpy) = old_scrcpy {
        old_scrcpy.stop().await;
    }
    let old_emu = state.emulator.lock().await.take();
    if let Some(old_emu) = old_emu {
        stop_emulator(old_emu).await;
    }

    if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
        return Err("[ERR_BOOT_CANCELLED] 에뮬레이터 실행이 중단되었습니다.".to_string());
    }

    let settings = state.settings.lock().await.clone();
    let sdk_root = PathBuf::from(&settings.sdk_root);

    // Verified accelerator check: instant on macOS/Linux; uses session-verified preflight cache on Windows
    // so we never bypass `accelerator_ready` when HypervisorPresent or VT-x is disabled.
    let accel_ready = match preflight::fast_accelerator_ready() {
        Some(ready) => {
            state.accelerator_verified.store(ready, Ordering::SeqCst);
            ready
        }
        None => {
            if state.accelerator_verified.load(Ordering::SeqCst) {
                true
            } else {
                let sdk_check = sdk_root.clone();
                let preflight = tokio::task::spawn_blocking(move || run_preflight(&sdk_check))
                    .await
                    .map_err(|e| format!("환경 확인 실패: {}", e))?;
                state
                    .accelerator_verified
                    .store(preflight.accelerator_ready, Ordering::SeqCst);
                preflight.accelerator_ready
            }
        }
    };
    if !accel_ready {
        return Err(
            "[ERR_ACCEL_OFF] 하드웨어 가상화 가속(WHPX 또는 AEHD)이 꺼져 있습니다. 화면의 'AEHD 자동 설치' 또는 'WHPX 켜기'를 먼저 진행해 주세요."
                .to_string(),
        );
    }

    if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
        return Err("[ERR_BOOT_CANCELLED] 에뮬레이터 실행이 중단되었습니다.".to_string());
    }

    emit_boot_status(&app, "spawning", "QEMU 경량 에뮬레이터 시작 중...");
    let running = spawn_emulator(&settings, cold_boot)?;
    {
        let mut guard = state.emulator.lock().await;
        if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
            drop(guard);
            stop_emulator(running).await;
            return Err("에뮬레이터 실행이 중단되었습니다.".to_string());
        }
        *guard = Some(running);
    }

    emit_boot_status(&app, "booting", "Android OS 부팅 대기 중...");
    let _ = adb::run_adb(&sdk_root, None, &["start-server"]).await;
    let mut retried_cold = cold_boot
        || !settings.use_quick_boot
        || !avd_manager::avd_dir_path(settings.api_level)
            .join("snapshots")
            .join("default_boot")
            .exists();
    let mut deadline = tokio::time::Instant::now() + tokio::time::Duration::from_secs(180);
    let mut booted = false;
    while tokio::time::Instant::now() < deadline {
        if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
            return Err("에뮬레이터 실행이 중단되었습니다.".to_string());
        }
        enum LoopCheck {
            Continue,
            StoppedExternally,
            Exited(String),
        }
        let check = {
            let mut guard = state.emulator.lock().await;
            if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
                LoopCheck::StoppedExternally
            } else {
                match guard.as_mut() {
                    None => LoopCheck::StoppedExternally,
                    Some(emu) => {
                        if let Some(err_msg) = emu.check_exited_error() {
                            *guard = None;
                            LoopCheck::Exited(err_msg)
                        } else {
                            LoopCheck::Continue
                        }
                    }
                }
            }
        };
        match check {
            LoopCheck::StoppedExternally => {
                return Err("에뮬레이터 실행이 중단되었습니다.".to_string());
            }
            LoopCheck::Exited(err_msg) => {
                if !retried_cold {
                    // Quick Boot snapshot may be stale/corrupted: automatically wipe and retry once with cold boot
                    retried_cold = true;
                    emit_boot_status(&app, "recovering", "스냅샷 복구 중 — 클린 부팅으로 재시도...");
                    let _ = avd_manager::wipe_quick_boot_snapshot(settings.api_level);
                    if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
                        return Err("에뮬레이터 실행이 중단되었습니다.".to_string());
                    }
                    let retry_emu = spawn_emulator(&settings, true)?;
                    {
                        let mut guard = state.emulator.lock().await;
                        if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
                            drop(guard);
                            stop_emulator(retry_emu).await;
                            return Err("에뮬레이터 실행이 중단되었습니다.".to_string());
                        }
                        *guard = Some(retry_emu);
                    }
                    deadline = tokio::time::Instant::now() + tokio::time::Duration::from_secs(180);
                    continue;
                }
                return Err(err_msg);
            }
            LoopCheck::Continue => {}
        }
        if let Ok(val) = adb::run_adb(
            &sdk_root,
            Some(EMULATOR_SERIAL),
            &["shell", "getprop", "sys.boot_completed"],
        )
        .await
        {
            if val.trim() == "1" {
                booted = true;
                break;
            }
        }
        tokio::time::sleep(tokio::time::Duration::from_millis(250)).await;
    }
    if !booted {
        let emu = {
            let mut guard = state.emulator.lock().await;
            if state.lifecycle_gen.load(Ordering::SeqCst) == my_gen {
                guard.take()
            } else {
                None
            }
        };
        if let Some(emu) = emu {
            stop_emulator(emu).await;
        }
        return Err("[ERR_BOOT_TIMEOUT] 에뮬레이터 부팅 시간 초과 (sys.boot_completed != 1)".to_string());
    }

    if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
        return Err("[ERR_BOOT_CANCELLED] 에뮬레이터 실행이 중단되었습니다.".to_string());
    }

    // Run non-root debloat asynchronously so it never delays screen streaming
    if settings.auto_debloat {
        let debloat_sdk = sdk_root.clone();
        let debloat_pkgs = settings.disabled_packages.clone();
        tokio::spawn(async move {
            let _ = adb::apply_lightweight_debloat(&debloat_sdk, EMULATOR_SERIAL, &debloat_pkgs).await;
        });
    }

    if settings.render_mode == "integrated" {
        emit_boot_status(&app, "connecting", "초저지연 화면 스트림 연결 중...");
        let session = match start_scrcpy_bridge(
            &sdk_root,
            EMULATOR_SERIAL,
            settings.max_fps,
            settings.video_bit_rate,
        )
        .await
        {
            Ok(s) => s,
            Err(err) => {
                let emu = {
                    let mut guard = state.emulator.lock().await;
                    if state.lifecycle_gen.load(Ordering::SeqCst) == my_gen {
                        guard.take()
                    } else {
                        None
                    }
                };
                if let Some(emu) = emu {
                    stop_emulator(emu).await;
                }
                return Err(err);
            }
        };
        let info = session.info.clone();
        {
            let mut guard = state.scrcpy.lock().await;
            if state.lifecycle_gen.load(Ordering::SeqCst) != my_gen {
                drop(guard);
                session.stop().await;
                return Err("에뮬레이터 실행이 중단되었습니다.".to_string());
            }
            *guard = Some(session);
        }
        emit_boot_status(&app, "ready", "실행 완료");
        Ok(Some(info))
    } else {
        emit_boot_status(&app, "ready_native", "외부 창 모드로 실행 완료");
        Ok(None)
    }
}

#[tauri::command]
async fn stop_emulator_cmd(state: State<'_, Arc<AppState>>) -> Result<(), String> {
    stop_all_sessions(&state).await;
    Ok(())
}

#[tauri::command]
async fn get_emulator_stats(state: State<'_, Arc<AppState>>) -> Result<EmulatorStats, String> {
    let (started_at, exited) = {
        let mut guard = state.emulator.lock().await;
        match guard.as_mut() {
            Some(emu) => {
                if matches!(emu.child.try_wait(), Ok(Some(_))) {
                    *guard = None;
                    (None, true)
                } else {
                    (Some(emu.started_at), false)
                }
            }
            None => (None, false),
        }
    };
    if exited {
        let scrcpy = state.scrcpy.lock().await.take();
        if let Some(scrcpy) = scrcpy {
            scrcpy.stop().await;
        }
    }
    let sys_monitor = state.sys_monitor.clone();
    tokio::task::spawn_blocking(move || {
        let mut guard = sys_monitor
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        collect_emulator_stats(&mut guard, started_at)
    })
    .await
    .map_err(|e| format!("통계 수집 실패: {}", e))
}

#[tauri::command]
async fn send_android_key(state: State<'_, Arc<AppState>>, keycode: u32) -> Result<(), String> {
    let sdk_root = PathBuf::from(&state.settings.lock().await.sdk_root);
    adb::send_keyevent(&sdk_root, EMULATOR_SERIAL, keycode).await
}

#[tauri::command]
async fn toggle_orientation(
    state: State<'_, Arc<AppState>>,
    landscape: Option<bool>,
) -> Result<bool, String> {
    let (sdk_root, next_landscape, base_w, base_h) = {
        let s = state.settings.lock().await;
        (
            PathBuf::from(&s.sdk_root),
            landscape.unwrap_or(!s.landscape),
            s.resolution.width,
            s.resolution.height,
        )
    };
    adb::set_orientation(&sdk_root, EMULATOR_SERIAL, next_landscape, base_w, base_h).await?;
    {
        let mut s = state.settings.lock().await;
        s.landscape = next_landscape;
        save_settings(&s)?;
    }
    Ok(next_landscape)
}

#[tauri::command]
async fn install_apk_file(
    state: State<'_, Arc<AppState>>,
    path: String,
) -> Result<String, String> {
    let sdk_root = PathBuf::from(&state.settings.lock().await.sdk_root);
    adb::install_apk(&sdk_root, EMULATOR_SERIAL, Path::new(&path)).await
}

#[tauri::command]
async fn push_shared_file(
    state: State<'_, Arc<AppState>>,
    path: String,
) -> Result<String, String> {
    let sdk_root = PathBuf::from(&state.settings.lock().await.sdk_root);
    adb::push_file_to_android(&sdk_root, EMULATOR_SERIAL, Path::new(&path)).await
}

#[tauri::command]
async fn take_screenshot(state: State<'_, Arc<AppState>>) -> Result<String, String> {
    let sdk_root = PathBuf::from(&state.settings.lock().await.sdk_root);
    let saved = adb::capture_screenshot(&sdk_root, EMULATOR_SERIAL).await?;
    Ok(saved.to_string_lossy().to_string())
}

#[tauri::command]
async fn open_shared_folder() -> Result<(), String> {
    let shared = shared_dir();
    std::fs::create_dir_all(&shared).map_err(|e| format!("공유 폴더 생성 실패: {}", e))?;
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&shared)
            .spawn()
            .map_err(|e| format!("탐색기 실행 실패: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&shared)
            .spawn()
            .map_err(|e| format!("Finder 실행 실패: {}", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&shared)
            .spawn()
            .map_err(|e| format!("폴더 열기 실패: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
async fn wipe_snapshot_cmd(state: State<'_, Arc<AppState>>) -> Result<(), String> {
    if state.emulator.lock().await.is_some() || state.scrcpy.lock().await.is_some() {
        return Err(
            "[ERR_POWER_OFF_REQUIRED] 안드로이드 전원이 꺼진 상태에서만 스냅샷을 초기화할 수 있습니다.".to_string(),
        );
    }
    let api_level = state.settings.lock().await.api_level;
    avd_manager::wipe_quick_boot_snapshot(api_level)
}

#[tauri::command]
async fn run_debloat_now(state: State<'_, Arc<AppState>>) -> Result<usize, String> {
    let (sdk_root, pkgs) = {
        let s = state.settings.lock().await;
        (PathBuf::from(&s.sdk_root), s.disabled_packages.clone())
    };
    adb::apply_lightweight_debloat(&sdk_root, EMULATOR_SERIAL, &pkgs).await
}

#[tauri::command]
async fn install_aehd_driver_cmd(
    state: State<'_, Arc<AppState>>,
) -> Result<(String, PreflightReport), String> {
    let msg = preflight::install_aehd_driver().await?;
    let sdk_root = state.settings.lock().await.sdk_root.clone();
    let report = tokio::task::spawn_blocking(move || run_preflight(Path::new(&sdk_root)))
        .await
        .map_err(|e| format!("환경 재검사 실패: {}", e))?;
    state
        .accelerator_verified
        .store(report.accelerator_ready, Ordering::SeqCst);
    Ok((msg, report))
}

#[tauri::command]
async fn enable_whpx_feature_cmd(
    state: State<'_, Arc<AppState>>,
) -> Result<(String, PreflightReport), String> {
    let msg = preflight::enable_whpx_feature().await?;
    let sdk_root = state.settings.lock().await.sdk_root.clone();
    let report = tokio::task::spawn_blocking(move || run_preflight(Path::new(&sdk_root)))
        .await
        .map_err(|e| format!("환경 재검사 실패: {}", e))?;
    state
        .accelerator_verified
        .store(report.accelerator_ready, Ordering::SeqCst);
    Ok((msg, report))
}

#[tauri::command]
async fn get_storage_summary(state: State<'_, Arc<AppState>>) -> Result<StorageSummary, String> {
    let sdk_root = PathBuf::from(&state.settings.lock().await.sdk_root);
    tokio::task::spawn_blocking(move || storage::inspect_storage(&sdk_root))
        .await
        .map_err(|e| format!("저장소 확인 실패: {}", e))
}

#[tauri::command]
async fn delete_storage_item(
    state: State<'_, Arc<AppState>>,
    item_id: String,
) -> Result<(StorageSummary, PreflightReport), String> {
    if state.emulator.lock().await.is_some() || state.scrcpy.lock().await.is_some() {
        return Err(
            "[ERR_POWER_OFF_REQUIRED] 안드로이드 전원이 꺼진 상태에서만 설치된 파일을 삭제할 수 있습니다.".to_string(),
        );
    }
    let sdk_root = PathBuf::from(&state.settings.lock().await.sdk_root);
    let (summary, report) = tokio::task::spawn_blocking(move || {
        storage::delete_item(&sdk_root, &item_id)?;
        let summary = storage::inspect_storage(&sdk_root);
        let report = run_preflight(&sdk_root);
        Ok::<_, String>((summary, report))
    })
    .await
    .map_err(|e| format!("저장소 삭제 작업 오류: {}", e))??;
    state
        .accelerator_verified
        .store(report.accelerator_ready, Ordering::SeqCst);
    Ok((summary, report))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_settings = load_settings();
    let app_state = Arc::new(AppState {
        settings: Mutex::new(initial_settings),
        emulator: Mutex::new(None),
        scrcpy: Mutex::new(None),
        sys_monitor: Arc::new(std::sync::Mutex::new(sysinfo::System::new())),
        lifecycle_gen: AtomicU64::new(0),
        accelerator_verified: AtomicBool::new(false),
    });

    let state_for_exit = app_state.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            check_preflight,
            start_provisioning,
            start_emulator,
            stop_emulator_cmd,
            get_emulator_stats,
            send_android_key,
            toggle_orientation,
            install_apk_file,
            push_shared_file,
            take_screenshot,
            open_shared_folder,
            wipe_snapshot_cmd,
            run_debloat_now,
            install_aehd_driver_cmd,
            enable_whpx_feature_cmd,
            get_storage_summary,
            delete_storage_item,
        ])
        .on_window_event(move |_window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let st = state_for_exit.clone();
                tauri::async_runtime::block_on(async move {
                    stop_all_sessions(&st).await;
                });
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Droidy");
}
