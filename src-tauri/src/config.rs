use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT_AVD_PREFIX: &str = "Droidy";
pub const SCRCPY_VERSION: &str = "3.1";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ResolutionPreset {
    pub width: u32,
    pub height: u32,
    pub dpi: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub sdk_root: String,
    pub use_existing_sdk: bool,
    pub api_level: u32, // 30 (Android 11) or 33 (Android 13)
    pub ram_mb: u32,
    pub cpu_cores: u32,
    pub resolution: ResolutionPreset,
    pub landscape: bool,
    pub enable_audio: bool,
    pub auto_debloat: bool,
    pub use_quick_boot: bool,
    pub render_mode: String, // "integrated" | "native"
    pub max_fps: u32,
    pub video_bit_rate: u32,
    pub onboarding_completed: bool,
    pub disabled_packages: Vec<String>,
    #[serde(default = "default_language")]
    pub language: String,
}

fn default_language() -> String {
    "ko".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            sdk_root: default_isolated_sdk_dir().to_string_lossy().to_string(),
            use_existing_sdk: false,
            api_level: 33,
            ram_mb: 2048,
            cpu_cores: 2,
            resolution: ResolutionPreset {
                width: 720,
                height: 1280,
                dpi: 240,
            },
            landscape: false,
            enable_audio: true,
            auto_debloat: true,
            use_quick_boot: true,
            render_mode: "integrated".to_string(),
            max_fps: 60,
            video_bit_rate: 4_000_000,
            onboarding_completed: false,
            disabled_packages: default_debloat_packages(),
            language: default_language(),
        }
    }
}

pub fn default_debloat_packages() -> Vec<String> {
    vec![
        "com.google.android.youtube".to_string(),
        "com.google.android.apps.maps".to_string(),
        "com.google.android.apps.photos".to_string(),
        "com.google.android.calendar".to_string(),
        "com.google.android.apps.docs".to_string(),
        "com.google.android.videos".to_string(),
        "com.google.android.apps.youtube.music".to_string(),
        "com.google.android.gm".to_string(),
        "com.google.android.googlequicksearchbox".to_string(),
    ]
}

pub fn app_data_dir() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("Droidy")
}

pub fn default_isolated_sdk_dir() -> PathBuf {
    app_data_dir().join("sdk")
}

pub fn avd_home_dir() -> PathBuf {
    app_data_dir().join("avd")
}

pub fn shared_dir() -> PathBuf {
    app_data_dir().join("shared")
}

pub fn screenshots_dir() -> PathBuf {
    app_data_dir().join("screenshots")
}

pub fn scrcpy_server_path() -> PathBuf {
    app_data_dir()
        .join("bin")
        .join(format!("scrcpy-server-v{}", SCRCPY_VERSION))
}

pub fn settings_file_path() -> PathBuf {
    app_data_dir().join("settings.json")
}

pub fn avd_name_for_api(api_level: u32) -> String {
    format!("{}_API{}", DEFAULT_AVD_PREFIX, api_level)
}

pub fn is_host_arm64() -> bool {
    #[cfg(target_arch = "aarch64")]
    {
        true
    }
    #[cfg(all(target_os = "macos", not(target_arch = "aarch64")))]
    {
        use std::process::Command;
        use std::sync::OnceLock;
        static ARM64: OnceLock<bool> = OnceLock::new();
        *ARM64.get_or_init(|| {
            let opt_arm64 = Command::new("sysctl")
                .args(["-n", "hw.optional.arm64"])
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "1")
                .unwrap_or(false);
            if opt_arm64 {
                return true;
            }
            Command::new("sysctl")
                .args(["-n", "sysctl.proc_translated"])
                .output()
                .ok()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "1")
                .unwrap_or(false)
        })
    }
    #[cfg(not(any(target_arch = "aarch64", target_os = "macos")))]
    {
        false
    }
}

pub fn host_abi() -> &'static str {
    if is_host_arm64() {
        "arm64-v8a"
    } else {
        "x86_64"
    }
}

pub fn host_hw_cpu_arch() -> &'static str {
    if is_host_arm64() {
        "arm64"
    } else {
        "x86_64"
    }
}

pub fn host_sdk_arch() -> &'static str {
    if is_host_arm64() {
        "aarch64"
    } else {
        "x64"
    }
}

pub fn emulator_arch_valid(sdk_root: &Path) -> bool {
    #[cfg(target_os = "macos")]
    {
        let expected_qemu_dir = if is_host_arm64() {
            "darwin-aarch64"
        } else {
            "darwin-x86_64"
        };
        sdk_root
            .join("emulator")
            .join("qemu")
            .join(expected_qemu_dir)
            .exists()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = sdk_root;
        true
    }
}

pub fn system_image_rel_path(api_level: u32) -> String {
    format!(
        "system-images/android-{}/google_apis_playstore/{}",
        api_level,
        host_abi()
    )
}

pub fn emulator_binary(sdk_root: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        sdk_root.join("emulator").join("emulator.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        sdk_root.join("emulator").join("emulator")
    }
}

pub fn adb_binary(sdk_root: &Path) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        sdk_root.join("platform-tools").join("adb.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        sdk_root.join("platform-tools").join("adb")
    }
}

pub fn load_settings() -> AppSettings {
    let path = settings_file_path();
    if let Ok(text) = fs::read_to_string(&path) {
        if let Ok(parsed) = serde_json::from_str::<AppSettings>(&text) {
            return parsed;
        }
    }
    AppSettings::default()
}

fn save_settings_to_path(path: &Path, settings: &AppSettings) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {}", e))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, json).map_err(|e| format!("Failed to write temp settings: {}", e))?;
    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed to finalize settings: {}", e));
    }
    Ok(())
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    save_settings_to_path(&settings_file_path(), settings)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_arch_helpers_are_consistent() {
        if is_host_arm64() {
            assert_eq!(host_abi(), "arm64-v8a");
            assert_eq!(host_hw_cpu_arch(), "arm64");
            assert_eq!(host_sdk_arch(), "aarch64");
        } else {
            assert_eq!(host_abi(), "x86_64");
            assert_eq!(host_hw_cpu_arch(), "x86_64");
            assert_eq!(host_sdk_arch(), "x64");
        }
    }

    #[test]
    fn validates_macos_emulator_arch_directory() {
        let tmp = std::env::temp_dir().join(format!("droidy_cfg_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        #[cfg(target_os = "macos")]
        {
            let wrong_dir = if is_host_arm64() {
                "darwin-x86_64"
            } else {
                "darwin-aarch64"
            };
            let right_dir = if is_host_arm64() {
                "darwin-aarch64"
            } else {
                "darwin-x86_64"
            };
            fs::create_dir_all(tmp.join("emulator").join("qemu").join(wrong_dir)).unwrap();
            assert!(!emulator_arch_valid(&tmp));

            fs::create_dir_all(tmp.join("emulator").join("qemu").join(right_dir)).unwrap();
            assert!(emulator_arch_valid(&tmp));
        }

        #[cfg(not(target_os = "macos"))]
        {
            assert!(emulator_arch_valid(&tmp));
        }

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn save_settings_to_path_overwrites_atomically() {
        let tmp = std::env::temp_dir().join(format!("droidy_settings_atomic_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let path = tmp.join("settings.json");

        let mut s1 = AppSettings::default();
        s1.ram_mb = 4096;
        save_settings_to_path(&path, &s1).unwrap();
        assert!(!path.with_extension("json.tmp").exists());

        let mut s2 = AppSettings::default();
        s2.ram_mb = 6144;
        save_settings_to_path(&path, &s2).unwrap();
        assert!(!path.with_extension("json.tmp").exists());

        let parsed: AppSettings = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(parsed.ram_mb, 6144);

        let _ = fs::remove_dir_all(&tmp);
    }
}
