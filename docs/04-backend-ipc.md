# 04 — Backend IPC & Streaming Contracts

## Transport & Conventions

- **IPC**: Tauri v2 `invoke()` commands registered in `src-tauri/src/lib.rs` (`tauri::generate_handler!`).
- **Serialization**: Rust structs use `#[serde(rename_all = "camelCase")]` matching TypeScript interfaces in `src/types/emulator.ts`.
- **Errors**: All fallible commands return `Result<T, String>`.
- **Auth**: Local desktop IPC only (no remote HTTP server). Elevated Windows operations (`install_aehd_driver_cmd`, `enable_whpx_feature_cmd`) trigger native Windows UAC (`-Verb RunAs`).

## Tauri Command Inventory (21 Registered Commands)

| Command | Parameters | Return Type | Side Effects / Notes |
| :--- | :--- | :--- | :--- |
| `get_settings` | — | `AppSettings` | Returns in-memory `AppSettings` loaded from `settings.json` |
| `update_settings` | `settings: AppSettings` | `AppSettings` | Writes `%LOCALAPPDATA%\Droidy\settings.json` and updates `AppState` |
| `check_preflight` | — | `PreflightReport` | Blocking host/PowerShell/disk/RAM/SDK inspection on Tokio blocking pool |
| `start_provisioning` | `sdkRoot: string`, `apiLevel: number` | `PreflightReport` | Downloads/extracts missing SDK packages + `scrcpy-server`; updates `settings.json` (`onboardingCompleted = true`); emits `provisioning-progress` |
| `start_emulator` | `coldBoot: boolean` | `StreamInfo \| null` | Stops any existing session, verifies `acceleratorReady`, writes AVD config, spawns QEMU, waits up to 180s for `sys.boot_completed=1`, optionally runs debloat, starts `scrcpy` bridge in `integrated` mode |
| `stop_emulator_cmd` | — | `()` | Stops `scrcpy` bridge and shuts down QEMU (`adb emu kill`, 8s timeout, then force kill) |
| `get_emulator_stats` | — | `EmulatorStats` | Scans host processes matching `qemu-system`/`emulator` for CPU%, RAM MB, and uptime |
| `send_android_key` | `keycode: number` | `()` | Executes `adb -s emulator-5554 shell input keyevent <keycode>` |
| `toggle_orientation` | `landscape?: boolean` | `boolean` | Switches display between native landscape (`wm size <long>x<short>`, `user-rotation lock 0`, `set-ignore-orientation-request false` so Android 13 does not letterbox Pixel Launcher/apps) and portrait (`wm size reset`, `wm density reset`, `user-rotation free`), then saves `settings.landscape` on success; returns new `landscape` state |
| `set_display_size` | `width: number`, `height: number` | `[number, number]` | Applies `wm size <W>x<H>` (multiples of 16, `368..=1920`, guarantees `W != H` to avoid Android 13 `DisplayCutout` crash) + proportional `wm density` so Android fills the desktop window |
| `install_apk_file` | `path: string` | `string` | Runs `adb -s emulator-5554 install -r <path>` |
| `push_shared_file` | `path: string` | `string` | Creates `/sdcard/Download/Droidy` and pushes file via `adb push`; returns remote path |
| `take_screenshot` | — | `string` | Captures `adb exec-out screencap -p` to `%LOCALAPPDATA%\Droidy\screenshots\Droidy_<YYYYMMDD_HHMMSS>.png` |
| `get_app_folders` | — | `[string, string]` | Ensures `shared` and `screenshots` directories exist and returns `(shared, screenshots)` paths *(registered, currently unused by frontend)* |
| `open_shared_folder` | — | `()` | Ensures `shared` dir exists and opens it in OS file manager (`explorer` on Windows) |
| `wipe_snapshot_cmd` | — | `()` | Deletes `avd/Droidy_API{api}.avd/snapshots/default_boot` for current `apiLevel` |
| `run_debloat_now` | — | `number` | Sets animation scales to `0.0` and disables `settings.disabledPackages` via `pm disable-user --user 0`; returns count of succeeded disables |
| `install_aehd_driver_cmd` | — | `[string, PreflightReport]` | Downloads pinned AEHD v2.2 zip from GitHub, verifies SHA-256, runs `silent_install.bat` via UAC, verifies `aehd` service is `Running`, returns message + refreshed preflight |
| `enable_whpx_feature_cmd` | — | `[string, PreflightReport]` | Runs `Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform -All -NoRestart` via UAC; returns message + refreshed preflight |
| `get_storage_summary` | — | `StorageSummary` | Recursively calculates sizes of allowlisted installed components inside `%LOCALAPPDATA%\Droidy` on `spawn_blocking` |
| `delete_storage_item` | `itemId: string` | `[StorageSummary, PreflightReport]` | Enforces Android power-off (`emulator` & `scrcpy` both `None`), validates `itemId` against allowlist, deletes target file(s)/folder(s), and returns refreshed storage summary + preflight report |

## Backend → Frontend Tauri Events

| Event Name | Emitter | Payload (`src/types/emulator.ts`) |
| :--- | :--- | :--- |
| `provisioning-progress` | `sdk_provisioner.rs` | `DownloadProgressEvent { step, label, downloadedBytes, totalBytes, percent, status }` |
| `emulator-boot-status` | `lib.rs` | `BootStatusEvent { stage, message }` (`spawning`, `booting`, `optimizing`, `connecting`, `ready`) |

## Local WebSocket Streaming Protocol (`scrcpy_bridge.rs`)

- **Endpoint**: `ws://127.0.0.1:<ephemeral_port>/?token=<64-hex-char-csprng-token>` (loopback only, started per `integrated` emulator session).
- **Handshake Auth**: `accept_hdr_async` validates the exact per-session `?token=` query parameter (constant-time comparison) and rejects non-local/unexpected `Origin` headers (allowing `tauri://localhost`, `http(s)://tauri.localhost`, `http://localhost:1420`, `http://127.0.0.1:1420`, `null` for WKWebView custom schemes, or absent `Origin`).
- **Lag Recovery**: On `broadcast::error::RecvError::Lagged`, the writer resends the cached SPS/PPS config packet and continues streaming instead of closing.
- **Server → Client (Text JSON, sent once on connect)**:
  ```json
  { "type": "meta", "width": 720, "height": 1280, "deviceName": "..." }
  ```
- **Server → Client (Binary H.264 packets)**:
  - Byte `0`: `flags` (`bit 0 = isConfig` SPS/PPS, `bit 1 = isKeyframe`)
  - Bytes `1..9`: `pts_us` (`u64` big-endian)
  - Bytes `9..`: raw Annex-B H.264 payload
  - The bridge caches the latest `isConfig` packet and immediately replays it to newly connected clients.
- **Client → Server (Binary scrcpy v3.1 control messages)** encoded in `src/lib/scrcpyControl.ts`:
  - `0` (`INJECT_KEYCODE`, 14 bytes)
  - `1` (`INJECT_TEXT`, 5 + UTF-8 length bytes)
  - `2` (`INJECT_TOUCH_EVENT`, 32 bytes)
  - `3` (`INJECT_SCROLL_EVENT`, 21 bytes)
