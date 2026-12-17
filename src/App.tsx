import React, { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  currentMonitor,
  getCurrentWindow,
  LogicalPosition,
  LogicalSize,
} from "@tauri-apps/api/window";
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
import { localizeBackendMessage, localizeBootStage } from "./i18n/backendMessages";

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
  const [bootEvent, setBootEvent] = useState<BootStatusEvent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null);
  const [stats, setStats] = useState<EmulatorStats>(DEFAULT_STATS);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const autoBootAttemptedRef = useRef(false);
  const suppressSnapRef = useRef(false);
  const suppressTimerRef = useRef<number | undefined>(undefined);
  const lastStreamLandscapeRef = useRef<boolean | null>(null);
  const { connected, fps, videoWidth, videoHeight, error: streamError, sendControl } =
    useScrcpyStream(streamInfo?.wsUrl ?? null, canvasRef);

  const CHROME_TOP_HEIGHT = 36;
  const CHROME_SIDE_WIDTH = 42;
  const MIN_WINDOW_WIDTH = 400;
  const MIN_WINDOW_HEIGHT = 340;

  const suppressSnapFor = useCallback((ms: number) => {
    suppressSnapRef.current = true;
    if (suppressTimerRef.current) {
      window.clearTimeout(suppressTimerRef.current);
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressSnapRef.current = false;
      suppressTimerRef.current = undefined;
    }, ms);
  }, []);

  const resizeWindowForOrientation = useCallback(
    async (landscape: boolean, forceUnmaximize = false) => {
      try {
        const win = getCurrentWindow();
        if (await win.isMaximized()) {
          if (!forceUnmaximize) return;
          try {
            await win.unmaximize();
          } catch {
            await win.toggleMaximize();
          }
          await new Promise((r) => window.setTimeout(r, 80));
        }

        const aspectWOverH = landscape ? 16 / 9 : 9 / 16;
        let canvasW = landscape ? 918 : 458;
        let canvasH = Math.round(canvasW / aspectWOverH);

        const monitor = await currentMonitor().catch(() => null);
        let workX = 0;
        let workY = 0;
        let maxW = 1400;
        let maxH = 900;
        if (monitor) {
          const scale = monitor.scaleFactor || 1;
          const area = monitor.workArea ?? { position: monitor.position, size: monitor.size };
          workX = Math.round(area.position.x / scale);
          workY = Math.round(area.position.y / scale);
          maxW = Math.max(MIN_WINDOW_WIDTH, Math.floor(area.size.width / scale) - 24);
          maxH = Math.max(MIN_WINDOW_HEIGHT, Math.floor(area.size.height / scale) - 24);
        }

        const maxCanvasW = Math.max(200, maxW - CHROME_SIDE_WIDTH);
        const maxCanvasH = Math.max(200, maxH - CHROME_TOP_HEIGHT);
        if (canvasW > maxCanvasW) {
          canvasW = maxCanvasW;
          canvasH = Math.round(canvasW / aspectWOverH);
        }
        if (canvasH > maxCanvasH) {
          canvasH = maxCanvasH;
          canvasW = Math.round(canvasH * aspectWOverH);
        }

        const width = Math.max(MIN_WINDOW_WIDTH, canvasW + CHROME_SIDE_WIDTH);
        const height = Math.max(MIN_WINDOW_HEIGHT, canvasH + CHROME_TOP_HEIGHT);

        suppressSnapFor(900);
        await win.setSize(new LogicalSize(width, height));

        // Keep the resized window inside the current monitor's usable work area (especially on macOS)
        if (monitor) {
          try {
            const scale = monitor.scaleFactor || 1;
            const pos = await win.outerPosition();
            const curX = Math.round(pos.x / scale);
            const curY = Math.round(pos.y / scale);
            const maxX = workX + maxW + 24 - width;
            const maxY = workY + maxH + 24 - height;
            const nextX = Math.max(workX, Math.min(curX, maxX));
            const nextY = Math.max(workY, Math.min(curY, maxY));
            if (Math.abs(nextX - curX) > 2 || Math.abs(nextY - curY) > 2) {
              await win.setPosition(new LogicalPosition(nextX, nextY));
            }
          } catch {
            // ignore position clamp failures
          }
        }
      } catch {
        suppressSnapRef.current = false;
      }
    },
    [suppressSnapFor]
  );

  // Sync window orientation automatically when Android stream rotates (app-driven or manual)
  useEffect(() => {
    if (
      lifecycle !== "running" ||
      !connected ||
      settings?.renderMode !== "integrated" ||
      videoWidth <= 0 ||
      videoHeight <= 0
    ) {
      if (lifecycle !== "running") {
        lastStreamLandscapeRef.current = null;
      }
      return;
    }

    const streamLandscape = videoWidth > videoHeight;
    if (lastStreamLandscapeRef.current === null) {
      lastStreamLandscapeRef.current = streamLandscape;
      // Ensure window matches initial stream orientation if Android booted in landscape
      if (streamLandscape && window.innerWidth < window.innerHeight) {
        void resizeWindowForOrientation(true, false);
      }
      return;
    }
    if (lastStreamLandscapeRef.current !== streamLandscape) {
      lastStreamLandscapeRef.current = streamLandscape;
      setSettings((prev) =>
        prev && prev.landscape !== streamLandscape
          ? { ...prev, landscape: streamLandscape }
          : prev
      );
      void resizeWindowForOrientation(streamLandscape, false);
    }
  }, [
    lifecycle,
    connected,
    settings?.renderMode,
    videoWidth,
    videoHeight,
    resizeWindowForOrientation,
  ]);

  // Keep manually resized window cleanly locked to the live stream aspect ratio
  useEffect(() => {
    if (
      lifecycle !== "running" ||
      !connected ||
      settings?.renderMode !== "integrated" ||
      videoWidth <= 0 ||
      videoHeight <= 0
    ) {
      return;
    }

    const win = getCurrentWindow();
    const aspectHOverW = videoHeight / videoWidth;
    let disposed = false;
    let timer: number | undefined;

    const snapAspect = () => {
      if (disposed || suppressSnapRef.current) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        if (disposed || suppressSnapRef.current) return;
        try {
          if (await win.isMaximized()) return;
          const logicalW = window.innerWidth;
          const logicalH = window.innerHeight;
          const monitor = await currentMonitor().catch(() => null);
          const scale = monitor?.scaleFactor || 1;
          const area = monitor?.workArea ?? (monitor ? { size: monitor.size } : null);
          const maxH = area
            ? Math.max(MIN_WINDOW_HEIGHT, Math.floor(area.size.height / scale) - 24)
            : 1200;

          let targetW = Math.max(MIN_WINDOW_WIDTH, logicalW);
          let targetH = Math.round(
            Math.max(200, targetW - CHROME_SIDE_WIDTH) * aspectHOverW + CHROME_TOP_HEIGHT
          );

          if (targetH > maxH) {
            targetH = maxH;
            targetW = Math.max(
              MIN_WINDOW_WIDTH,
              Math.round((targetH - CHROME_TOP_HEIGHT) / aspectHOverW + CHROME_SIDE_WIDTH)
            );
          } else if (targetH < MIN_WINDOW_HEIGHT) {
            targetH = MIN_WINDOW_HEIGHT;
            targetW = Math.max(
              MIN_WINDOW_WIDTH,
              Math.round((targetH - CHROME_TOP_HEIGHT) / aspectHOverW + CHROME_SIDE_WIDTH)
            );
          }

          if (Math.abs(targetH - logicalH) > 4 || Math.abs(targetW - logicalW) > 4) {
            suppressSnapFor(350);
            await win.setSize(new LogicalSize(targetW, targetH));
          }
        } catch {
          suppressSnapRef.current = false;
        }
      }, 180);
    };

    window.addEventListener("resize", snapAspect);
    return () => {
      disposed = true;
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("resize", snapAspect);
    };
  }, [lifecycle, connected, settings?.renderMode, videoWidth, videoHeight, suppressSnapFor]);

  const locale = normalizeLocale(settings?.language);
  const t = getTranslations(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const showToast = useCallback(
    (text: string, tone: "info" | "error" = "info") => {
      const localized = localizeBackendMessage(text, locale) ?? text;
      const isErr =
        tone === "error" ||
        text.startsWith("[ERR_") ||
        text.includes("실패") ||
        text.includes("오류");
      const next = { text: localized, tone: isErr ? ("error" as const) : ("info" as const) };
      setToast(next);
      window.setTimeout(() => {
        setToast((prev) => (prev?.text === localized ? null : prev));
      }, 3500);
    },
    [locale]
  );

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
      setBootEvent(e.payload);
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

  // Poll CPU/RAM stats while running (and detect external QEMU exit)
  useEffect(() => {
    if (lifecycle !== "running") {
      setStats(DEFAULT_STATS);
      return;
    }
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const st = await invoke<EmulatorStats>("get_emulator_stats");
        if (cancelled) return;
        if (!st.running) {
          setStats(DEFAULT_STATS);
          setStreamInfo(null);
          setLifecycle("idle");
          void resizeWindowForOrientation(false, true);
          return;
        }
        setStats(st);
      } catch {
        // ignore
      }
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [lifecycle, resizeWindowForOrientation]);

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

  const handleStartEmulator = useCallback(async (coldBoot = false) => {
    setLifecycle("booting");
    setErrorMessage(null);
    setProvisionError(null);
    setBootEvent({ stage: "spawning", message: "" });
    try {
      const info = await invoke<StreamInfo | null>("start_emulator", { coldBoot });
      setStreamInfo(info);
      setLifecycle("running");
    } catch (err) {
      setErrorMessage(String(err));
      setLifecycle("error");
    }
  }, []);

  // Auto-boot immediately on initial app launch when all requirements are already satisfied
  useEffect(() => {
    if (
      autoBootAttemptedRef.current ||
      !settings ||
      !preflight ||
      lifecycle !== "idle"
    ) {
      return;
    }
    autoBootAttemptedRef.current = true;
    const sdk = preflight.currentSdkStatus;
    const hasSysImg =
      settings.apiLevel === 30 ? sdk.hasAndroid30 : sdk.hasAndroid33;
    const ready =
      preflight.acceleratorReady &&
      sdk.hasEmulator &&
      sdk.hasPlatformTools &&
      sdk.hasScrcpyServer &&
      hasSysImg;
    if (ready) {
      void handleStartEmulator(false);
    }
  }, [settings, preflight, lifecycle, handleStartEmulator]);

  const handleStopEmulator = async () => {
    setLifecycle("stopping");
    setBootEvent({ stage: "stopping", message: "" });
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

  const handleRotate = async () => {
    const currentlyLandscape =
      lifecycle === "running" && connected
        ? videoWidth > videoHeight
        : settings?.landscape ?? false;
    const targetLandscape = !currentlyLandscape;
    try {
      lastStreamLandscapeRef.current = targetLandscape;
      const landscape = await invoke<boolean>("toggle_orientation", {
        landscape: targetLandscape,
      });
      setSettings((prev) => (prev ? { ...prev, landscape } : prev));
      await resizeWindowForOrientation(landscape, true);
      showToast(landscape ? t.toastLandscape : t.toastPortrait);
    } catch (err) {
      lastStreamLandscapeRef.current = currentlyLandscape;
      showToast(String(err), "error");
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
            bootMessage={
              bootEvent ? localizeBootStage(bootEvent.stage, locale, bootEvent.message) : t.bootingTitle
            }
            errorMessage={localizeBackendMessage(
              lifecycle === "running"
                ? streamError
                : errorMessage || provisionError || streamError,
              locale
            )}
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
          />

          <Sidebar
            lifecycle={lifecycle}
            canStart={canStart}
            landscape={
              lifecycle === "running" && connected
                ? videoWidth > videoHeight
                : settings.landscape
            }
            darkMode={isDarkShell}
            t={t}
            onPowerToggle={handlePowerToggle}
            onKey={handleKey}
            onRotate={handleRotate}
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
