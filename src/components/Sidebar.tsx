import React from "react";
import {
  Power,
  RotateCcw,
  Home,
  ArrowLeft,
  Square,
  Volume2,
  Volume1,
  RectangleHorizontal,
  RectangleVertical,
  Camera,
  PackagePlus,
  FolderOpen,
  Settings,
  Sparkles,
} from "lucide-react";
import { EmulatorLifecycle } from "../types/emulator";
import { Translations } from "../i18n";

interface SidebarProps {
  lifecycle: EmulatorLifecycle;
  canStart: boolean;
  landscape: boolean;
  darkMode: boolean;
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
  darkMode: boolean;
  tone?: "default" | "danger" | "active";
}

const ToolBtn: React.FC<ToolBtnProps> = ({
  icon,
  label,
  onClick,
  disabled,
  darkMode,
  tone = "default",
}) => {
  const cls =
    tone === "danger"
      ? darkMode
        ? "text-rose-400 hover:text-rose-300 hover:bg-rose-500/15"
        : "text-rose-600 hover:bg-rose-500/10"
      : tone === "active"
      ? darkMode
        ? "text-emerald-400 bg-emerald-500/15 hover:bg-emerald-500/20"
        : "text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/15"
      : darkMode
      ? "text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.09]"
      : "text-neutral-500 hover:text-neutral-950 hover:bg-neutral-900/[0.06]";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all active:scale-90 disabled:opacity-25 disabled:pointer-events-none ${cls}`}
    >
      {icon}
    </button>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  lifecycle,
  canStart,
  landscape,
  darkMode,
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

  const dividerCls = darkMode
    ? "w-5 h-px bg-white/[0.08] my-1"
    : "w-5 h-px bg-neutral-900/10 my-1";

  return (
    <aside
      className={`w-[42px] py-2 flex flex-col items-center justify-between shrink-0 select-none transition-colors duration-200 ${
        darkMode
          ? "bg-[#111114] border-l border-white/[0.07]"
          : "bg-[#fafafa] border-l border-neutral-200/80"
      }`}
    >
      <div className="flex flex-col items-center gap-0.5">
        <ToolBtn
          icon={<Power className="w-4 h-4" />}
          label={isRunning ? t.tipPowerOff : t.tipPowerOn}
          onClick={onPowerToggle}
          disabled={isBusy || (!isRunning && !canStart)}
          darkMode={darkMode}
          tone={isRunning ? "danger" : "default"}
        />
        <ToolBtn
          icon={<RotateCcw className="w-4 h-4" />}
          label={t.tipColdBoot}
          onClick={onColdBoot}
          disabled={isBusy || !canStart}
          darkMode={darkMode}
        />

        <div className={dividerCls} />

        <ToolBtn
          icon={
            landscape ? (
              <RectangleVertical className="w-4 h-4" />
            ) : (
              <RectangleHorizontal className="w-4 h-4" />
            )
          }
          label={t.tipRotate}
          onClick={onRotate}
          disabled={!isRunning}
          darkMode={darkMode}
          tone={isRunning && landscape ? "active" : "default"}
        />
        <ToolBtn
          icon={<Volume2 className="w-4 h-4" />}
          label={t.tipVolUp}
          onClick={() => onKey(24)}
          disabled={!isRunning}
          darkMode={darkMode}
        />
        <ToolBtn
          icon={<Volume1 className="w-4 h-4" />}
          label={t.tipVolDown}
          onClick={() => onKey(25)}
          disabled={!isRunning}
          darkMode={darkMode}
        />

        <div className={dividerCls} />

        <ToolBtn
          icon={<Camera className="w-4 h-4" />}
          label={t.tipScreenshot}
          onClick={onScreenshot}
          disabled={!isRunning}
          darkMode={darkMode}
        />
        <ToolBtn
          icon={<PackagePlus className="w-4 h-4" />}
          label={t.tipInstallApk}
          onClick={onInstallApk}
          disabled={!isRunning}
          darkMode={darkMode}
        />
        <ToolBtn
          icon={<FolderOpen className="w-4 h-4" />}
          label={t.tipSharedFolder}
          onClick={onOpenSharedFolder}
          darkMode={darkMode}
        />
        <ToolBtn
          icon={<Sparkles className="w-4 h-4" />}
          label={t.tipDebloat}
          onClick={onDebloatNow}
          disabled={!isRunning}
          darkMode={darkMode}
        />
      </div>

      <div className="flex flex-col items-center gap-0.5">
        <ToolBtn
          icon={<ArrowLeft className="w-4 h-4" />}
          label={t.tipBack}
          onClick={() => onKey(4)}
          disabled={!isRunning}
          darkMode={darkMode}
        />
        <ToolBtn
          icon={<Home className="w-4 h-4" />}
          label={t.tipHome}
          onClick={() => onKey(3)}
          disabled={!isRunning}
          darkMode={darkMode}
        />
        <ToolBtn
          icon={<Square className="w-3.5 h-3.5" />}
          label={t.tipRecents}
          onClick={() => onKey(187)}
          disabled={!isRunning}
          darkMode={darkMode}
        />

        <div className={dividerCls} />

        <ToolBtn
          icon={<Settings className="w-4 h-4" />}
          label={t.tipSettings}
          onClick={onOpenSettings}
          darkMode={darkMode}
        />
      </div>
    </aside>
  );
};
