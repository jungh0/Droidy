# 06 — Development & Deployment

## Prerequisites

- **OS**: Windows 10 / 11 (64-bit) with CPU virtualization enabled in BIOS (**AMD SVM Mode** or **Intel VT-x**) and **WHPX** or **AEHD** active for live emulator runs.
- **Tooling**:
  - Node.js 18+ (CI uses Node 20)
  - Rust stable toolchain (`rustc`, `cargo`)
  - Microsoft Edge WebView2 Runtime + Visual Studio C++ Build Tools (Tauri v2 Windows prerequisites)

## Verified Commands

All commands below match `package.json`, `src-tauri/Cargo.toml`, and `.github/workflows/release.yml`:

| Purpose | Command | Last Verified |
| :--- | :--- | :--- |
| Install frontend dependencies | `npm install` (or `npm ci` in CI) | Verified in repo |
| Run dev app (Vite + Tauri hot reload) | `npm run tauri dev` | Verified 2026-12-17 |
| Type-check & build frontend bundle | `npm run build` (`tsc --noEmit && vite build`) | Passed 2026-12-17 |
| Run frontend unit tests (Vitest) | `npm test` (`vitest run`) | Passed (11/11) 2026-12-17 |
| Run Rust unit tests | `cargo test --manifest-path src-tauri/Cargo.toml` | Passed (15/15) 2026-12-17 |
| Build production installers | `npm run tauri build` | Configured in CI (`v0.3.3`) |

### Windows Convenience Scripts
- `run-droidy.bat` — installs `node_modules` if missing, then runs `npm run tauri dev`.
- `build-droidy.bat` — installs `node_modules` if missing, runs `npm run tauri build`, and opens `src-tauri\target\release\bundle` in Explorer.

## Environment Variables

| Variable | Consumer | Default / Behavior |
| :--- | :--- | :--- |
| `TAURI_DEV_HOST` | `vite.config.ts` | Optional dev host override; binds Vite to `localhost:1420` (HMR `1421` when set) |
| `LOCALAPPDATA` | `dirs::data_local_dir()` (`config.rs`) | Base directory for `%LOCALAPPDATA%\Droidy` (falls back to `.`) |
| `ANDROID_SDK_ROOT` / `ANDROID_HOME` | `preflight.rs` (read) & `emulator_runner.rs` (set on child) | Read by `detect_existing_sdk()`; explicitly overridden to `settings.sdkRoot` when spawning `emulator.exe` |
| `ANDROID_AVD_HOME` | `emulator_runner.rs` (set on child) | Explicitly set to `%LOCALAPPDATA%\Droidy\avd` when spawning `emulator.exe` |
| `GITHUB_TOKEN` | `.github/workflows/release.yml` | Provided automatically by GitHub Actions (`permissions: contents: write`) for `tauri-apps/tauri-action@v0` |

## Automated Release Pipeline (`.github/workflows/release.yml`)

- **Trigger**: Pushing a tag matching `v*` (e.g., `v0.2.0`) or manual `workflow_dispatch`.
- **Matrix Runners**:
  - `windows-latest` → `--bundles nsis,msi` (`Droidy_<ver>_windows-x64-setup.exe`, `Droidy_<ver>_windows-x64.msi`)
  - `macos-latest` (`aarch64-apple-darwin`) → `--bundles dmg` (`Droidy_<ver>_macOS-apple-silicon.dmg`, pure Apple Silicon `arm64`, zero Rosetta)
  - `macos-latest` (`x86_64-apple-darwin`) → `--bundles dmg` (`Droidy_<ver>_macOS-intel.dmg`)
- **Steps**:
  1. Checkout repository, set up Node 20 (with `npm` cache) and Rust stable (with target + `swatinem/rust-cache@v2`).
  2. `npm ci`
  3. `npm test`
  4. `cargo test --manifest-path src-tauri/Cargo.toml`
  5. `tauri-apps/tauri-action@v0` → builds installers and publishes a non-draft GitHub Release (`Droidy v__VERSION__`).
- **Version bumping checklist**: Keep `"version"` synchronized across `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` before tagging `vX.Y.Z`.
- **Local bundle output paths**:
  - `src-tauri/target/release/bundle/nsis/` (`.exe`)
  - `src-tauri/target/release/bundle/msi/` (`.msi`)

## External Network Dependencies

- **Runtime font loading**: `index.html` loads `Noto Sans` font stylesheets from `https://fonts.googleapis.com` (falls back to system `Segoe UI` offline).
- **SDK provisioning**: `https://dl.google.com/android/repository/` and `https://github.com/Genymobile/scrcpy/releases/download/v3.1/scrcpy-server-v3.1`.
- **AEHD driver installer**: Pinned `https://github.com/google/android-emulator-hypervisor-driver/releases/download/v2.2/aehd-windows_v2_2_0.zip` (verified by SHA-256).
