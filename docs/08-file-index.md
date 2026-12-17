# 08 — File Index

- **Inspected revision**: `v0.3.3` (`main`, 2026-12-17)
- **Coverage status**: Every first-party file listed in the tables below was **read in full** during this pass (except `src/i18n/index.ts`, where type definitions, `ko` dictionary, `vi` tail, `SUPPORTED_LOCALES`, `normalizeLocale`, and `getTranslations` were read and all 15 locale keys verified). Vendored UI components, generated schemas, lockfiles, and binary assets are grouped under explicit exclusion globs below.
- **Maintenance rule**: Update this file in the same commit/PR whenever in-scope files are added, moved, renamed, deleted, or change responsibility (see [09-documentation-maintenance.md](09-documentation-maintenance.md)).

## Root Configuration, Scripts & CI

| Path | Status | Responsibility |
| :--- | :--- | :--- |
| `.gitattributes` | Read | Enforces automatic LF normalization for text files |
| `.gitignore` | Read | Ignores `node_modules/`, `dist/`, `src-tauri/target/`, logs, and OS metadata |
| `.github/workflows/release.yml` | Read | GitHub Actions workflow running `npm test`, `cargo test`, and publishing Windows (`.exe`/`.msi`) & macOS (`.dmg`) releases on `v*` tags |
| `AGENTS.md` | Written | Root agent contract enforcing same-change documentation maintenance |
| `README.md` | Read & Updated | Public English overview, screenshots, setup/usage/troubleshooting guides, and docs navigation |
| `index.html` | Read | Vite HTML entry loading Noto Sans web fonts and `/src/main.tsx` |
| `package.json` | Read | Frontend dependencies and `dev`, `build`, `test`, `preview`, `tauri` scripts (`droidy`) |
| `tsconfig.json` | Read | Strict ES2022 TypeScript config with `@/*` path alias |
| `tsconfig.node.json` | Read | Composite TypeScript config for `vite.config.ts` |
| `vite.config.ts` | Read | Vite 5 + React + Tailwind v4 config (`localhost:1420`, ignores `src-tauri/**`) |
| `run-droidy.bat` | Read | Windows helper script to install deps (if missing) and run `npm run tauri dev` |
| `build-droidy.bat` | Read | Windows helper script to run `npm run tauri build` and open the bundle folder |

## Rust Backend (`src-tauri/`)

| Path | Status | Responsibility |
| :--- | :--- | :--- |
| `src-tauri/Cargo.toml` | Read | Rust crate manifest (`droidy` / `droidy_lib`) and Windows-only `windows-sys` deps |
| `src-tauri/build.rs` | Read | Tauri v2 build script (`tauri_build::build()`) |
| `src-tauri/tauri.conf.json` | Read | Tauri app metadata (`Droidy`, `dev.droidy.app`), frameless `500×850` window config, bundle targets |
| `src-tauri/capabilities/default.json` | Read | Tauri v2 window/dialog/opener capability permissions for `main` window |
| `src-tauri/src/main.rs` | Read | Binary entry point invoking `droidy_lib::run()` |
| `src-tauri/src/lib.rs` | Read | `AppState`, 19 Tauri IPC commands, lifecycle generation guards, boot polling loop, plugin setup, and close-event shutdown |
| `src-tauri/src/config.rs` | Read | `%LOCALAPPDATA%\Droidy` path helpers, `AppSettings` schema/defaults, JSON load/save |
| `src-tauri/src/preflight.rs` | Read | Host RAM/disk/CPU/BIOS/WHPX/AEHD diagnostics, SDK inspection, UAC AEHD/WHPX installers |
| `src-tauri/src/sdk_provisioner.rs` | Read | Zero-Java Google SDK XML parser, SHA-1 verified downloader/extractor, `scrcpy-server` fetcher, unit tests |
| `src-tauri/src/avd_manager.rs` | Read | Play Store AVD `.ini` & `config.ini` generator, Quick Boot snapshot wiper, unit test |
| `src-tauri/src/emulator_runner.rs` | Read | Headless QEMU arg builder, child spawn + rolling logs, Windows Job Object guard, graceful stop, stats, unit tests |
| `src-tauri/src/adb.rs` | Read | ADB CLI wrapper (keyevents, rotation lock, APK install, file push, screenshots, non-root debloat, `emu kill`) |
| `src-tauri/src/scrcpy_bridge.rs` | Read | `scrcpy-server` v3.1 push/forward/launch and local WebSocket H.264/control bridge, unit tests |
| `src-tauri/src/storage.rs` | Written | Allowlisted `%LOCALAPPDATA%\Droidy` storage size inspection and deletion helpers, unit tests |

## React Frontend (`src/`)

| Path | Status | Responsibility |
| :--- | :--- | :--- |
| `src/main.tsx` | Read | React 19 root mount (`React.StrictMode`) |
| `src/App.tsx` | Read | Top-level app state, Tauri IPC/events, drag-and-drop, rotation auto-resize, adaptive dark/light shell |
| `src/index.css` | Read | Tailwind v4 import, `@custom-variant dark` override, Noto Sans font stack, custom scrollbars/animations |
| `src/vite-env.d.ts` | Read | Vite client TypeScript type reference |
| `src/types/emulator.ts` | Read | TypeScript contracts mirroring Rust IPC structs and lifecycle union |
| `src/hooks/useScrcpyStream.ts` | Read | WebSocket H.264 stream consumer, SPS parser, WebCodecs `VideoDecoder`, canvas renderer, FPS counter |
| `src/lib/scrcpyControl.ts` | Read | Binary scrcpy v3.1 control encoders (touch, scroll, keycode, text) and DOM-to-Android key map |
| `src/lib/__tests__/scrcpyControl.test.ts` | Written | Vitest unit tests for `scrcpyControl.ts` binary encoders and key mapping |
| `src/lib/__tests__/scrcpyStreamHelpers.test.ts` | Written | Vitest unit tests for `useScrcpyStream.ts` Annex-B / AVCC H.264 helpers |
| `src/lib/__tests__/backendMessages.test.ts` | Written | Vitest unit tests for `backendMessages.ts` boot stage & error code localization |
| `src/i18n/index.ts` | Read (structure + `ko`/`vi`/helpers) | 15-locale translation dictionary (`SUPPORTED_LOCALES`, `normalizeLocale`, `getTranslations`) |
| `src/i18n/backendMessages.ts` | Written | Localized boot stage (`emulator-boot-status`) and structured `[ERR_*]` backend message translator |
| `src/components/StatusBar.tsx` | Read | `36px` custom frameless titlebar with drag region, brand/version badge, telemetry, and window controls |
| `src/components/Sidebar.tsx` | Read | `42px` docked right toolbar rail (power, cold boot, rotate, volume, tools, Android nav, settings) |
| `src/components/EmulatorCanvas.tsx` | Read | Main viewport switching between live WebCodecs `<canvas>`, native notice, dashboard, spinner, drop zone |
| `src/components/LaunchDashboard.tsx` | Read | 4-step readiness roadmap, dynamic host-scaled RAM/CPU/resolution selectors, provisioning progress, Launch bar |
| `src/components/SettingsModal.tsx` | Read | Settings dialog for language, display mode, Quick Boot, auto-debloat, audio, and snapshot reset |
| `src/components/MiniDroid.tsx` | Read | Branded app icon with live readiness indicator dot |
| `src/components/LiquidBackdrop.tsx` | Read | Gallery-white (`#fafafa`) backdrop for non-dark states |
| `src/components/liquid-glass/index.ts` | Read | Barrel export for vendored Liquid Glass UI component kit |

## Documentation (`docs/`)

| Path | Status | Responsibility |
| :--- | :--- | :--- |
| `docs/README.md` | Written | Documentation home, reading order, task shortcuts, and conventions |
| `docs/01-overview.md` | Written | Product scope, tech stack, implemented vs. partial status, repo map |
| `docs/02-architecture.md` | Written | System architecture, module ownership, runtime sequences, deployment topology |
| `docs/03-frontend.md` | Written | Frontend shell, components, WebCodecs pipeline, i18n, change-impact checklist |
| `docs/04-backend-ipc.md` | Written | All 19 Tauri IPC commands, events, and local WebSocket binary protocol |
| `docs/05-data-model.md` | Written | `AppSettings` schema, `%LOCALAPPDATA%\Droidy` layout, AVD `config.ini` contract |
| `docs/06-development-and-deployment.md` | Written | Local dev/build/test commands, env vars, and GitHub Actions release pipeline |
| `docs/07-security-and-known-issues.md` | Written | Prioritized security findings, runtime defects, dead code, and test gaps |
| `docs/08-file-index.md` | Written | Complete first-party file index and exclusion rules (this file) |
| `docs/09-documentation-maintenance.md` | Written | Same-change documentation policy and change-category mapping |
| `docs/CHANGELOG.md` | Written | Chronological record of material documentation updates |

## Excluded / Grouped Vendored, Generated & Binary Families

The following tracked or untracked paths are intentionally excluded from per-file line-by-line indexing:

| Glob / Pattern | Category | Purpose / Generator |
| :--- | :--- | :--- |
| `src/components/liquid-glass/**` (except `index.ts`) | Vendored UI library | 37 implementation files installed from `bilalgursen/liquid-glass` registry (WebGL2/CSS glass primitives & controls) |
| `src-tauri/gen/schemas/**` | Generated JSON schemas | Auto-generated by `tauri-build` (`acl-manifests.json`, `capabilities.json`, `desktop-schema.json`, `windows-schema.json`) |
| `docs/screenshots/**` | Binary assets | 5 PNG UI screenshots embedded in `README.md` (`dashboard.png`, `emulator.png`, `setup-steps.png`, `landscape.png`, `settings.png`) |
| `src/assets/**`, `src-tauri/icons/**` | Binary assets | App icon PNG/ICO assets (`droidy-icon.png`, `icon.png`, `icon.ico`) |
| `package-lock.json`, `src-tauri/Cargo.lock` | Lockfiles | Auto-generated npm and Cargo dependency resolution lockfiles |
| `node_modules/**`, `dist/**`, `src-tauri/target/**` | Ignored build/vendor outputs | Gitignored dependency and build output directories |
