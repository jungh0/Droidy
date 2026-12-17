import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, Copy, X } from "lucide-react";
import { AppSettings, EmulatorLifecycle, EmulatorStats } from "../types/emulator";

interface StatusBarProps {
  settings: AppSettings;
  lifecycle: EmulatorLifecycle;
  stats: EmulatorStats;
  fps: number;
  darkMode: boolean;
}

function formatUptime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  settings,
  lifecycle,
  stats,
  fps,
  darkMode,
}) => {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;

    win.isMaximized().then((m) => {
      if (!disposed) setMaximized(m);
    }).catch(() => {});
    win
      .onResized(() => {
        win.isMaximized().then((m) => {
          if (!disposed) setMaximized(m);
        }).catch(() => {});
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);

  const handleMinimize = () => {
    getCurrentWindow().minimize().catch(() => {});
  };

  const handleToggleMaximize = () => {
    getCurrentWindow().toggleMaximize().catch(() => {});
  };

  const handleClose = () => {
    getCurrentWindow().close().catch(() => {});
  };

  const dotClass =
    lifecycle === "running"
      ? darkMode
        ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]"
        : "bg-emerald-500"
      : lifecycle === "booting"
      ? "bg-amber-400 animate-pulse"
      : lifecycle === "error"
      ? "bg-rose-500"
      : "bg-neutral-300";

  const androidLabel = settings.apiLevel === 30 ? "Android 11" : "Android 13";

  const winBtnCls = darkMode
    ? "w-10 h-9 flex items-center justify-center text-neutral-400 hover:bg-white/[0.08] hover:text-neutral-100 transition-colors"
    : "w-10 h-9 flex items-center justify-center text-neutral-500 hover:bg-neutral-900/[0.06] hover:text-neutral-900 transition-colors";

  return (
    <header
      data-tauri-drag-region
      className={`h-9 pl-3.5 flex items-center justify-between text-xs shrink-0 select-none transition-colors duration-200 ${
        darkMode
          ? "bg-[#111114] border-b border-white/[0.07] text-neutral-400"
          : "bg-[#fafafa]/90 backdrop-blur-md border-b border-neutral-200/80 text-neutral-500"
      }`}
    >
      {/* Left: Brand & Android Version */}
      <div
        data-tauri-drag-region
        className="flex items-center gap-2 min-w-0 pointer-events-none"
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
        <span
          className={`font-semibold tracking-tight text-[13px] ${
            darkMode ? "text-neutral-100" : "text-neutral-900"
          }`}
        >
          Droidy
        </span>
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-medium leading-none ${
            darkMode
              ? "bg-white/[0.07] text-neutral-300"
              : "bg-neutral-200/70 text-neutral-600"
          }`}
        >
          {androidLabel}
        </span>
      </div>

      {/* Right: Metrics + Native-style Window Controls */}
      <div className="flex items-center shrink-0 h-full">
        {lifecycle === "running" && (
          <div
            data-tauri-drag-region
            className={`hidden sm:flex items-center gap-2 pr-3 mr-1 font-mono tabular-nums text-[10.5px] pointer-events-none ${
              darkMode ? "text-neutral-500" : "text-neutral-400"
            }`}
          >
            <span>CPU {stats.cpuPercent.toFixed(0)}%</span>
            <span>·</span>
            <span>{stats.ramMb}MB</span>
            {settings.renderMode === "integrated" && (
              <>
                <span>·</span>
                <span>{fps}fps</span>
              </>
            )}
            <span>·</span>
            <span>{formatUptime(stats.uptimeSecs)}</span>
          </div>
        )}

        <div className="flex items-center h-full">
          <button
            type="button"
            onClick={handleMinimize}
            title="Minimize"
            className={winBtnCls}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            title={maximized ? "Restore" : "Maximize"}
            className={winBtnCls}
          >
            {maximized ? (
              <Copy className="w-3 h-3" />
            ) : (
              <Square className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            onClick={handleClose}
            title="Close"
            className={`w-10 h-9 flex items-center justify-center transition-colors ${
              darkMode
                ? "text-neutral-400 hover:bg-rose-500 hover:text-white"
                : "text-neutral-500 hover:bg-rose-500 hover:text-white"
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
