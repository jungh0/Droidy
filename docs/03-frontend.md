# 03 — Frontend Architecture

## Bootstrap, Styling & Shell

- **Entry**: `index.html` loads Google Fonts (`Noto Sans` across Latin, KR, JP, SC, TC, and Thai) and mounts `src/main.tsx` → `src/App.tsx`.
- **Styling**: Tailwind CSS v4 (`@import "tailwindcss";` in `src/index.css`) with `@custom-variant dark (&:where(.dark, .dark *));` so Windows OS dark mode does not override the gallery-white (`#fafafa`) dashboard theme.
- **Adaptive Chrome**: `App.tsx` computes `isDarkShell = lifecycle === "running" && settings.renderMode === "integrated"`.
  - When `false` (dashboard, booting, stopping, error, native mode): light `#fafafa` backdrop (`LiquidBackdrop`), light custom titlebar, and light docked right sidebar.
  - When `true` (live integrated Android): dark `#0b0b0d` / `#111114` frame, dark custom titlebar with live telemetry, dark docked `42px` toolbar rail, and dark translucent toast pill.

## Screen & Component Responsibilities

| Component | Path | Responsibility |
| :--- | :--- | :--- |
| `App` | `src/App.tsx` | Root state (`settings`, `preflight`, `lifecycle`, `streamInfo`, `stats`, `toast`), automatic boot on startup when all requirements are met, Tauri event listeners (`provisioning-progress`, `emulator-boot-status`), native drag-and-drop handler, 2s stats polling (with external QEMU exit detection), stream-driven window aspect snapping, and adaptive shell layout |
| `StatusBar` | `src/components/StatusBar.tsx` | `36px` custom frameless titlebar (`data-tauri-drag-region`), brand/status indicator, Android version pill, live CPU/RAM/FPS/uptime telemetry, and Windows minimize/maximize/close buttons |
| `EmulatorCanvas` | `src/components/EmulatorCanvas.tsx` | Switches main viewport between `<canvas>` (integrated WebCodecs stream sized via `ResizeObserver` for exact aspect fit & touch mapping across WebView2/WKWebView, plus in-viewport error overlay), native-mode notice, `LaunchDashboard` (`idle`/`error`), booting/stopping spinner, and drag-and-drop overlay |
| `LaunchDashboard` | `src/components/LaunchDashboard.tsx` | Guided 4-step vertical roadmap (`Android Version` → `Virtualization` → `Runtime Files` → `Device Specs`), dynamic RAM (`2–12GB`) and CPU core (`2–12C`) option builders based on host PC specs, one-click AEHD/WHPX actions, download progress bar, and bottom Launch bar |
| `Sidebar` | `src/components/Sidebar.tsx` | `42px` docked right toolbar rail with Power, Portrait/Landscape Rotate, Volume Up/Down, Screenshot, Install APK, Shared Folder, Debloat, Android Nav (Back/Home/Recents), and Settings buttons |
| `SettingsModal` | `src/components/SettingsModal.tsx` | Two-tab modal: **General** (`language`, `renderMode`, `useQuickBoot`, `autoDebloat`, `enableAudio`, snapshot reset) and **Storage** (lists installed `%LOCALAPPDATA%\Droidy` items with sizes and power-off-guarded 2-click deletion) |
| `MiniDroid` | `src/components/MiniDroid.tsx` | Renders `src/assets/droidy-icon.png` with a readiness dot (`emerald-500` when ready, `amber-400` otherwise) |
| `LiquidBackdrop` | `src/components/LiquidBackdrop.tsx` | Fixed `#fafafa` full-viewport backdrop rendered behind non-dark states |
| `liquid-glass/*` | `src/components/liquid-glass/` | Vendored WebGL2/CSS Liquid Glass component kit (`GlassButton`, `GlassTabs`, `GlassCard`, `GlassStyles`, `controls/Switch`) |

## Video Decoding & Input Pipeline

- **`useScrcpyStream` (`src/hooks/useScrcpyStream.ts`)**:
  - Connects to `streamInfo.wsUrl` with `binaryType = "arraybuffer"`.
  - Reads initial JSON `meta` message (`width`, `height`), then parses binary frame packets (`[1B flags][8B BE ptsUs][payload]`).
  - On `isConfig` (`flags & 1`), parses Annex-B SPS (type 7) and PPS (type 8) NAL units into an ISO/IEC 14496-15 `avcC` `description` buffer + `avc1.<profile><compat><level>` codec string and configures `VideoDecoder` with `hardwareAcceleration: "no-preference"` and `optimizeForLatency: true` for cross-engine compatibility across Chromium WebView2 and macOS WKWebView/VideoToolbox (falling back to Annex-B if `avcC` fails).
  - Converts incoming Annex-B H.264 frames to 4-byte length-prefixed AVCC chunks when `avcC` mode is active, draws decoded `VideoFrame` onto `<canvas>`, immediately closes each frame, and counts FPS on a 1s interval. Surface errors are displayed over the integrated viewport in `EmulatorCanvas.tsx`.
- **Input mapping (`EmulatorCanvas.tsx` + `src/lib/scrcpyControl.ts`)**:
  - Pointer down/move/up/cancel maps normalized canvas coordinates to `videoWidth × videoHeight` and sends 32-byte `INJECT_TOUCH_EVENT` packets with `setPointerCapture`.
  - Mouse wheel sends 21-byte `INJECT_SCROLL_EVENT` packets (`±0.25` normalized delta).
  - Keyboard maps navigation/editing keys (`Backspace`, `Enter`, `Escape`, `Tab`, arrows, `Delete`, `Home`, `End`, `PageUp`, `PageDown`) to Android keycodes (`INJECT_KEYCODE` down+up) and printable single characters to UTF-8 `INJECT_TEXT`.

## Internationalization (`src/i18n/index.ts`)

- Supports **15 locales**: `ko` (default fallback), `en`, `ja`, `zh-hans`, `zh-hant`, `zh-hk`, `de`, `es-419`, `fr`, `id`, `it`, `pt-br`, `th`, `tr`, `vi`.
- `App.tsx` updates `document.documentElement.lang` whenever `settings.language` changes.
- **Backend status & error localization (`src/i18n/backendMessages.ts`)**: `localizeBootStage()` translates `emulator-boot-status` stages (`spawning`, `recovering`, `booting`, `connecting`, `ready`, `ready_native`) across all 15 locales, and `localizeBackendMessage()` translates structured `[ERR_*]` error codes from Rust and `useScrcpyStream.ts` into the active locale while passing raw OS/QEMU diagnostic output through unchanged.
- **Unit tests (`src/lib/__tests__/*.test.ts`)**: Vitest suite (`npm test`) covering `scrcpyControl.ts` binary encoders, `useScrcpyStream.ts` H.264 Annex-B / AVCC helpers, and `backendMessages.ts` localization.

## Change-Impact Checklist

- Adding a new Tauri command or changing payload shapes → update `src/types/emulator.ts`, callers in `src/App.tsx`, and [04-backend-ipc.md](04-backend-ipc.md).
- Changing default window dimensions or chrome height/width → keep `tauri.conf.json`, `StatusBar.tsx` (`h-9`), `Sidebar.tsx` (`w-[42px]`), and `resizeWindowForOrientation` in `App.tsx` aligned so 9:16 / 16:9 canvas aspect ratio fits without letterboxing.
- Adding UI copy → add keys to `Translations` and all 15 dictionaries in `src/i18n/index.ts`.
