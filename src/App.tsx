import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { CheckCircle2, AlertCircle } from "lucide-react";
import {
  AppSettings,
  BootStatusEvent,
  DownloadProgressEvent,
  EmulatorLifecycle,
  EmulatorStats,
  PreflightReport,
  StreamInfo,
} from "./types/emulator";
import { useScrcpyStream } from "./hooks/useScrcpyStream";
import { StatusBar } from "./components/StatusBar";
import { Sidebar } from "./components/Sidebar";
import { EmulatorCanvas } from "./components/EmulatorCanvas";
import { SettingsModal } from "./components/SettingsModal";
import { LiquidBackdrop } from "./components/LiquidBackdrop";
import { GlassCard, GlassStyles } from "./components/liquid-glass";
import { getTranslations, normalizeLocale } from "./i18n";

const DEFAULT_STATS: EmulatorStats = {
  running: false,
  cpuPercent: 0,
  ramMb: 0,
  uptimeSecs: 0,
  serial: "emulator-5554",
};

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [preflight, setPreflight] = useState<PreflightReport | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [provisioning, setProvisioning] = useState(false);
  const [installingAccel, setInstallingAccel] = useState(false);
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null);
  const [provisionError, setProvisionError] = useState<string | null>(null);

  const [lifecycle, setLifecycle] = useState<EmulatorLifecycle>("idle");
  const [bootMessage, setBootMessage] = useState("준비 중...");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null);
  const [stats, setStats] = useState<EmulatorStats>(DEFAULT_STATS);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { connected, fps, videoWidth, videoHeight, error: streamError, sendControl } =
    useScrcpyStream(streamInfo?.wsUrl ?? null, canvasRef);

  const CHROME_TOP_HEIGHT = 36;
  const CHROME_SIDE_WIDTH = 42;

  const resizeWindowForOrientation = useCallback(async (landscape: boolean, forceUnmaximize = false) => {
    try {
      const win = getCurrentWindow();
      if (await win.isMaximized()) {
        if (!forceUnmaximize) return;
        await win.unmaximize();
      }
      const width = landscape ? 960 : 500;
      const height = landscape ? 552 : 850;
      await win.setSize(new LogicalSize(width, height));
    } catch {
      // ignore
    }
  }, []);

  const handleSnapWindowToFit = useCallback(async () => {
    try {
      const canvasW = Math.max(200, window.innerWidth - CHROME_SIDE_WIDTH);
      const canvasH = Math.max(200, window.innerHeight - CHROME_TOP_HEIGHT);
      const baseShort = settings
        ? Math.min(settings.resolution.width, settings.resolution.height)
        : 720;
      const shortSide = Math.min(canvasW, canvasH);
      const upScale = shortSide > 0 ? Math.max(1, baseShort / shortSide) : 1;
      let w = canvasW * upScale;
      let h = canvasH * upScale;
      const maxEdge = Math.max(w, h);
      if (maxEdge > 1920) {
        const down = 1920 / maxEdge;
        w *= down;
        h *= down;
      }
      let targetW = Math.max(368, Math.round(w / 16) * 16);
      const targetH = Math.max(368, Math.round(h / 16) * 16);
      if (targetW === targetH) {
        targetW = targetW + 16 <= 1920 ? targetW + 16 : targetW - 16;
      }
      await invoke<[number, number]>("set_display_size", {
        width: targetW,
        height: targetH,
      });
    } catch (err) {
      setToast({ text: String(err), tone: "error" });
    }
  }, [settings]);

  const locale = normalizeLocale(settings?.language);
  const t = getTranslations(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const showToast = useCallback((text: string, tone: "info" | "error" = "info") => {
    const isErr = tone === "error" || text.includes("실패") || text.includes("오류");
    const next = { text, tone: isErr ? ("error" as const) : ("info" as const) };
    setToast(next);
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const refreshPreflight = useCallback(async () => {
    const report = await invoke<PreflightReport>("check_preflight");
    setPreflight(report);
    return report;
  }, []);

  const loadInitialState = useCallback(async () => {
    setInitError(null);
    try {
      const s = await invoke<AppSettings>("get_settings");
      setSettings(s);
      await refreshPreflight();
    } catch (err) {
      setInitError(String(err));
    }
  }, [refreshPreflight]);

  // Initial load — always land on the unified LaunchDashboard inside the main shell
  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  // Listen to backend progress & boot events
  useEffect(() => {
    const unlistenProv = listen<DownloadProgressEvent>(
      "provisioning-progress",
      (e) => setProgress(e.payload)
    );
    const unlistenBoot = listen<BootStatusEvent>("emulator-boot-status", (e) => {
      setBootMessage(e.payload.message);
    });

    return () => {
      unlistenProv.then((fn) => fn());
      unlistenBoot.then((fn) => fn());
    };
  }, []);

  // Tauri native drag-and-drop for APK installation & file push
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (event.payload.type === "over") {
          setIsDraggingFile(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingFile(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingFile(false);
          if (lifecycle !== "running") {
            showToast(t.toastNeedRunning);
            return;
          }
          for (const filePath of event.payload.paths) {
            try {
              if (filePath.toLowerCase().endsWith(".apk")) {
                showToast(t.toastApkInstalling);
                await invoke<string>("install_apk_file", { path: filePath });
                showToast(t.toastApkDone);
              } else {
                const remote = await invoke<string>("push_shared_file", {
                  path: filePath,
                });
                showToast(remote);
              }
            } catch (err) {
              showToast(String(err), "error");
            }
          }
        }
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      });
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [lifecycle, showToast, t]);

  // Poll CPU/RAM stats while running
  useEffect(() => {
    if (lifecycle !== "running") {
      setStats(DEFAULT_STATS);
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const st = await invoke<EmulatorStats>("get_emulator_stats");
        setStats(st);
      } catch {
        // ignore
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [lifecycle]);

  const handleInstallAehd = async () => {
    setInstallingAccel(true);
    setErrorMessage(null);
    setProvisionError(null);
    try {
      const [msg, report] = await invoke<[string, PreflightReport]>("install_aehd_driver_cmd");
      setPreflight(report);
      showToast(msg);
    } catch (err) {
      const msg = String(err);
      setErrorMessage(msg);
      setProvisionError(msg);
    } finally {
      setInstallingAccel(false);
    }
  };

  const handleEnableWhpx = async () => {
    setInstallingAccel(true);
    setErrorMessage(null);
    setProvisionError(null);
    try {
      const [msg, report] = await invoke<[string, PreflightReport]>("enable_whpx_feature_cmd");
      setPreflight(report);
      showToast(msg);
    } catch (err) {
      const msg = String(err);
      setErrorMessage(msg);
      setProvisionError(msg);
    } finally {
      setInstallingAccel(false);
    }
  };

  const handleStartProvisioning = async (sdkRoot: string, apiLevel: number) => {
    setProvisioning(true);
    setProvisionError(null);
    try {
      const report = await invoke<PreflightReport>("start_provisioning", {
        sdkRoot,
        apiLevel,
      });
      setPreflight(report);
      const updated = await invoke<AppSettings>("get_settings");
      setSettings(updated);
      showToast(t.toastInstallDone);
    } catch (err) {
      setProvisionError(String(err));
    } finally {
      setProvisioning(false);
    }
  };

  const handleStartEmulator = async (coldBoot = false) => {
    setLifecycle("booting");
    setErrorMessage(null);
    setBootMessage(coldBoot ? "콜드 부팅 시작 중..." : "에뮬레이터 시작 중...");
    try {
      const info = await invoke<StreamInfo | null>("start_emulator", { coldBoot });
      setStreamInfo(info);
      setLifecycle("running");
    } catch (err) {
      setErrorMessage(String(err));
      setLifecycle("error");
    }
  };

  const handleStopEmulator = async () => {
    setLifecycle("stopping");
    setBootMessage("Quick Boot 스냅샷 저장 중...");
    setStreamInfo(null);
    try {
      await invoke("stop_emulator_cmd");
    } finally {
      setLifecycle("idle");
      resizeWindowForOrientation(false);
    }
  };

  const handlePowerToggle = () => {
    if (lifecycle === "running") {
      handleStopEmulator();
    } else if (lifecycle === "idle" || lifecycle === "error") {
      handleStartEmulator(false);
    }
  };

  const handleKey = async (keycode: number) => {
    try {
      await invoke("send_android_key", { keycode });
    } catch (err) {
      showToast(`키 전송 실패: ${String(err)}`);
    }
  };

  const handleScreenshot = async () => {
    try {
      const saved = await invoke<string>("take_screenshot");
      showToast(t.toastScreenshotSaved(saved.split(/[\\/]/).pop() ?? saved));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleInstallApkDialog = async () => {
    const selected = await openFileDialog({
      multiple: false,
      filters: [{ name: "Android Package", extensions: ["apk"] }],
    });
    if (typeof selected === "string") {
      try {
        showToast(t.toastApkInstalling);
        await invoke<string>("install_apk_file", { path: selected });
        showToast(t.toastApkDone);
      } catch (err) {
        showToast(String(err), "error");
      }
    }
  };

  const handleOpenSharedFolder = async () => {
    try {
      await invoke("open_shared_folder");
      showToast(t.toastSharedOpened);
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleDebloatNow = async () => {
    try {
      const count = await invoke<number>("run_debloat_now");
      showToast(t.toastDebloatDone(count));
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  const handleSaveSettings = async (next: AppSettings): Promise<boolean> => {
    try {
      const saved = await invoke<AppSettings>("update_settings", { settings: next });
      setSettings(saved);
      showToast(getTranslations(saved.language).toastSettingsSaved);
      return true;
    } catch (err) {
      showToast(String(err), "error");
      return false;
    }
  };

  const handleWipeSnapshot = async () => {
    try {
      await invoke("wipe_snapshot_cmd");
      showToast(t.toastSnapshotWiped);
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  if (!settings || !preflight) {
    return (
      <div className="h-full w-full bg-[#fafafa] flex flex-col items-center justify-center gap-3 p-6 text-center text-xs font-mono text-neutral-500">
        {initError ? (
          <>
            <p className="text-rose-600 max-w-xs break-words">{initError}</p>
            <button
              type="button"
              onClick={() => void loadInitialState()}
              className="px-3.5 py-1.5 rounded-full bg-neutral-900 text-white font-sans font-medium text-xs hover:bg-neutral-800 transition-colors"
            >
              {t.recheck}
            </button>
          </>
        ) : (
          t.initializing
        )}
      </div>
    );
  }

  const sdkStatus = preflight.currentSdkStatus;
  const hasSelectedSysImg =
    settings.apiLevel === 30 ? sdkStatus.hasAndroid30 : sdkStatus.hasAndroid33;
  const canStart =
    preflight.acceleratorReady &&
    sdkStatus.hasEmulator &&
    sdkStatus.hasPlatformTools &&
    sdkStatus.hasScrcpyServer &&
    hasSelectedSysImg &&
    !provisioning &&
    !installingAccel;

  const isDarkShell =
    lifecycle === "running" && settings.renderMode === "integrated";

  return (
    <div
      className={`h-full w-full flex flex-col relative overflow-hidden border transition-colors duration-200 ${
        isDarkShell
          ? "bg-[#0b0b0d] text-neutral-100 border-white/[0.08]"
          : "text-neutral-900 border-neutral-200/90"
      }`}
    >
      <GlassStyles />
      {!isDarkShell && <LiquidBackdrop />}

      <div className="relative z-10 h-full w-full flex flex-col">
        <StatusBar
          settings={settings}
          lifecycle={lifecycle}
          stats={stats}
          fps={fps}
          darkMode={isDarkShell}
        />

        <div className="flex-1 flex min-h-0">
          <EmulatorCanvas
            canvasRef={canvasRef}
            lifecycle={lifecycle}
            bootMessage={bootMessage}
            errorMessage={errorMessage || provisionError || streamError}
            settings={settings}
            preflight={preflight}
            provisioning={provisioning}
            installingAccel={installingAccel}
            progress={progress}
            videoWidth={videoWidth}
            videoHeight={videoHeight}
            streamConnected={connected}
            isDraggingFile={isDraggingFile}
            t={t}
            sendControl={sendControl}
            onUpdateSettings={handleSaveSettings}
            onStartProvisioning={handleStartProvisioning}
            onStart={() => handleStartEmulator(false)}
            onInstallAehd={handleInstallAehd}
            onEnableWhpx={handleEnableWhpx}
            onRefreshPreflight={refreshPreflight}
            onSnapWindowToFit={handleSnapWindowToFit}
            isKorean={locale === "ko"}
          />

          <Sidebar
            lifecycle={lifecycle}
            canStart={canStart}
            darkMode={isDarkShell}
            t={t}
            onPowerToggle={handlePowerToggle}
            onKey={handleKey}
            onScreenshot={handleScreenshot}
            onInstallApk={handleInstallApkDialog}
            onOpenSharedFolder={handleOpenSharedFolder}
            onDebloatNow={handleDebloatNow}
            onOpenSettings={() => setShowSettings(true)}
          />
        </div>
      </div>

      {showSettings && (
        <SettingsModal
          settings={settings}
          lifecycle={lifecycle}
          onClose={() => setShowSettings(false)}
          onSave={handleSaveSettings}
          onWipeSnapshot={handleWipeSnapshot}
          onStorageUpdated={setPreflight}
          onShowToast={showToast}
        />
      )}

      {toast && (
        <div
          onClick={() => setToast(null)}
          className="fixed top-12 left-1/2 -translate-x-1/2 z-50 max-w-[380px] cursor-pointer animate-[fadeSlideIn_0.22s_ease-out]"
        >
          {isDarkShell ? (
            <div className="px-3.5 py-2 rounded-full flex items-center gap-2 bg-[#1c1c21]/95 backdrop-blur-md border border-white/10 shadow-xl">
              {toast.tone === "error" ? (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="text-[12.5px] font-medium text-neutral-100 leading-snug">
                {toast.text}
              </span>
            </div>
          ) : (
            <GlassCard
              tint={0.92}
              blur={10}
              className="px-4 py-2.5 rounded-full flex items-center gap-2 border border-neutral-200/90 shadow-lg"
            >
              {toast.tone === "error" ? (
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              )}
              <span className="text-[13px] font-medium text-neutral-900 leading-snug">
                {toast.text}
              </span>
            </GlassCard>
          )}
        </div>
      )}
    </div>
  );
};

export default App;
