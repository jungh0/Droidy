# 01 — Project Overview

## Product Purpose & Scope

**Droidy** is an open-source Windows & macOS desktop Android emulator built with Tauri v2, Rust, and React 19. Its goal is to run official Google Play Store Android images (**Android 13 / API 33** and **Android 11 / API 30**, automatically selecting `arm64-v8a` on Apple Silicon Macs and `x86_64` on Windows/Intel) in a lightweight single window without requiring Android Studio, Java/JDK, or commercial emulator adware.

### Non-Goals (Observed Scope Boundaries)
- Multi-instance management or instance cloning
- Game keymapping overlays and macro engines
- Adware, bundled installers, or background launcher daemons

## Technology Stack & Key Dependencies

Verified directly from `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`:

| Layer | Technology / Package | Version |
| :--- | :--- | :--- |
| **Desktop Shell** | Tauri (`tauri`, `@tauri-apps/api`, `@tauri-apps/cli`) | `2` / `^2.2.0` |
| **Tauri Plugins** | `tauri-plugin-dialog`, `tauri-plugin-opener` | `2` / `^2.2.0` |
| **Frontend** | React, React DOM, TypeScript, Vite | `^19.0.0`, `^5.6.3`, `^5.4.11` |
| **Styling & UI** | Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `@ui-sdk/core`, `@ui-sdk/react`, vendored `bilalgursen/liquid-glass` | `^4.0.0`, `^0.468.0`, `0.1.0-beta.13` |
| **Rust Async / HTTP / WS** | `tokio` (`full`), `reqwest` (`rustls-tls`, `stream`, `json`), `tokio-tungstenite`, `futures-util` | `1`, `0.12`, `0.24`, `0.3` |
| **SDK Parsing & Archives** | `quick-xml`, `zip`, `sha1`, `sha2`, `getrandom`, `hex`, `serde`, `serde_json` | `0.37`, `2`, `0.10`, `0.11`, `0.2`, `0.4`, `1` |
| **OS / Telemetry** | `sysinfo`, `dirs`, `chrono`, `windows-sys` (Job Objects, Threading, Foundation, Security) | `0.32`, `5`, `0.4`, `0.59` |
| **Android Streaming** | `scrcpy-server` (downloaded at runtime) + browser WebCodecs `VideoDecoder` | `v3.1` |

## Implemented vs. Partial / Legacy Areas

### Verified Implemented Features
- **Zero-Java SDK provisioning** (`src-tauri/src/sdk_provisioner.rs`): Parses Google's `repository2-3.xml` and `sys-img2-3.xml`, verifies SHA-1 for Google SDK archives and pinned SHA-256 for `scrcpy-server-v3.1`, extracts `platform-tools`, `emulator`, `google_apis_playstore` (`arm64-v8a` on Apple Silicon / `x86_64` on Windows & Intel, API 30 / 33) with Unix symlink/permission restoration.
- **Preflight & hypervisor setup** (`src-tauri/src/preflight.rs`): Detects CPU vendor/name/logical cores, BIOS virtualization (`VirtualizationFirmwareEnabled`), WHPX (`HypervisorPresent`), and AEHD service status (`Running` vs present/stopped); provides UAC-elevated one-click AEHD install and WHPX enablement.
- **AVD & headless QEMU lifecycle** (`src-tauri/src/avd_manager.rs`, `src-tauri/src/emulator_runner.rs`): Generates `PlayStore.enabled=true` `config.ini`, spawns QEMU with `-gpu host` and `-no-window` (in integrated mode), binds Windows Job Objects (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), captures early-exit stdout/stderr logs, and supports Quick Boot / Cold Boot / snapshot reset.
- **Integrated WebCodecs streaming & input** (`src-tauri/src/scrcpy_bridge.rs`, `src/hooks/useScrcpyStream.ts`, `src/lib/scrcpyControl.ts`): Forwards H.264 video frames over local WebSocket to `<canvas>` and sends touch, scroll, keycode, and text control packets back to `scrcpy-server`.
- **ADB utilities** (`src-tauri/src/adb.rs`): APK installation (drag-and-drop & file dialog), file push to `/sdcard/Download/Droidy`, PNG screenshots, portrait/landscape rotation (`wm user-rotation lock` + `settings put system user_rotation`), and non-root debloating (`pm disable-user --user 0` + `0.0` animation scale).
- **Adaptive desktop UI & 15 locales** (`src/App.tsx`, `src/components/*`, `src/i18n/index.ts`): Frameless custom titlebar, white 4-step launch dashboard transitioning to dark bezel + docked toolbar rail when running, automatic portrait (`500×850`) ↔ landscape (`960×552`) window resizing, and 15 built-in languages.

### Partial / Unexposed / Legacy Areas
- **Existing SDK reuse**: `preflight.rs` detects `ANDROID_SDK_ROOT` / `ANDROID_HOME` / `%LOCALAPPDATA%\Android\Sdk` and `AppSettings` includes `useExistingSdk`, but `LaunchDashboard.tsx` does not expose a UI toggle to reuse an existing SDK; it always provisions into `settings.sdkRoot`.
- **Streaming quality & debloat package editors**: `maxFps`, `videoBitRate`, and `disabledPackages` are persisted in `settings.json` and consumed by Rust, but `SettingsModal.tsx` does not provide UI controls to edit them.
- **Legacy naming**: `package.json`, `src-tauri/Cargo.toml` (`android-lite` / `android_lite_lib`), `run-androidlite.bat`, and `build-androidlite.bat` still use the pre-rename `android-lite` / `AndroidLite` identifier.

## Top-Level Repository Map

```text
Droidy/
├── .github/workflows/release.yml   # Automated Windows NSIS/MSI release pipeline
├── docs/                           # Technical documentation & README screenshots
├── src/                            # React 19 + TypeScript + Tailwind v4 frontend
├── src-tauri/                      # Tauri v2 + Rust backend & packaging config
├── README.md                       # Public project overview, guides, and screenshots
├── AGENTS.md                       # Documentation maintenance contract
├── package.json / vite.config.ts   # Frontend manifest and Vite dev/build config
└── run-androidlite.bat / build-androidlite.bat  # Windows convenience scripts
```

## Verification Status

- **Code reading**: Full first-party pass completed on 2026-12-17 at revision `3016b56`.
- **Runtime / build checks**: `npm run build` (`tsc --noEmit && vite build`) and `cargo test --manifest-path src-tauri/Cargo.toml` (14/14 tests) passed on 2026-12-17.
