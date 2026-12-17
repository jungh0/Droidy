use crate::avd_manager::{avd_dir_path, avd_ini_path};
use crate::config::{app_data_dir, scrcpy_server_path, screenshots_dir, shared_dir};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageItem {
    pub id: String,
    pub installed: bool,
    pub size_bytes: u64,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageSummary {
    pub root_path: String,
    pub total_bytes: u64,
    pub items: Vec<StorageItem>,
}

fn calc_path_size(path: &Path) -> u64 {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    if meta.is_dir() {
        let mut total = 0u64;
        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries.flatten() {
                total = total.saturating_add(calc_path_size(&entry.path()));
            }
        }
        return total;
    }
    0
}

fn resolve_item_targets(sdk_root: &Path, item_id: &str) -> Result<Vec<PathBuf>, String> {
    let app_dir = app_data_dir();
    match item_id {
        "android_33_image" => Ok(vec![sdk_root.join("system-images").join("android-33")]),
        "android_30_image" => Ok(vec![sdk_root.join("system-images").join("android-30")]),
        "android_33_avd" => Ok(vec![avd_dir_path(33), avd_ini_path(33)]),
        "android_30_avd" => Ok(vec![avd_dir_path(30), avd_ini_path(30)]),
        "emulator" => Ok(vec![sdk_root.join("emulator")]),
        "platform_tools" => Ok(vec![sdk_root.join("platform-tools")]),
        "scrcpy_server" => Ok(vec![scrcpy_server_path()]),
        "aehd_cache" => Ok(vec![app_dir.join("aehd")]),
        "screenshots" => Ok(vec![screenshots_dir()]),
        "shared" => Ok(vec![shared_dir()]),
        _ => Err(format!("알 수 없는 저장소 항목입니다: {}", item_id)),
    }
}

const ORDERED_ITEM_IDS: &[&str] = &[
    "android_33_image",
    "android_33_avd",
    "android_30_image",
    "android_30_avd",
    "emulator",
    "platform_tools",
    "scrcpy_server",
    "aehd_cache",
    "screenshots",
    "shared",
];

pub fn inspect_storage(sdk_root: &Path) -> StorageSummary {
    let root = app_data_dir();
    let mut items = Vec::with_capacity(ORDERED_ITEM_IDS.len());
    let mut total_bytes = 0u64;

    for &id in ORDERED_ITEM_IDS {
        let targets = resolve_item_targets(sdk_root, id).unwrap_or_default();
        let installed = targets.iter().any(|p| p.exists());
        let size_bytes: u64 = targets
            .iter()
            .map(|p| calc_path_size(p))
            .fold(0u64, |acc, s| acc.saturating_add(s));
        total_bytes = total_bytes.saturating_add(size_bytes);
        let display_path = targets
            .first()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();

        items.push(StorageItem {
            id: id.to_string(),
            installed,
            size_bytes,
            path: display_path,
        });
    }

    StorageSummary {
        root_path: root.to_string_lossy().to_string(),
        total_bytes,
        items,
    }
}

pub fn delete_item(sdk_root: &Path, item_id: &str) -> Result<(), String> {
    let targets = resolve_item_targets(sdk_root, item_id)?;
    for path in targets {
        if !path.exists() {
            continue;
        }
        if path.is_dir() {
            fs::remove_dir_all(&path)
                .map_err(|e| format!("폴더 삭제 실패 ({}): {}", path.display(), e))?;
        } else {
            fs::remove_file(&path)
                .map_err(|e| format!("파일 삭제 실패 ({}): {}", path.display(), e))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unknown_or_traversal_item_ids() {
        let root = PathBuf::from(".");
        assert!(resolve_item_targets(&root, "../settings.json").is_err());
        assert!(resolve_item_targets(&root, "unknown_item").is_err());
        assert!(resolve_item_targets(&root, "android_33_image").is_ok());
    }

    #[test]
    fn calculates_recursive_directory_size() {
        let tmp = std::env::temp_dir().join(format!("droidy_storage_test_{}", std::process::id()));
        let nested = tmp.join("sub");
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&nested).unwrap();
        fs::write(tmp.join("a.bin"), vec![0u8; 128]).unwrap();
        fs::write(nested.join("b.bin"), vec![0u8; 256]).unwrap();

        assert_eq!(calc_path_size(&tmp), 384);
        let _ = fs::remove_dir_all(&tmp);
    }
}
