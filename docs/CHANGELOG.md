# Documentation Changelog

## 2026-12-17

- **Initial full-repository documentation baseline** (`3016b56` / `v0.1.0`): Created `docs/` suite (`01-overview.md` through `09-documentation-maintenance.md`, `docs/README.md`) and installed root `AGENTS.md` documentation-sync contract from a full pass over all first-party Rust, TypeScript/React, config, script, and CI files.
- **Code-vs-docs alignment**: Reconciled `README.md` Sidebar `Settings` description to match `SettingsModal.tsx` (clarifying that `maxFps`, `videoBitRate`, and `disabledPackages` are currently `settings.json`-only) and added root documentation navigation + maintenance rules.
- **Observed issues logged**: Documented security boundaries (`csp: null`, unverified AEHD/`scrcpy-server` downloads, unauthenticated loopback WS), `collect_emulator_stats` CPU% single-snapshot behavior, hardcoded Korean backend messages, unused code (`adb::wait_for_boot_completed`, `get_app_folders`, `encode_touch_packet`), and legacy `android-lite` package/script names in `docs/07-security-and-known-issues.md`.
