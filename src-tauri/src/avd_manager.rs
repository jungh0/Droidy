use crate::config::{
    avd_home_dir, avd_name_for_api, host_abi, host_hw_cpu_arch, system_image_rel_path, AppSettings,
};
use std::fs;
use std::path::{Path, PathBuf};

pub fn avd_dir_path(api_level: u32) -> PathBuf {
    avd_home_dir().join(format!("{}.avd", avd_name_for_api(api_level)))
}

pub fn avd_ini_path(api_level: u32) -> PathBuf {
    avd_home_dir().join(format!("{}.ini", avd_name_for_api(api_level)))
}

pub fn build_avd_config_ini(settings: &AppSettings) -> String {
    let sysdir = format!("{}/", system_image_rel_path(settings.api_level));
    // Keep base LCD dimensions consistent (portrait) so runtime rotation never invalidates Quick Boot snapshots
    let w = settings.resolution.width.min(settings.resolution.height);
    let h = settings.resolution.width.max(settings.resolution.height);
    let audio_out = if settings.enable_audio { "yes" } else { "no" };
    let fastboot = if settings.use_quick_boot { "yes" } else { "no" };
    let avd_name = avd_name_for_api(settings.api_level);
    let abi = host_abi();
    let cpu_arch = host_hw_cpu_arch();
    let gpu_mode = if cfg!(target_os = "macos") && settings.render_mode == "integrated" {
        "swiftshader_indirect"
    } else {
        "host"
    };

    format!(
        "AvdId={avd_name}
PlayStore.enabled=true
abi.type={abi}
avd.ini.displayname=Droidy API {api}
avd.ini.encoding=UTF-8
disk.dataPartition.size=8192M
fastboot.chosenSnapshotFile=
fastboot.forceChosenSnapshotBoot=no
fastboot.forceColdBoot={cold}
fastboot.forceFastBoot={fastboot}
hw.accelerometer=yes
hw.arc=false
hw.audioInput=no
hw.audioOutput={audio_out}
hw.battery=yes
hw.camera.back=none
hw.camera.front=none
hw.cpu.arch={cpu_arch}
hw.cpu.ncore={cores}
hw.dPad=no
hw.device.name=pixel_6
hw.gps=yes
hw.gpu.enabled=yes
hw.gpu.mode={gpu_mode}
hw.initialOrientation={orient}
hw.keyboard=yes
hw.lcd.density={dpi}
hw.lcd.height={h}
hw.lcd.width={w}
hw.mainKeys=no
hw.ramSize={ram}
hw.sdCard=no
hw.sensors.orientation=yes
hw.sensors.proximity=no
hw.trackBall=no
image.sysdir.1={sysdir}
runtime.network.latency=none
runtime.network.speed=full
showDeviceFrame=no
skin.dynamic=yes
skin.name={w}x{h}
skin.path=_no_skin
tag.display=Google Play
tag.id=google_apis_playstore
vm.heapSize=512
",
        avd_name = avd_name,
        api = settings.api_level,
        cold = if settings.use_quick_boot { "no" } else { "yes" },
        fastboot = fastboot,
        audio_out = audio_out,
        cores = settings.cpu_cores,
        orient = "portrait",
        dpi = settings.resolution.dpi,
        h = h,
        w = w,
        ram = settings.ram_mb,
        sysdir = sysdir
    )
}

/// Ensures the AVD directory, root .ini, and config.ini exist and reflect current settings.
pub fn ensure_avd(settings: &AppSettings) -> Result<String, String> {
    let sdk_root = Path::new(&settings.sdk_root);
    let sys_img_dir = sdk_root.join(system_image_rel_path(settings.api_level));
    if !sys_img_dir.join("system.img").exists() {
        return Err(format!(
            "Android API {} Play Store 시스템 이미지를 찾을 수 없습니다: {}",
            settings.api_level,
            sys_img_dir.display()
        ));
    }

    let avd_home = avd_home_dir();
    fs::create_dir_all(&avd_home).map_err(|e| format!("AVD 홈 생성 실패: {}", e))?;

    let avd_name = avd_name_for_api(settings.api_level);
    let avd_dir = avd_dir_path(settings.api_level);
    fs::create_dir_all(&avd_dir).map_err(|e| format!("AVD 디렉터리 생성 실패: {}", e))?;

    let root_ini_path = avd_ini_path(settings.api_level);
    let root_ini = format!(
        "avd.ini.encoding=UTF-8\npath={}\npath.rel=avd/{}.avd\ntarget=android-{}\n",
        avd_dir.to_string_lossy(),
        avd_name,
        settings.api_level
    );
    if fs::read_to_string(&root_ini_path).ok().as_deref() != Some(root_ini.as_str()) {
        fs::write(&root_ini_path, root_ini)
            .map_err(|e| format!("AVD .ini 저장 실패: {}", e))?;
    }

    let config_ini_path = avd_dir.join("config.ini");
    let config_ini = build_avd_config_ini(settings);
    let existing_config = fs::read_to_string(&config_ini_path).ok();
    // If an existing AVD was created for a different ABI (e.g., x86_64 under Rosetta on Apple Silicon),
    // wipe architecture-specific runtime images/snapshots so QEMU starts cleanly on the native ABI.
    if let Some(ref prev) = existing_config {
        let prev_abi = prev
            .lines()
            .find_map(|l| l.strip_prefix("abi.type="))
            .map(str::trim);
        if let Some(abi) = prev_abi {
            if abi != host_abi() {
                for stale in [
                    "hardware-qemu.ini",
                    "userdata-qemu.img",
                    "userdata-qemu.img.qcow2",
                    "cache.img",
                    "cache.img.qcow2",
                    "encryptionkey.img",
                    "encryptionkey.img.qcow2",
                    "initrd",
                ] {
                    let _ = fs::remove_file(avd_dir.join(stale));
                }
                let _ = fs::remove_dir_all(avd_dir.join("snapshots"));
            }
        }
    }
    if existing_config.as_deref() != Some(config_ini.as_str()) {
        fs::write(&config_ini_path, config_ini)
            .map_err(|e| format!("AVD config.ini 저장 실패: {}", e))?;
    }

    // Clear stale AVD lock files left behind by interrupted prior runs
    if let Ok(entries) = fs::read_dir(&avd_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("lock") {
                if p.is_dir() {
                    let _ = fs::remove_dir_all(&p);
                } else {
                    let _ = fs::remove_file(&p);
                }
            }
        }
    }

    Ok(avd_name)
}

pub fn wipe_quick_boot_snapshot(api_level: u32) -> Result<(), String> {
    let snap_dir = avd_dir_path(api_level).join("snapshots").join("default_boot");
    if snap_dir.exists() {
        fs::remove_dir_all(&snap_dir).map_err(|e| format!("스냅샷 삭제 실패: {}", e))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_playstore_config_ini() {
        let mut s = AppSettings::default();
        s.api_level = 33;
        s.ram_mb = 3072;
        s.cpu_cores = 4;
        let ini = build_avd_config_ini(&s);
        assert!(ini.contains("PlayStore.enabled=true"));
        assert!(ini.contains("tag.id=google_apis_playstore"));
        assert!(ini.contains("hw.ramSize=3072"));
        assert!(ini.contains("hw.cpu.ncore=4"));
        assert!(ini.contains("hw.gpu.mode="));
        assert!(ini.contains("skin.path=_no_skin"));
        assert!(ini.contains(&format!(
            "image.sysdir.1=system-images/android-33/google_apis_playstore/{}/",
            host_abi()
        )));
    }
}
