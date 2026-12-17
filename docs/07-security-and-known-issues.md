# 07 — Security & Known Issues

Issues below are directly observed in code at revision `3016b56`, ordered by severity/impact.

## Security & Trust-Boundary Findings

| Priority | Location | Observation | Impact & Recommendation |
| :--- | :--- | :--- | :--- |
| **Medium** | `src-tauri/src/preflight.rs:283-359` | `install_aehd_driver()` fetches the latest GitHub release zip without cryptographic signature or SHA-256 verification and runs `silent_install.bat` elevated via UAC (`-Verb RunAs`). | **Impact**: Compromised release asset or MITM would run elevated. **Recommendation**: Pin a known release URL + SHA-256 digest (or verify Authenticode signature) before elevated execution. |
| **Medium** | `src-tauri/src/sdk_provisioner.rs:398-412` | `scrcpy-server-v3.1` is downloaded with `expected_sha1: None` (unlike Google SDK archives which verify SHA-1). | **Impact**: Unverified binary pushed to `/data/local/tmp/scrcpy-server.jar` inside Android. **Recommendation**: Pin and verify the official SHA-256 checksum for `scrcpy-server-v3.1`. |
| **Low** | `src-tauri/tauri.conf.json:27` | `"csp": null` disables WebView Content-Security-Policy. | **Impact**: Broadens blast radius if untrusted HTML/JS ever renders in the WebView. **Recommendation**: Replace `null` with an explicit CSP allowing `'self'`, Google Fonts, and `ws://127.0.0.1:*`. |
| **Low** | `src-tauri/src/scrcpy_bridge.rs:182-286` | Local WebSocket bridge binds `127.0.0.1:0` with no per-session auth token. | **Impact**: Loopback-only, but another local process on the same host could connect while running and inject touch/key events. **Recommendation**: Require a random per-session query token in `wsUrl` verified during WebSocket upgrade. |

## Observed Functional Defects & Behavior Caveats

1. **Emulator CPU% telemetry under-reports (`src-tauri/src/emulator_runner.rs:279-291`)**:
   - `collect_emulator_stats()` instantiates a brand-new `sysinfo::System::new()` and calls `refresh_processes()` once per 2s poll. Because `sysinfo` computes CPU usage as a delta between two refreshes on the same `System` instance, `cpuPercent` consistently reads `0%` (observed in live screenshots).
   - **Recommendation**: Persist a `Mutex<sysinfo::System>` inside `AppState` or `RunningEmulator` across polls.
2. **Backend status & error messages are hardcoded in Korean (`src-tauri/src/lib.rs`, `sdk_provisioner.rs`, `preflight.rs`, `adb.rs`, `avd_manager.rs`, `emulator_runner.rs`, `scrcpy_bridge.rs`)**:
   - Even when `settings.language` is set to `"en"` or another of the 15 locales, backend-emitted `emulator-boot-status`, `provisioning-progress` labels, and `Err(String)` messages appear in Korean.
   - **Recommendation**: Return structured error/stage codes from Rust and localize display strings in `src/i18n/index.ts`.
3. **CloseRequested blocks UI thread up to 8s (`src-tauri/src/lib.rs:357-369`)**:
   - Window close executes `tauri::async_runtime::block_on(...)` synchronously while waiting for `adb emu kill` + QEMU shutdown. This ensures clean Quick Boot snapshot saving, but briefly freezes the window during exit.
4. **Hardcoded single-instance ports (`src-tauri/src/emulator_runner.rs:14`, `src-tauri/src/scrcpy_bridge.rs:17`)**:
   - Console port `5554` (`emulator-5554`) and ADB forward port `27183` are constants; running alongside another local emulator on `5554` or another `scrcpy` instance on `27183` will collide.

## Code-vs-Docs Drift, Dead Code & Test Gaps

- **Fixed during this documentation pass**:
  - `README.md` Sidebar table previously stated Settings configured FPS/bitrate and debloat package list; updated to match `SettingsModal.tsx` (those fields are `settings.json`-only).
- **Dead / unused code observed**:
  - `src-tauri/src/adb.rs:35` — `wait_for_boot_completed` is unused (triggers `#[warn(dead_code)]` compiler warning).
  - `src-tauri/src/scrcpy_bridge.rs:42` — `encode_touch_packet` is `#[allow(dead_code)]` and only exercised by its unit test (frontend encodes packets in `src/lib/scrcpyControl.ts`).
  - `src-tauri/src/lib.rs:244` — `get_app_folders` command is registered but not called by the frontend.
  - `src-tauri/src/config.rs:20,32` — `use_existing_sdk` and `onboarding_completed` are persisted but unused by current UI routing.
- **Legacy naming debt**:
  - `package.json` (`android-lite`), `src-tauri/Cargo.toml` (`android-lite` / `android_lite_lib`), `run-androidlite.bat`, and `build-androidlite.bat` retain the pre-rename `AndroidLite` identifier.
- **Test coverage gaps**:
  - Rust has 6 unit tests covering XML repo parsing (`sdk_provisioner`), AVD `config.ini` generation (`avd_manager`), emulator CLI args (`emulator_runner`), and touch packet encoding (`scrcpy_bridge`).
  - Frontend (`src/`) currently has no automated unit/component test suite (verified via `tsc --noEmit && vite build`).
