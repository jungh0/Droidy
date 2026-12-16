import React from "react";
import {
  Power,
  RotateCcw,
  Home,
  ArrowLeft,
  Square,
  Volume2,
  Volume1,
  RotateCw,
  Camera,
  PackagePlus,
  FolderOpen,
  Settings,
  Sparkles,
} from "lucide-react";
import { EmulatorLifecycle } from "../types/emulator";
import { GlassCard } from "./liquid-glass";
import { Translations } from "../i18n";

interface SidebarProps {
  lifecycle: EmulatorLifecycle;
  t: Translations;
  onPowerToggle: () => void;
  onColdBoot: () => void;
  onKey: (keycode: number) => void;
  onRotate: () => void;
  onScreenshot: () => void;
  onInstallApk: () => void;
  onOpenSharedFolder: () => void;
  onDebloatNow: () => void;
  onOpenSettings: () => void;
}

interface ToolBtnProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
}

const ToolBtn: React.FC<ToolBtnProps> = ({
  icon,
  label,
  onClick,
  disabled,
  tone = "default",
}) => {
  const cls =
    tone === "danger"
      ? "text-rose-600 hover:bg-rose-500/10"
      : "text-neutral-600 hover:text-neutral-950 hover:bg-neutral-900/[0.06]";

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`w-9 h-9 rounded-full flex items-center justify-center transition-all hover:scale-105 active:scale-90 disabled:opacity-30 disabled:pointer-events-none ${cls}`}
    >
      {icon}
    </button>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  lifecycle,
  t,
  onPowerToggle,
  onColdBoot,
  onKey,
  onRotate,
  onScreenshot,
  onInstallApk,
  onOpenSharedFolder,
  onDebloatNow,
  onOpenSettings,
}) => {
  const isRunning = lifecycle === "running";
  const isBusy = lifecycle === "booting" || lifecycle === "stopping";

  return (
    <aside className="py-3 pr-2.5 pl-1 flex flex-col justify-center shrink-0">
      <GlassCard
        tint={0.85}
        blur={6}
        className="h-full w-11 rounded-full py-2 flex flex-col items-center justify-between"
      >
        <div className="flex flex-col items-center gap-0.5">
          <ToolBtn
            icon={<Power className="w-4 h-4" />}
            label={isRunning ? t.tipPowerOff : t.tipPowerOn}
            onClick={onPowerToggle}
            disabled={isBusy}
            tone={isRunning ? "danger" : "default"}
          />
          <ToolBtn
            icon={<RotateCcw className="w-4 h-4" />}
            label={t.tipColdBoot}
            onClick={onColdBoot}
            disabled={isBusy}
          />

          <div className="w-5 h-px bg-neutral-900/10 my-1" />

          <ToolBtn
            icon={<Volume2 className="w-4 h-4" />}
            label={t.tipVolUp}
            onClick={() => onKey(24)}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<Volume1 className="w-4 h-4" />}
            label={t.tipVolDown}
            onClick={() => onKey(25)}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<RotateCw className="w-4 h-4" />}
            label={t.tipRotate}
            onClick={onRotate}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<Camera className="w-4 h-4" />}
            label={t.tipScreenshot}
            onClick={onScreenshot}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<PackagePlus className="w-4 h-4" />}
            label={t.tipInstallApk}
            onClick={onInstallApk}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<FolderOpen className="w-4 h-4" />}
            label={t.tipSharedFolder}
            onClick={onOpenSharedFolder}
          />
          <ToolBtn
            icon={<Sparkles className="w-4 h-4" />}
            label={t.tipDebloat}
            onClick={onDebloatNow}
            disabled={!isRunning}
          />
        </div>

        <div className="flex flex-col items-center gap-0.5">
          <ToolBtn
            icon={<ArrowLeft className="w-4 h-4" />}
            label={t.tipBack}
            onClick={() => onKey(4)}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<Home className="w-4 h-4" />}
            label={t.tipHome}
            onClick={() => onKey(3)}
            disabled={!isRunning}
          />
          <ToolBtn
            icon={<Square className="w-3.5 h-3.5" />}
            label={t.tipRecents}
            onClick={() => onKey(187)}
            disabled={!isRunning}
          />

          <div className="w-5 h-px bg-neutral-900/10 my-1" />

          <ToolBtn
            icon={<Settings className="w-4 h-4" />}
            label={t.tipSettings}
            onClick={onOpenSettings}
          />
        </div>
      </GlassCard>
    </aside>
  );
};
