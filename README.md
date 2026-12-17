<div align="center">
  <img src="src/assets/droidy-icon.png" alt="Droidy Logo" width="96" height="96" />
  <h1>Droidy</h1>
  <p>
    <strong>An ultra-lightweight, open-source Windows &amp; macOS Android emulator with Google Play Store built in — no Android Studio, no Java, no ads.</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20%7C%20macOS%2013.3%2B-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows & macOS" />
    <img src="https://img.shields.io/badge/Android-11%20%7C%2013%20(Play%20Store)-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android 11 & 13" />
    <img src="https://img.shields.io/badge/Built%20with-Tauri%20v2%20%2B%20Rust-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2 + Rust" />
    <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19 + TypeScript" />
    <img src="https://img.shields.io/badge/Zero-Java%20%7C%20Studio%20%7C%20Ads-10B981?style=flat-square" alt="Zero Java, Studio, Ads" />
  </p>
</div>

---

## Screenshots

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="docs/screenshots/dashboard.png" alt="Droidy Launch Dashboard" width="380" />
        <br />
        <sub><b>Launch Dashboard</b> — Guided 4-step readiness check &amp; dynamic hardware specs</sub>
      </td>
      <td align="center" width="50%">
        <img src="docs/screenshots/emulator.png" alt="Droidy Running Android 13" width="380" />
        <br />
        <sub><b>Live Android 13</b> — Edge-to-edge dark frame, Google Play Store &amp; docked toolbar</sub>
      </td>
    </tr>
  </table>
</div>

---

## Why Droidy?

Running Android apps on Windows or macOS usually means choosing between two painful extremes:
- **Heavy commercial emulators** packed with ads, background telemetry, bloatware, and sluggish launchers, or
- **Android Studio** requiring gigabytes of IDE tooling, Java/JDK configuration, and complex AVD setup.

**Droidy** strips away everything unnecessary and gives you a fast, clean, single-window Android 11 / 13 desktop experience powered by official Google system images, Rust, QEMU, `scrcpy`, and WebCodecs.

---

## Key Features

- **Zero-Java, Zero-Studio Provisioning & Integrity Checks**
  - The Rust backend parses Google's official SDK XML repositories (`repository2-3.xml`, `sys-img2-3.xml`) directly — automatically downloading and extracting `platform-tools`, `emulator` (QEMU), official `google_apis_playstore` system images (`arm64-v8a` on Apple Silicon Macs, `x86_64` on Windows & Intel Macs), and `scrcpy-server` v3.1 into a self-contained `%LOCALAPPDATA%\Droidy` (Windows) or `~/Library/Application Support/Droidy` (macOS) directory.
  - Verifies SHA-1 for official Google SDK archives, validates Unix symlink targets against archive escape, and verifies pinned SHA-256 checksums for `scrcpy-server` v3.1 and AEHD v2.2 using atomic `.part` downloads.
- **Official Google Play Store & Native Architecture Support**
  - Runs official **Android 13 (API 33)** and **Android 11 (API 30)** `google_apis_playstore` images — native `arm64-v8a` on Apple Silicon (zero Rosetta) and `x86_64` with Google's built-in `libndk_translation` for ARM64 apps on Windows & Intel.
- **Low-Latency Single-Window Streaming & Responsive Touch**
  - Boots QEMU headlessly (`-no-window`) and streams H.264 video via `scrcpy-server` over an authenticated local WebSocket bridge (256-bit CSPRNG session token + `Origin` allowlist + clean EOF shutdown propagation) directly into a hardware-accelerated **WebCodecs `<canvas>`** (ISO `avcC` with Annex-B fallback across Chromium WebView2 and macOS WKWebView, plus an optional native window fallback mode).
  - Uses `TCP_NODELAY`, native finger touch events (`POINTER_ID_GENERIC_FINGER`), and high-polling mouse throttling for responsive, zero-drop taps and drags.
- **Auto-Boot, Race-Free Lifecycle & Fast Startup Pipeline**
  - Once all setup checks are complete, Droidy **automatically boots Android on launch** — no extra Launch click needed (stopping via Power returns to the dashboard to adjust specs or storage).
  - **Quick Boot** snapshots (with automatic single cold-boot recovery if a snapshot is stale), session-verified accelerator checks, atomic `settings.json` persistence, and asynchronous single-shell non-root debloating (`pm disable-user` + `0.0` animation scale) keep restarts fast (~2–5s).
  - **Windows Job Object** / **Unix process-group** binding, generation-guarded start/stop transitions, and live external-exit detection guarantee zero orphaned QEMU/ADB processes.
- **Hardware Acceleration & One-Click Diagnostics**
  - Automatically inspects CPU virtualization (`Intel VT-x` / `AMD SVM`), **WHPX** (verifying `WinHvPlatform.dll`), and **AEHD** driver status — with one-click AEHD installation and WHPX enablement built right into the dashboard.
- **Adaptive Chrome & 16:9 / 9:16 Smart Rotation**
  - Clean light gallery dashboard when idle; seamlessly transitions to a sleek dark bezel with a custom frameless titlebar and docked toolbar rail when Android is running.
  - One-click **Portrait ↔ Landscape** rotation (works even on Pixel Launcher home screen) that switches between **9:16** and **16:9**, while manual window resizing automatically snaps to keep zero black bars.
- **In-App Storage Manager**
  - Built-in **Settings → Storage** tab shows total `%LOCALAPPDATA%\Droidy` usage and per-component sizes (Android 13/11 images, AVD data & snapshots, QEMU, ADB, `scrcpy`, AEHD cache, screenshots, shared folder) with power-off-guarded 2-click deletion.
- **Everyday Productivity Tools**
  - Drag & drop `.apk` files directly onto the window to install.
  - Drag & drop any other file to push it to `/sdcard/Download/Droidy` + one-click shared folder access.
  - Instant screenshots, volume controls, Android navigation keys (Back / Home / Recents), and live CPU / RAM / FPS telemetry.
- **15 Languages Built In**
  - English, Korean, Japanese, Simplified Chinese, Traditional Chinese (TW & HK), German, Spanish (LATAM), French, Indonesian, Italian, Portuguese (BR), Thai, Turkish, and Vietnamese — including localized boot/shutdown stages and structured backend error messages.

---

## First-Time Setup Guide

Droidy guides you through a 4-step readiness checklist on launch. Once all four checkmarks turn green, you are ready to boot Android.

### Step 1 — Enable CPU Virtualization in BIOS
Hardware virtualization is required for smooth Android emulation.
1. Open **Task Manager** (`Ctrl + Shift + Esc`) → **Performance** → **CPU** and check **Virtualization**.
2. If it shows **Disabled**, reboot into your motherboard BIOS/UEFI (`Del`, `F2`, or `F10` at startup) and enable:
   - **AMD CPUs**: `SVM Mode` → **Enabled** (typically under *Advanced → CPU Configuration* or *Overclocking → CPU Features*)
   - **Intel CPUs**: `Intel Virtualization Technology (VT-x)` → **Enabled**
3. Save & reboot, then click **Recheck** in Droidy.

### Step 2 — Enable Hypervisor Acceleration (WHPX or AEHD)
Droidy automatically detects your hypervisor status:
- **If Windows Hyper-V / Memory Integrity (VBS) is enabled**: Click **Enable WHPX** in Step 2 (or enable *Windows Hypervisor Platform* in *Turn Windows features on or off*) and reboot once.
- **If Hyper-V / VBS is disabled**: Click **Install AEHD** in Step 2 to automatically download and install Google's official Android Emulator Hypervisor Driver with UAC elevation.

### Step 3 — Choose Android Version & Download Runtime Files
1. Pick **Android 13 (API 33)** (recommended for latest apps) or **Android 11 (API 30)** (lighter footprint).
2. Click **Download Missing Files** in Step 3.
3. Droidy automatically downloads and extracts `platform-tools`, `emulator`, the official `google_apis_playstore;x86_64` system image, and `scrcpy-server` into `%LOCALAPPDATA%\Droidy` — no Android Studio or Java required.

### Step 4 — Configure Device Specs & Auto-Boot
1. Select your preferred **RAM** (`2GB–12GB`), **CPU cores** (`2C–12C`), and **Resolution** (`720p–1440p`). Options automatically scale to your host PC's hardware.
2. Click **Launch** for your first boot (~20–40 seconds to initialize Android).
3. On subsequent launches, once all 4 checks are green, Droidy **automatically boots straight into Android** (~2–5 seconds via Quick Boot). Click **Power** anytime to stop Android and return to the dashboard.

<div align="center">
  <img src="docs/screenshots/setup-steps.png" alt="Droidy Virtualization and Runtime Files Checklist" width="380" />
  <br />
  <sub>Built-in hardware virtualization check (WHPX / AEHD) and zero-Java SDK runtime verification</sub>
</div>

---

## User Guide

### Docked Sidebar Controls

| Control | Description |
| :--- | :--- |
| **Power** | Start or gracefully stop the emulator (saves a Quick Boot snapshot on stop and returns to the dashboard) |
| **Rotate** | Toggle **Portrait (9:16) ↔ Landscape (16:9)** — rotates home screen & apps and resizes the Droidy window (`500×850` ↔ `960×552`) |
| **Volume Up / Down** | Adjust Android media & system volume |
| **Screenshot** | Capture a crisp PNG screenshot directly into `%LOCALAPPDATA%\Droidy\screenshots` |
| **Install APK** | Open a file picker to sideload any `.apk` into Android |
| **Shared Folder** | Open `%LOCALAPPDATA%\Droidy\shared` in Windows File Explorer |
| **Debloat** | Run non-root debloating (`pm disable-user`) and disable UI animations on demand |
| **Back / Home / Recents** | Standard Android system navigation buttons |
| **Settings** | Open **General** settings (language, display mode, Quick Boot, auto-debloat, audio, snapshot reset) and **Storage** manager |

### Installing Apps & APKs
- **Google Play Store**: Open the Play Store icon on the Android home screen, sign in with your Google account, and install apps normally.
- **Drag & Drop APK**: Drag any `.apk` file from Windows Explorer directly onto the running Droidy window to install it automatically.
- **Sidebar Picker**: Click the **Install APK** button on the right toolbar.

### Transferring Files (PC ↔ Android)
- Drag and drop any non-APK file (images, PDFs, videos, archives) onto the running Droidy window — it is pushed directly to `/sdcard/Download/Droidy` inside Android.
- Click **Shared Folder** in the sidebar to open `%LOCALAPPDATA%\Droidy\shared` on Windows.

### Screen Rotation & Aspect-Ratio Resizing
- Click the **Rotate** button in the sidebar to switch between **Portrait (9:16)** and **Landscape (16:9)**. Droidy rotates both the home screen and apps cleanly and adjusts the desktop window (`500×850` ↔ `960×552`).
- Drag any window edge to scale the emulator up or down — Droidy automatically snaps the window height to maintain an exact **9:16** or **16:9** aspect ratio with zero black bars.

<div align="center">
  <img src="docs/screenshots/landscape.png" alt="Droidy Landscape Mode with Live Telemetry" width="680" />
  <br />
  <sub>One-click landscape rotation — window auto-resizes to 16:9 with live CPU / RAM / FPS telemetry in the titlebar</sub>
</div>

### Settings & Storage Management
Click the **Settings** gear icon at the bottom right to open two tabs:
- **General**:
  - **Language**: Switch between 15 built-in interface languages on the fly.
  - **Display Mode**: `Integrated Window` (single-window WebCodecs streaming, default) or `Native Window` (separate QEMU window fallback).
  - **Quick Boot Snapshot**: Toggle fast 2–3s resume or click **Reset Quick Boot Snapshot** for a clean boot state.
  - **Auto Non-Root Debloat**: Automatically disable unused preinstalled Google apps & animations in the background on boot.
  - **Audio Output**: Toggle guest audio on/off to save extra host resources.
- **Storage**:
  - View total disk space used inside `%LOCALAPPDATA%\Droidy` and exact per-item sizes (Android 13/11 images, AVD data & snapshots, QEMU engine, ADB tools, `scrcpy-server`, AEHD cache, screenshots, shared folder).
  - Power off Android to unlock safe 2-click deletion (`Delete` → `Confirm?`) for individual items — dashboard readiness updates immediately.

<div align="center">
  <img src="docs/screenshots/settings.png" alt="Droidy Settings Modal" width="380" />
  <br />
  <sub>Settings modal — language, display mode, Quick Boot snapshot, non-root debloat, and audio controls</sub>
</div>

---

## Troubleshooting

| Symptom | Cause & Fix |
| :--- | :--- |
| **Step 2 shows `SVM Disabled` / `VT-x Disabled`** | CPU virtualization is turned off in BIOS. Enable **SVM Mode** (AMD) or **Intel VT-x** (Intel) in BIOS/UEFI, reboot, and click **Recheck**. |
| **AEHD installed, but service stays Stopped** | Windows Hyper-V or **Core Isolation → Memory Integrity (VBS)** is active and reserves hardware virtualization. Click **Enable WHPX** in Step 2 instead (WHPX works cleanly alongside VBS/Hyper-V). |
| **Emulator boots but screen stays black** | Your GPU driver or WebView2 may not support WebCodecs H.264 hardware decoding. Open **Settings** and switch **Render Mode** to **Native**, then restart the emulator. |
| **Android gets stuck on boot / snapshot corrupted** | Stop the emulator, open **Settings → General → Reset Quick Boot Snapshot**, and relaunch. |
| **Want to free up disk space or clean reinstall** | Power off Android and delete individual items in **Settings → Storage**, or close Droidy and delete `%LOCALAPPDATA%\Droidy`. |

---

## Architecture

```mermaid
flowchart LR
    UI["React 19 + TypeScript UI<br/>(Tauri v2 WebView2)"]
    WS["Local WebSocket Bridge<br/>(H.264 + Touch/Key Control)"]
    RUST["Rust Backend<br/>(SDK Provisioner · AVD · ADB · Preflight)"]
    SCRCPY["scrcpy-server v3.1<br/>(inside Android)"]
    QEMU["Headless QEMU Emulator<br/>(WHPX / AEHD + -gpu host)"]

    UI <-->|Tauri IPC| RUST
    UI <-->|WebCodecs & Input| WS
    WS <-->|ADB Port Forward| SCRCPY
    RUST -->|Job Object + CLI| QEMU
    RUST -->|ADB| SCRCPY
```

### Self-Contained Local Data (`%LOCALAPPDATA%\Droidy`)

All downloaded runtimes and user data live cleanly inside a single folder:

```text
%LOCALAPPDATA%\Droidy\
├── sdk\            # platform-tools, emulator, system-images (API 30 / 33)
├── avd\            # Managed AVD configs & Quick Boot snapshots
├── bin\            # scrcpy-server-v3.1
├── shared\         # Host ↔ Android shared folder
├── screenshots\    # Captured PNG screenshots
└── settings.json   # Persistent app & hardware preferences
```

---

## System Requirements

| Requirement | Details |
| :--- | :--- |
| **OS** | **Windows 10 / 11** (64-bit) or **macOS 13.3+** (Ventura or newer, Apple Silicon M1–M4 & Intel) |
| **CPU** | **Windows**: x86_64 with BIOS virtualization (**Intel VT-x** / **AMD SVM Mode**) · **macOS**: Apple Silicon (`arm64-v8a` native images) or Intel x86_64 |
| **Hypervisor** | **Windows**: **WHPX** or **AEHD** (1-click install inside Droidy) · **macOS**: Built-in **Hypervisor.framework (HVF)** (no driver needed) |
| **Memory** | 8 GB RAM minimum (16 GB+ recommended for 4–8 GB guest allocation) |
| **Storage** | 8 GB+ free disk space for Android system image & emulator runtime |

> **macOS First Launch**: Open-source `.dmg` builds are unsigned/unnotarized. After dragging `Droidy.app` into `/Applications`, run `xattr -cr /Applications/Droidy.app` once in Terminal (or Right-click → Open).

---

## Quick Start (Development)

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain)
- [Tauri v2 Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2 + MSVC Build Tools)

### Run, Test & Build

```bash
# 1. Install frontend dependencies
npm install

# 2. Launch in development mode (Vite + Tauri hot reload)
npm run tauri dev

# 3. Type-check and build frontend bundle
npm run build

# 4. Run frontend unit tests (Vitest)
npm test

# 5. Run Rust unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# 6. Build production installers (.exe / .msi on Windows, .dmg on macOS)
npm run tauri build
```

Built installers are output to:
- `src-tauri/target/release/bundle/nsis/` (`.exe`, Windows)
- `src-tauri/target/release/bundle/msi/` (`.msi`, Windows)
- `src-tauri/target/release/bundle/dmg/` (`.dmg`, macOS)

> On Windows, you can also double-click `run-droidy.bat` (dev launch) or `build-droidy.bat` (production build).

---

## Non-Goals

To keep Droidy fast, simple, and maintainable, the following are intentionally **out of scope**:
- Multi-instance managers / instance cloning farms
- Game keymapping overlays & macro scripting engines
- Ads, bundled offers, or background launcher services

---

## Documentation

Full technical documentation lives in [`docs/README.md`](docs/README.md).

- **Recommended reading order**: [Overview](docs/01-overview.md) → [Architecture](docs/02-architecture.md) → [Frontend](docs/03-frontend.md) → [Backend IPC & Streaming](docs/04-backend-ipc.md) → [Data Model](docs/05-data-model.md) → [Dev & Deployment](docs/06-development-and-deployment.md)
- **Task shortcuts**: [Security & Known Issues](docs/07-security-and-known-issues.md) · [File Index](docs/08-file-index.md) · [Changelog](docs/CHANGELOG.md)
- **Maintenance rule**: Code and affected documentation must be updated in the **same commit or PR**. Update [`docs/08-file-index.md`](docs/08-file-index.md) when files are added, moved, or deleted, and record material updates in [`docs/CHANGELOG.md`](docs/CHANGELOG.md). See [`docs/09-documentation-maintenance.md`](docs/09-documentation-maintenance.md) for details.

---

## License

Open-source software. See repository license details for usage and distribution terms.
