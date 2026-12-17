# 05 — Data Model & Local Storage

Droidy uses local JSON and INI files under `%LOCALAPPDATA%\Droidy` (resolved via `dirs::data_local_dir().join("Droidy")` in `src-tauri/src/config.rs`). There is no SQL database.

## Local Directory Layout (`%LOCALAPPDATA%\Droidy`)

```text
%LOCALAPPDATA%\Droidy\
├── settings.json           # Persisted AppSettings (pretty-printed JSON)
├── sdk\                    # Isolated Android SDK root (platform-tools, emulator, system-images)
│   └── .droidy_tmp\        # Transient download staging directory (removed after provisioning)
├── avd\
│   ├── Droidy_API30.ini    # Root AVD descriptor for Android 11
│   ├── Droidy_API30.avd\   # config.ini, userdata-qemu.img, snapshots/default_boot/
│   ├── Droidy_API33.ini    # Root AVD descriptor for Android 13
│   └── Droidy_API33.avd\   # config.ini, userdata-qemu.img, snapshots/default_boot/
├── bin\
│   └── scrcpy-server-v3.1  # Downloaded scrcpy v3.1 server JAR (pushed to /data/local/tmp/scrcpy-server.jar)
├── aehd\                   # Temporary AEHD release zip & extracted installer (Windows)
├── shared\                 # Host folder opened by "Shared Folder" sidebar action
└── screenshots\            # Captured PNGs named Droidy_YYYYMMDD_HHMMSS.png
```

## `AppSettings` Schema (`settings.json`)

Authoritative Rust definition: `src-tauri/src/config.rs` (`AppSettings` & `ResolutionPreset`, `#[serde(rename_all = "camelCase")]`). TypeScript mirror: `src/types/emulator.ts`.

| Field | Type | Default | UI Editable? | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `sdkRoot` | `string` | `%LOCALAPPDATA%\Droidy\sdk` | No | Always isolated inside Droidy AppData |
| `useExistingSdk` | `boolean` | `false` | No | Legacy field retained in struct; UI toggle removed |
| `apiLevel` | `number` | `33` | Yes (`LaunchDashboard`) | `33` (Android 13) or `30` (Android 11) |
| `ramMb` | `number` | `2048` | Yes (`LaunchDashboard`) | Dynamic options: `2048`, `4096`, `6144` (≥12GB host), `8192` (≥16GB), `12288` (≥30GB) |
| `cpuCores` | `number` | `2` | Yes (`LaunchDashboard`) | Dynamic options: `2`, `4`, `6` (≥12T), `8` (≥16T), `12` (≥24T) |
| `resolution` | `{ width, height, dpi }` | `720×1280 @ 240dpi` | Yes (`LaunchDashboard`) | Presets: `720p` (`240dpi`), `900p` (`320dpi`), `1080p` (`420dpi`), `1440p` (`560dpi`) |
| `landscape` | `boolean` | `false` | Yes (Sidebar Rotate) | Toggled by `toggle_orientation` and synced on stream orientation flips |
| `enableAudio` | `boolean` | `true` | Yes (`SettingsModal`) | Adds `-no-audio` and `hw.audioOutput=no` when `false` |
| `autoDebloat` | `boolean` | `true` | Yes (`SettingsModal`) | Runs `apply_lightweight_debloat` after boot |
| `useQuickBoot` | `boolean` | `true` | Yes (`SettingsModal`) | Controls `fastboot.forceFastBoot` and `-no-snapshot-load/-save` |
| `renderMode` | `"integrated" \| "native"` | `"integrated"` | Yes (`SettingsModal`) | `"integrated"` uses `-no-window` + `scrcpy` + WebCodecs |
| `maxFps` | `number` | `60` | No (`settings.json` only) | Passed to `scrcpy-server` `max_fps=` |
| `videoBitRate` | `number` | `4000000` | No (`settings.json` only) | Passed to `scrcpy-server` `video_bit_rate=` |
| `onboardingCompleted` | `boolean` | `false` | No | Set `true` after `start_provisioning`; not currently used for routing |
| `disabledPackages` | `string[]` | 9 Google apps | No (`settings.json` only) | YouTube, Maps, Photos, Calendar, Docs, Videos, YT Music, Gmail, Google Search |
| `language` | `string` | `"ko"` (`#[serde(default)]`) | Yes (`SettingsModal`) | Normalized against 15 `SUPPORTED_LOCALES` in `src/i18n/index.ts` |

### Serialization & Fallback Semantics
- `load_settings()` (`config.rs:144`) parses `settings.json`; if missing or invalid JSON/schema, it silently falls back to `AppSettings::default()` without migrating or overwriting the file until `save_settings()` is called.
- `save_settings()` creates parent directories and writes pretty-printed JSON atomically via `settings.json.tmp` followed by `fs::rename` (cleaning up the temp file on failure), while `update_settings` holds the `state.settings` mutex across the write.

## Generated AVD Configuration (`avd_manager.rs`)

Before every launch, `ensure_avd()` rewrites `Droidy_API{api}.ini` and `Droidy_API{api}.avd/config.ini` (and wipes stale runtime images/snapshots if `abi.type` changes across architectures, e.g., Rosetta `x86_64` → native Apple Silicon `arm64-v8a`) with:
- `PlayStore.enabled=true`, `tag.id=google_apis_playstore`, `abi.type={arm64-v8a|x86_64}`, `hw.cpu.arch={arm64|x86_64}`, `hw.device.name=pixel_6`
- `disk.dataPartition.size=8192M`, `vm.heapSize=512`
- `hw.gpu.enabled=yes`, `hw.gpu.mode={swiftshader_indirect on macOS integrated | host otherwise}`, `showDeviceFrame=no`, `skin.path=_no_skin`
- `hw.audioInput=no`, `hw.camera.back=none`, `hw.camera.front=none`, `hw.sdCard=no`
- `hw.ramSize`, `hw.cpu.ncore`, `hw.lcd.width/height/density`, `hw.initialOrientation`, `hw.audioOutput`, and `fastboot.*` synced from `AppSettings`.

## Schema-Change Checklist

- When adding a field to `AppSettings` in `src-tauri/src/config.rs`, always annotate it with `#[serde(default = "...")]` so existing `settings.json` files do not fail deserialization and fall back to defaults.
- Mirror the field in `src/types/emulator.ts` and update this document.
