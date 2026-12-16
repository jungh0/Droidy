<div align="center">
  <img src="src/assets/droidy-icon.png" alt="Droidy Logo" width="96" height="96" />
  <h1>Droidy</h1>
  <p>
    <strong>An ultra-lightweight, open-source Windows Android emulator with Google Play Store built in — no Android Studio, no Java, no ads.</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows 10/11" />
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

Running Android apps on Windows usually means choosing between two painful extremes:
- **Heavy commercial emulators** packed with ads, background telemetry, bloatware, and sluggish launchers, or
- **Android Studio** requiring gigabytes of IDE tooling, Java/JDK configuration, and complex AVD setup.

**Droidy** strips away everything unnecessary and gives you a fast, clean, single-window Android 11 / 13 desktop experience powered by official Google system images, Rust, QEMU, `scrcpy`, and WebCodecs.

---

## Key Features

- **Zero-Java, Zero-Studio Provisioning**
  - The Rust backend parses Google's official SDK XML repositories (`repository2-3.xml`, `sys-img2-3.xml`) directly — automatically downloading and extracting `platform-tools`, `emulator` (QEMU), `google_apis_playstore;x86_64` system images, and `scrcpy-server` v3.1 into a self-contained `%LOCALAPPDATA%\Droidy` directory.
- **Official Google Play Store & ARM64 App Support**
  - Runs official **Android 13 (API 33)** and **Android 11 (API 30)** `google_apis_playstore` x86_64 images with Google's built-in `libndk_translation` for ARM64 apps.
- **Low-Latency Single-Window Streaming**
  - Boots QEMU headlessly (`-no-window`, `-gpu host`) and streams H.264 video via `scrcpy-server` over a local WebSocket bridge directly into a hardware-accelerated **WebCodecs `<canvas>`** (with an optional native window fallback mode).
- **Hardware Acceleration & One-Click Diagnostics**
  - Automatically inspects CPU virtualization (`Intel VT-x` / `AMD SVM`), **WHPX**, and **AEHD** driver status — with one-click AEHD installation and WHPX enablement built right into the dashboard.
- **Truly Lightweight by Design**
  - **Quick Boot** snapshots for 2–5 second restarts.
  - Non-root automatic debloating (`pm disable-user`) and `0.0` animation scale.
  - **Windows Job Object** process binding so closing Droidy guarantees zero orphaned QEMU/ADB processes.
- **Adaptive Chrome & Smart Rotation**
  - Clean light gallery dashboard when idle; seamlessly transitions to a sleek dark bezel with a custom frameless titlebar and docked toolbar rail when Android is running.
  - One-click **Portrait ↔ Landscape** rotation (`wm user-rotation`) that automatically resizes the desktop window — and auto-adapts when apps or games change orientation on their own.
- **Everyday Productivity Tools**
  - Drag & drop `.apk` files directly onto the window to install.
  - Drag & drop any other file to push it to `/sdcard/Download/Droidy` + one-click shared folder access.
  - Instant screenshots, volume controls, Android navigation keys (Back / Home / Recents), and live CPU / RAM / FPS telemetry.
- **15 Languages Built In**
  - English, Korean, Japanese, Simplified Chinese, Traditional Chinese (TW & HK), German, Spanish (LATAM), French, Indonesian, Italian, Portuguese (BR), Thai, Turkish, and Vietnamese.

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
| **OS** | Windows 10 / 11 (64-bit) |
| **CPU** | x86_64 with hardware virtualization enabled in BIOS (**Intel VT-x** or **AMD SVM Mode**) |
| **Hypervisor** | **WHPX** (Windows Hypervisor Platform) or **AEHD** (Android Emulator Hypervisor Driver — installable in 1 click inside Droidy) |
| **Memory** | 8 GB RAM minimum (16 GB+ recommended for 4–8 GB guest allocation) |
| **Storage** | 8 GB+ free disk space for Android system image & emulator runtime |

---

## Quick Start (Development)

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain)
- [Tauri v2 Windows prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2 + MSVC Build Tools)

### Run & Build

```bash
# 1. Install frontend dependencies
npm install

# 2. Launch in development mode (Vite + Tauri)
npm run tauri dev

# 3. Build production Windows installer (.exe / .msi)
npm run tauri build

# 4. Run Rust unit tests
cargo test --manifest-path src-tauri/Cargo.toml
```

> On Windows, you can also use the included helper scripts (`run-androidlite.bat` / `build-androidlite.bat`) for quick local launch and packaging.

---

## Non-Goals

To keep Droidy fast, simple, and maintainable, the following are intentionally **out of scope**:
- Multi-instance managers / instance cloning farms
- Game keymapping overlays & macro scripting engines
- Ads, bundled offers, or background launcher services

---

## License

Open-source software. See repository license details for usage and distribution terms.
