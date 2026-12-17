# 02 — Architecture

## System Boundaries

Droidy runs as a single desktop process (`Tauri v2` hosting Microsoft WebView2 on Windows or WKWebView on macOS) that orchestrates local child processes (`emulator` / `qemu-system-*`, `adb`, and `scrcpy-server` inside the Android guest) and bridges H.264 video + input control over localhost loopback.

```mermaid
flowchart LR
    UI["React 19 UI<br/>(WebView2 / Tauri v2)"]
    IPC["Tauri IPC Commands<br/>&amp; Events"]
    RUST["Rust Core<br/>(src-tauri/src)"]
    WS["Local WebSocket Bridge<br/>(127.0.0.1:ephemeral)"]
    ADB["ADB CLI<br/>(platform-tools/adb.exe)"]
    QEMU["Headless QEMU<br/>(emulator.exe -port 5554)"]
    SCRCPY["scrcpy-server v3.1<br/>(Android guest)"]

    UI <--> IPC
    IPC <--> RUST
    UI <-->|H.264 frames &amp; input packets| WS
    RUST -->|Spawn + Job Object| QEMU
    RUST -->|Shell / Push / Forward| ADB
    WS <-->|TCP 127.0.0.1:27183| ADB
    ADB <-->|localabstract:scrcpy| SCRCPY
    SCRCPY --- QEMU
```

## Main Entry Points & Module Ownership

### Backend (`src-tauri/src/`)
- `main.rs` → calls `android_lite_lib::run()` (`windows_subsystem = "windows"` in release builds).
- `lib.rs` → initializes `AppState` (`Mutex<AppSettings>`, `Mutex<Option<RunningEmulator>>`, `Mutex<Option<ScrcpySession>>`, `Arc<std::sync::Mutex<sysinfo::System>>`), registers 21 Tauri commands and `dialog` / `opener` plugins, and attaches `WindowEvent::CloseRequested` cleanup.
- `config.rs` → owns AppData path resolution (`%LOCALAPPDATA%\Droidy` on Windows, `~/Library/Application Support/Droidy` on macOS), runtime Apple Silicon / x64 host architecture detection (`is_host_arm64`, `host_abi`, `host_sdk_arch`, `emulator_arch_valid`), `AppSettings` defaults, and JSON persistence.
- `preflight.rs` → inspects host hardware, BIOS virtualization, WHPX/AEHD status, and SDK completeness; implements UAC-elevated AEHD install and WHPX enablement.
- `sdk_provisioner.rs` → parses Google SDK XML catalogs, downloads/verifies/extracts SDK components and `scrcpy-server-v3.1`, and emits `provisioning-progress` events.
- `avd_manager.rs` → creates/updates `Droidy_API{30|33}.ini` and `config.ini`, and wipes `snapshots/default_boot`.
- `emulator_runner.rs` → builds QEMU CLI flags (`-gpu swiftshader_indirect` for macOS headless integrated mode, `-gpu host` otherwise), spawns the emulator (Windows Job Object on Windows; dedicated process group on Unix/macOS), captures rolling stdout/stderr (last 80 lines), shuts down cleanly via `adb emu kill` (8s timeout before force kill / Unix process-group SIGKILL), and collects process CPU/RAM stats.
- `adb.rs` → wraps `adb.exe` (`CREATE_NO_WINDOW`) for key events, orientation lock, APK install, file push, screenshot capture, non-root debloating, and `emu kill`.
- `scrcpy_bridge.rs` → pushes `scrcpy-server-v3.1`, configures `adb forward tcp:27183 localabstract:scrcpy`, launches `app_process`, reads device/codec headers, and runs three Tokio tasks (video socket reader → broadcast channel, control channel → control socket writer, local WebSocket server).

### Frontend (`src/`)
- `main.tsx` → mounts `<App />` in `React.StrictMode`.
- `App.tsx` → central state coordinator for lifecycle (`idle | booting | running | stopping | error`), Tauri event listeners, native drag-and-drop, 2s stats polling, window auto-resizing on rotation, and adaptive dark/light shell switching.
- `hooks/useScrcpyStream.ts` → owns WebSocket connection, H.264 SPS/PPS codec parsing (`avc1.PPCCLL`), WebCodecs `VideoDecoder`, canvas rendering, and FPS counter.
- `lib/scrcpyControl.ts` → encodes scrcpy v3.1 binary control packets (touch, scroll, keycode, text).

## Critical Runtime Flows

### 1. Emulator Boot & Streaming Sequence

```mermaid
sequenceDiagram
    participant UI as React UI
    participant Rust as Tauri Backend (lib.rs)
    participant QEMU as emulator.exe
    participant ADB as adb.exe / scrcpy-server

    UI->>Rust: invoke("start_emulator", { coldBoot })
    Rust->>Rust: run_preflight() -> require accelerator_ready
    Rust->>QEMU: spawn_emulator() + Windows Job Object
    loop Every 800ms (up to 180s)
        Rust->>QEMU: check_exited_error()
        Rust->>ADB: shell getprop sys.boot_completed
    end
    opt settings.autoDebloat
        Rust->>ADB: settings put global *_animation_scale 0.0 + pm disable-user
    end
    alt renderMode == "integrated"
        Rust->>ADB: push scrcpy-server + forward tcp:27183 + app_process
        Rust->>Rust: bind ws://127.0.0.1:<ephemeral>
        Rust-->>UI: StreamInfo { wsUrl, width, height, deviceName }
        UI->>Rust: WebSocket connect -> meta JSON + cached SPS/PPS + H.264 frames
    else renderMode == "native"
        Rust-->>UI: null (native QEMU window shown)
    end
```

### 2. Rotation & Window Auto-Resize Flow
1. **Manual toggle**: User clicks Sidebar Rotate → `App.tsx` invokes `toggle_orientation` → Rust flips `settings.landscape`, saves `settings.json`, and runs `adb shell wm user-rotation lock {1|0}` + `settings put system user_rotation {1|0}` → `App.tsx` resizes the Tauri window via `LogicalSize` (`960×552` landscape or `500×850` portrait, skipped if maximized).
2. **Automatic app-driven rotation**: When a running Android app changes orientation, `scrcpy-server` emits a new SPS/PPS and frames with swapped `displayWidth` / `displayHeight` → `useScrcpyStream` updates `videoWidth`/`videoHeight` → `App.tsx` detects the aspect flip and resizes the Tauri window automatically.

### 3. Graceful Shutdown & Orphan Prevention
- Clicking Power or closing the window triggers `scrcpy.stop()` followed by `stop_emulator()`, which runs `adb -s emulator-5554 emu kill` and waits up to 8 seconds so QEMU can flush the Quick Boot snapshot before falling back to `child.kill()` (plus Unix process-group `SIGKILL` on macOS/Linux so child `qemu-system-*` processes are not orphaned).
- On Windows, `WindowsJobGuard` sets `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, guaranteeing child `qemu-system-x86_64` processes terminate even if Droidy crashes or exits abruptly.

## Configuration & Deployment Topology

- **Local-only desktop app**: No remote backend server owned by Droidy. Outbound HTTPS traffic goes only to Google Android SDK repositories (`dl.google.com`) and pinned GitHub Releases (`github.com`) during provisioning or AEHD installation.
- **Fixed emulator port**: Single instance bound to console port `5554` (`emulator-5554`) and ADB forward port `27183`.
- **Frameless Tauri window**: `decorations: false` in `src-tauri/tauri.conf.json`, with explicit window permissions granted in `src-tauri/capabilities/default.json`.
