# 07 — Security & Known Issues

Issues below reflect the current state of the codebase after Cycle 3 audit fixes and cleanup (2026-12-17).

## Resolved Security & Reliability Items (2026-12-17)

- **AEHD & `scrcpy-server` integrity**: `preflight.rs` pins `aehd-windows_v2_2_0.zip` with SHA-256 verification and invokes `silent_install.bat` directly without `cmd.exe /c` string interpolation; `sdk_provisioner.rs` verifies `scrcpy-server-v3.1` SHA-256, uses atomic `.part` downloads, and validates Unix symlink targets against archive escape.
- **WebView CSP & WebSocket Auth**: `tauri.conf.json` enforces an explicit CSP; `scrcpy_bridge.rs` authenticates loopback WebSocket connections with a 32-byte CSPRNG `?token=` and `Origin` check, recovers cleanly from `broadcast::RecvError::Lagged`, and propagates premature video/control socket EOF via `shutdown_tx` so connected WebSocket clients close promptly.
- **Emulator lifecycle & telemetry**: Added `AtomicU64` `lifecycle_gen` generation guards across `start_emulator` / `stop_emulator_cmd` / `CloseRequested`, external QEMU exit detection in `get_emulator_stats` with cancelled-poll protection in `App.tsx`, verified accelerator fast-path (`fast_accelerator_ready()` + `accelerator_verified`), atomic `.json.tmp` + `fs::rename` `settings.json` writes under mutex, `; true` trailing exit guard in `apply_lightweight_debloat`, and `videoWidth`/`videoHeight`/`error` reset on disconnect in `useScrcpyStream.ts`.
- **Dead code, legacy naming, i18n & tests**: Removed unused `set_display_size`, `get_app_folders`, and `encode_touch_packet`; renamed `package.json`, `Cargo.toml`/`droidy_lib`, and Windows `.bat` scripts from `android-lite` to `droidy`; added structured boot-stage and `[ERR_*]` backend message localization (`src/i18n/backendMessages.ts`); and added a frontend Vitest unit test suite (`src/lib/__tests__/*.test.ts`).

## Remaining Observed Caveats & Technical Debt

1. **Secondary low-level OS/ADB error strings**:
   - Primary boot stages and user-facing `[ERR_*]` errors are localized via `src/i18n/backendMessages.ts`, while dynamic OS/QEMU/ADB diagnostic stderr strings are passed through verbatim for troubleshooting.
2. **CloseRequested blocks UI thread up to 8s (`src-tauri/src/lib.rs`)**:
   - Window close executes `tauri::async_runtime::block_on(...)` synchronously while waiting for `adb emu kill` + QEMU shutdown. This ensures clean Quick Boot snapshot saving, but briefly freezes the window during exit.
3. **Hardcoded single-instance ports (`src-tauri/src/emulator_runner.rs:14`, `src-tauri/src/scrcpy_bridge.rs:19`)**:
   - Console port `5554` (`emulator-5554`) and ADB forward port `27183` are constants; running alongside another local emulator on `5554` or another `scrcpy` instance on `27183` will collide.

## Persisted Legacy Schema Fields & Test Coverage

- **Legacy schema fields retained for backward compatibility**:
  - `src-tauri/src/config.rs` retains `use_existing_sdk` and `onboarding_completed` in `AppSettings` so existing `settings.json` files deserialize cleanly.
- **Automated test coverage**:
  - **Rust (`cargo test`)**: 15 unit tests covering XML repo parsing & symlink safety (`sdk_provisioner`), host arch helpers & atomic settings write (`config`), AVD `config.ini` generation (`avd_manager`), emulator CLI args (`emulator_runner`), debloat script generation (`adb`), storage inspection/traversal guards (`storage`), and WS handshake auth (`scrcpy_bridge`).
  - **Frontend (`npm test` / Vitest)**: 11 unit tests covering `scrcpyControl.ts` binary encoders, `useScrcpyStream.ts` H.264 Annex-B / AVCC helpers, and `backendMessages.ts` localization.
