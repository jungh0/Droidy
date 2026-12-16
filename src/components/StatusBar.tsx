import React from "react";
import { AppSettings, EmulatorLifecycle, EmulatorStats } from "../types/emulator";

interface StatusBarProps {
  settings: AppSettings;
  lifecycle: EmulatorLifecycle;
  stats: EmulatorStats;
  fps: number;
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
}) => {
  const dotClass =
    lifecycle === "running"
      ? "bg-emerald-500"
      : lifecycle === "booting"
      ? "bg-amber-500 animate-pulse"
      : lifecycle === "error"
      ? "bg-rose-500"
      : "bg-neutral-300";

  const androidLabel = settings.apiLevel === 30 ? "Android 11" : "Android 13";

  return (
    <header className="h-10 bg-[#fafafa]/85 backdrop-blur-md border-b border-neutral-200/80 px-5 flex items-center justify-between text-xs text-neutral-500 shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
        <span className="font-bold text-neutral-900 tracking-tight">Droidy</span>
        <span className="text-neutral-300">·</span>
        <span className="text-neutral-600">{androidLabel}</span>
      </div>

      {lifecycle === "running" && (
        <div className="flex items-center gap-2.5 font-mono tabular-nums text-[11px] text-neutral-400 shrink-0">
          <span>CPU {stats.cpuPercent.toFixed(0)}%</span>
          <span>{stats.ramMb}MB</span>
          {settings.renderMode === "integrated" && <span>{fps}fps</span>}
          <span>{formatUptime(stats.uptimeSecs)}</span>
        </div>
      )}
    </header>
  );
};
