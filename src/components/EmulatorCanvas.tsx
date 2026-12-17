import React, { useEffect, useRef, useState } from "react";
import { Loader2, UploadCloud, Monitor, Maximize2 } from "lucide-react";
import {
  AppSettings,
  DownloadProgressEvent,
  EmulatorLifecycle,
  PreflightReport,
} from "../types/emulator";
import {
  encodeKeycodeEvent,
  encodeScrollEvent,
  encodeTextEvent,
  encodeTouchEvent,
  mapDomKeyToAndroidKeycode,
  TOUCH_ACTION_DOWN,
  TOUCH_ACTION_MOVE,
  TOUCH_ACTION_UP,
} from "../lib/scrcpyControl";
import { LaunchDashboard } from "./LaunchDashboard";
import { Translations } from "../i18n";

interface EmulatorCanvasProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  lifecycle: EmulatorLifecycle;
  bootMessage: string;
  errorMessage: string | null;
  settings: AppSettings;
  preflight: PreflightReport;
  provisioning: boolean;
  installingAccel: boolean;
  progress: DownloadProgressEvent | null;
  videoWidth: number;
  videoHeight: number;
  streamConnected: boolean;
  isDraggingFile: boolean;
  t: Translations;
  sendControl: (packet: Uint8Array) => void;
  onUpdateSettings: (next: AppSettings) => void;
  onStartProvisioning: (sdkRoot: string, apiLevel: number) => void;
  onStart: () => void;
  onInstallAehd: () => void;
  onEnableWhpx: () => void;
  onRefreshPreflight: () => void;
  onSnapWindowToFit: () => void;
  isKorean: boolean;
}

export const EmulatorCanvas: React.FC<EmulatorCanvasProps> = ({
  canvasRef,
  lifecycle,
  bootMessage,
  errorMessage,
  settings,
  preflight,
  provisioning,
  installingAccel,
  progress,
  videoWidth,
  videoHeight,
  streamConnected,
  isDraggingFile,
  t,
  sendControl,
  onUpdateSettings,
  onStartProvisioning,
  onStart,
  onInstallAehd,
  onEnableWhpx,
  onRefreshPreflight,
  onSnapWindowToFit,
  isKorean,
}) => {
  const isPointerDownRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasLetterbox, setHasLetterbox] = useState(false);

  useEffect(() => {
    if (lifecycle !== "running" || settings.renderMode !== "integrated" || !streamConnected) {
      setHasLetterbox(false);
      return;
    }
    const el = containerRef.current;
    if (!el || videoWidth <= 0 || videoHeight <= 0) return;

    const checkFit = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const viewRatio = rect.width / rect.height;
      const videoRatio = videoWidth / videoHeight;
      const diff = Math.abs(viewRatio - videoRatio) / videoRatio;
      setHasLetterbox(diff > 0.045);
    };

    checkFit();
    const ro = new ResizeObserver(checkFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lifecycle, settings.renderMode, streamConnected, videoWidth, videoHeight]);

  const mapPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = ((e.clientX - rect.left) / rect.width) * videoWidth;
    const y = ((e.clientY - rect.top) / rect.height) * videoHeight;
    return {
      x: Math.max(0, Math.min(videoWidth - 1, x)),
      y: Math.max(0, Math.min(videoHeight - 1, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !streamConnected) return;
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = mapPointerCoords(e);
    if (!pos) return;
    isPointerDownRef.current = true;
    sendControl(
      encodeTouchEvent(TOUCH_ACTION_DOWN, pos.x, pos.y, videoWidth, videoHeight, true)
    );
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current || !streamConnected) return;
    const pos = mapPointerCoords(e);
    if (!pos) return;
    sendControl(
      encodeTouchEvent(TOUCH_ACTION_MOVE, pos.x, pos.y, videoWidth, videoHeight, true)
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDown = isPointerDownRef.current;
    isPointerDownRef.current = false;
    if (!wasDown || !streamConnected) return;
    const pos = mapPointerCoords(e);
    if (!pos) return;
    sendControl(
      encodeTouchEvent(TOUCH_ACTION_UP, pos.x, pos.y, videoWidth, videoHeight, false)
    );
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!streamConnected) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * videoWidth;
    const y = ((e.clientY - rect.top) / rect.height) * videoHeight;
    sendControl(
      encodeScrollEvent(
        x,
        y,
        videoWidth,
        videoHeight,
        -Math.sign(e.deltaX) * 0.25,
        -Math.sign(e.deltaY) * 0.25
      )
    );
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!streamConnected) return;
    const mapped = mapDomKeyToAndroidKeycode(e.key);
    if (mapped !== null) {
      e.preventDefault();
      sendControl(encodeKeycodeEvent(0, mapped));
      sendControl(encodeKeycodeEvent(1, mapped));
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      sendControl(encodeTextEvent(e.key));
    }
  };

  return (
    <main className="relative flex-1 bg-transparent flex items-center justify-center overflow-hidden">
      {/* Integrated WebCodecs Canvas */}
      {lifecycle === "running" && settings.renderMode === "integrated" && (
        <div
          ref={containerRef}
          className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden"
          style={{ containerType: "size" }}
        >
          <canvas
            ref={canvasRef}
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            onKeyDown={handleKeyDown}
            style={{
              width: `min(100cqw, calc(100cqh * ${Math.max(1, videoWidth)} / ${Math.max(1, videoHeight)}))`,
              height: `min(100cqh, calc(100cqw * ${Math.max(1, videoHeight)} / ${Math.max(1, videoWidth)}))`,
            }}
            className="block outline-none cursor-pointer bg-black"
          />

          {hasLetterbox && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30"
            >
              <button
                type="button"
                onClick={onSnapWindowToFit}
                className="h-9 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xl border border-white/20 transition-all cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                {isKorean ? "창 크기에 화면 맞춤" : "Fit Screen to Window"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Native Fallback Mode Notice */}
      {lifecycle === "running" && settings.renderMode === "native" && (
        <div className="text-center max-w-xs space-y-2.5 p-6 rounded-2xl bg-white border border-neutral-200 shadow-sm">
          <Monitor className="w-7 h-7 text-neutral-900 mx-auto" />
          <h2 className="text-sm font-semibold text-neutral-900">{t.nativeModeTitle}</h2>
          <p className="text-xs text-neutral-500 leading-relaxed">{t.nativeModeDesc}</p>
        </div>
      )}

      {/* Unified Vertical Roadmap Dashboard */}
      {(lifecycle === "idle" || lifecycle === "error") && (
        <LaunchDashboard
          settings={settings}
          preflight={preflight}
          provisioning={provisioning}
          installingAccel={installingAccel}
          progress={progress}
          errorMessage={errorMessage}
          t={t}
          onUpdateSettings={onUpdateSettings}
          onStartProvisioning={onStartProvisioning}
          onInstallAehd={onInstallAehd}
          onEnableWhpx={onEnableWhpx}
          onRefreshPreflight={onRefreshPreflight}
          onStart={onStart}
        />
      )}

      {/* Booting / Stopping Overlay */}
      {(lifecycle === "booting" || lifecycle === "stopping") && (
        <div className="text-center max-w-xs space-y-3 p-6">
          <Loader2 className="w-6 h-6 text-neutral-900 animate-spin mx-auto" />
          <div className="space-y-1">
            <h2 className="text-xs font-semibold text-neutral-900">
              {lifecycle === "booting" ? t.bootingTitle : t.stoppingTitle}
            </h2>
            <p className="text-[11px] font-mono text-neutral-500">{bootMessage}</p>
          </div>
        </div>
      )}

      {/* Drag & Drop APK/File Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-2 rounded-2xl bg-white/90 border border-dashed border-neutral-900 flex flex-col items-center justify-center gap-2 pointer-events-none z-20">
          <UploadCloud className="w-7 h-7 text-neutral-900" />
          <p className="text-xs font-medium text-neutral-900">{t.dropHint}</p>
        </div>
      )}
    </main>
  );
};

