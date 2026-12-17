import React, { useEffect, useRef, useState } from "react";
import { Loader2, UploadCloud, Monitor } from "lucide-react";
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
}) => {
  const isPointerDownRef = useRef(false);
  const lastMoveSentRef = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setStageSize((prev) =>
        Math.abs(prev.w - rect.width) > 0.5 || Math.abs(prev.h - rect.height) > 0.5
          ? { w: rect.width, h: rect.height }
          : prev
      );
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [lifecycle, settings.renderMode]);

  const safeVideoW = Math.max(1, videoWidth);
  const safeVideoH = Math.max(1, videoHeight);
  const fittedStyle: React.CSSProperties =
    stageSize.w > 0 && stageSize.h > 0
      ? (() => {
          const videoAspect = safeVideoW / safeVideoH;
          const stageAspect = stageSize.w / stageSize.h;
          if (stageAspect > videoAspect) {
            const h = stageSize.h;
            return { width: `${Math.round(h * videoAspect)}px`, height: `${Math.round(h)}px` };
          }
          const w = stageSize.w;
          return { width: `${Math.round(w)}px`, height: `${Math.round(w / videoAspect)}px` };
        })()
      : {
          aspectRatio: `${safeVideoW} / ${safeVideoH}`,
          maxWidth: "100%",
          maxHeight: "100%",
        };

  const mapPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || videoWidth <= 0 || videoHeight <= 0) return null;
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
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    e.currentTarget.focus({ preventScroll: true });
    const pos = mapPointerCoords(e);
    if (!pos) return;
    isPointerDownRef.current = true;
    lastMoveSentRef.current = performance.now();
    sendControl(
      encodeTouchEvent(TOUCH_ACTION_DOWN, pos.x, pos.y, videoWidth, videoHeight, true)
    );
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current || !streamConnected) return;
    if ((e.buttons & 1) === 0) {
      handlePointerUp(e);
      return;
    }
    const now = performance.now();
    if (now - lastMoveSentRef.current < 12) return;
    lastMoveSentRef.current = now;
    const pos = mapPointerCoords(e);
    if (!pos) return;
    sendControl(
      encodeTouchEvent(TOUCH_ACTION_MOVE, pos.x, pos.y, videoWidth, videoHeight, true)
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasDown = isPointerDownRef.current;
    isPointerDownRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (!wasDown || !streamConnected) return;
    const pos = mapPointerCoords(e);
    if (!pos) return;
    sendControl(
      encodeTouchEvent(TOUCH_ACTION_UP, pos.x, pos.y, videoWidth, videoHeight, false)
    );
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!streamConnected || videoWidth <= 0 || videoHeight <= 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(videoWidth - 1, ((e.clientX - rect.left) / rect.width) * videoWidth));
    const y = Math.max(0, Math.min(videoHeight - 1, ((e.clientY - rect.top) / rect.height) * videoHeight));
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
          ref={stageRef}
          className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onContextMenu={(e) => e.preventDefault()}
            onWheel={handleWheel}
            onKeyDown={handleKeyDown}
            style={fittedStyle}
            className="block outline-none cursor-pointer bg-black touch-none select-none"
          />
          {errorMessage && (
            <div className="absolute inset-4 flex items-center justify-center pointer-events-none z-10">
              <div className="max-w-xs p-4 rounded-2xl bg-[#18181c]/95 border border-rose-500/40 text-xs text-rose-200 leading-relaxed text-center shadow-2xl break-words whitespace-pre-wrap">
                {errorMessage}
              </div>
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

