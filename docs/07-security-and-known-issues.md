# 07 — Security & Known Issues

Issues below reflect the current state of the codebase after Round 1 audit fixes (2026-12-17).

## Resolved Security & Reliability Items (2026-12-17)

- **AEHD & `scrcpy-server` integrity**: `preflight.rs` now pins `aehd-windows_v2_2_0.zip` with SHA-256 verification and invokes `silent_install.bat` directly without `cmd.exe /c` string interpolation; `sdk_provisioner.rs` verifies `scrcpy-server-v3.1` SHA-256 and uses atomic `.part` downloads.
- **WebView CSP & WebSocket Auth**: `tauri.conf.json` now enforces an explicit CSP; `scrcpy_bridge.rs` authenticates loopback WebSocket connections with a 32-byte CSPRNG `?token=` and `Origin` check, and recovers cleanly from `broadcast::RecvError::Lagged`.
- **Emulator lifecycle & telemetry**: Fixed reentrant mutex deadlock on early QEMU exit (`lib.rs`), orphan QEMU/`scrcpy-server` leaks on boot/bridge failure, persistent `sysinfo::System` CPU% tracking on blocking threads, `WinHvPlatform.dll` WHPX check, target-disk free-space check, atomic `toggle_orientation` persistence, and React listener/guard/error handling.

## Remaining Observed Caveats & Technical Debt

1. **Backend status & error messages are hardcoded in Korean (`src-tauri/src/lib.rs`, `sdk_provisioner.rs`, `preflight.rs`, `adb.rs`, `avd_manager.rs`, `emulator_runner.rs`, `scrcpy_bridge.rs`)**:
   - Even when `settings.language` is set to `"en"` or another of the 15 locales, backend-emitted `emulator-boot-status`, `provisioning-progress` labels, and `Err(String)` messages appear in Korean.
   - **Recommendation**: Return structured error/stage codes from Rust and localize display strings in `src/i18n/index.ts`.
2. **CloseRequested blocks UI thread up to 8s (`src-tauri/src/lib.rs:387-399`)**:
   - Window close executes `tauri::async_runtime::block_on(...)` synchronously while waiting for `adb emu kill` + QEMU shutdown. This ensures clean Quick Boot snapshot saving, but briefly freezes the window during exit.
3. **Hardcoded single-instance ports (`src-tauri/src/emulator_runner.rs:14`, `src-tauri/src/scrcpy_bridge.rs:19`)**:
   - Console port `5554` (`emulator-5554`) and ADB forward port `27183` are constants; running alongside another local emulator on `5554` or another `scrcpy` instance on `27183` will collide.

## Dead Code, Legacy Naming & Test Gaps

- **Dead / unused code observed**:
  - `src-tauri/src/adb.rs:35` — `wait_for_boot_completed` is unused (triggers `#[warn(dead_code)]` compiler warning).
  - `src-tauri/src/scrcpy_bridge.rs:45` — `encode_touch_packet` is `#[allow(dead_code)]` and only exercised by its unit test (frontend encodes packets in `src/lib/scrcpyControl.ts`).
  - `src-tauri/src/lib.rs:272` — `get_app_folders` command is registered but not called by the frontend.
  - `src-tauri/src/config.rs:20,32` — `use_existing_sdk` and `onboarding_completed` are persisted but unused by current UI routing.
- **Legacy naming debt**:
  - `package.json` (`android-lite`), `src-tauri/Cargo.toml` (`android-lite` / `android_lite_lib`), `run-androidlite.bat`, and `build-androidlite.bat` retain the pre-rename `AndroidLite` identifier.
- **Test coverage gaps**:
  - Rust has 8 unit tests covering XML repo parsing (`sdk_provisioner`, including `<patches>` / stable channel preference), AVD `config.ini` generation (`avd_manager`), emulator CLI args (`emulator_runner`), touch packet encoding, and WS handshake auth (`scrcpy_bridge`).
  - Frontend (`src/`) currently has no automated unit/component test suite (verified via `tsc --noEmit && vite build`).
