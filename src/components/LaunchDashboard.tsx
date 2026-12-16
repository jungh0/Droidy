import React, { useState } from "react";
import { Check, ChevronDown, RefreshCw, Loader2, Play, Download } from "lucide-react";
import { MiniDroid } from "./MiniDroid";
import { GlassButton, GlassTabs } from "./liquid-glass";
import { Translations } from "../i18n";
import {
  AppSettings,
  DownloadProgressEvent,
  PreflightReport,
  ResolutionPreset,
} from "../types/emulator";

interface LaunchDashboardProps {
  settings: AppSettings;
  preflight: PreflightReport;
  provisioning: boolean;
  installingAccel: boolean;
  progress: DownloadProgressEvent | null;
  errorMessage: string | null;
  t: Translations;
  onUpdateSettings: (next: AppSettings) => void;
  onStartProvisioning: (sdkRoot: string, apiLevel: number) => void;
  onInstallAehd: () => void;
  onEnableWhpx: () => void;
  onRefreshPreflight: () => void;
  onStart: () => void;
}

const RESOLUTIONS: { label: string; value: string; preset: ResolutionPreset }[] = [
  { label: "720p", value: "720", preset: { width: 720, height: 1280, dpi: 240 } },
  { label: "900p", value: "900", preset: { width: 900, height: 1600, dpi: 320 } },
  { label: "1080p", value: "1080", preset: { width: 1080, height: 1920, dpi: 420 } },
  { label: "1440p", value: "1440", preset: { width: 1440, height: 2560, dpi: 560 } },
];

function buildRamOptions(totalRamGb: number): number[] {
  const opts = [2048, 4096];
  if (totalRamGb >= 12) opts.push(6144);
  if (totalRamGb >= 16) opts.push(8192);
  if (totalRamGb >= 30) opts.push(12288);
  return opts;
}

function buildCoreOptions(logicalCores: number): number[] {
  const opts = [2, 4];
  if (logicalCores >= 12) opts.push(6);
  if (logicalCores >= 16) opts.push(8);
  if (logicalCores >= 24) opts.push(12);
  return opts;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(0)} MB`;
}

type NodeState = "done" | "action" | "blocked";

interface StepRowProps {
  index: string;
  title: string;
  value: string;
  state: NodeState;
  expanded: boolean;
  onToggle: () => void;
  isLast?: boolean;
  children: React.ReactNode;
}

const StepRow: React.FC<StepRowProps> = ({
  index,
  title,
  value,
  state,
  expanded,
  onToggle,
  isLast,
  children,
}) => {
  return (
    <div className="relative flex gap-4">
      <div className="flex flex-col items-center shrink-0 pt-1">
        <button
          type="button"
          onClick={onToggle}
          className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono font-semibold border transition-transform hover:scale-105 active:scale-95 ${
            state === "done"
              ? "bg-emerald-500 text-white border-emerald-500"
              : state === "blocked"
              ? "bg-white text-rose-600 border-rose-300"
              : "bg-white text-amber-600 border-amber-300"
          }`}
        >
          {state === "done" ? <Check className="w-3.5 h-3.5 stroke-[2.6]" /> : index}
        </button>
        {!isLast && <div className="w-px flex-1 my-2 bg-neutral-200" />}
      </div>

      <div className={`flex-1 min-w-0 ${isLast ? "pb-2" : expanded ? "pb-7" : "pb-5"}`}>
        <button
          type="button"
          onClick={onToggle}
          className="w-full flex items-center justify-between gap-2 text-left group py-0.5"
        >
          <span className="text-[15px] font-semibold text-neutral-900 tracking-tight">
            {title}
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[13px] tabular-nums ${
                state === "done"
                  ? "text-neutral-400"
                  : state === "blocked"
                  ? "text-rose-600 font-medium"
                  : "text-neutral-600 font-medium"
              }`}
            >
              {value}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-neutral-400 transition-transform duration-200 ${
                expanded ? "rotate-180" : ""
              }`}
            />
          </span>
        </button>

        {expanded && <div className="mt-3.5">{children}</div>}
      </div>
    </div>
  );
};

export const LaunchDashboard: React.FC<LaunchDashboardProps> = ({
  settings,
  preflight,
  provisioning,
  installingAccel,
  progress,
  errorMessage,
  t,
  onUpdateSettings,
  onStartProvisioning,
  onInstallAehd,
  onEnableWhpx,
  onRefreshPreflight,
  onStart,
}) => {
  const sdkStatus = preflight.currentSdkStatus;
  const hasSelectedSysImg =
    settings.apiLevel === 30 ? sdkStatus.hasAndroid30 : sdkStatus.hasAndroid33;
  const sdkReady =
    sdkStatus.hasEmulator &&
    sdkStatus.hasPlatformTools &&
    sdkStatus.hasScrcpyServer &&
    hasSelectedSysImg;

  const allReady = preflight.acceleratorReady && sdkReady;
  const busy = provisioning || installingAccel;

  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({});
  const isExpanded = (id: string, defaultOpen: boolean) =>
    openSteps[id] !== undefined ? openSteps[id] : defaultOpen;
  const toggle = (id: string, current: boolean) =>
    setOpenSteps((prev) => ({ ...prev, [id]: !current }));

  const step1State: NodeState = hasSelectedSysImg ? "done" : "action";
  const step2State: NodeState = preflight.acceleratorReady
    ? "done"
    : !preflight.cpuVirtualizationEnabled
    ? "blocked"
    : "action";
  const step3State: NodeState = sdkReady ? "done" : "action";

  const step1Open = isExpanded("os", true);
  const step2Open = isExpanded("virt", !preflight.acceleratorReady);
  const step3Open = isExpanded("sdk", !sdkReady || provisioning);
  const step4Open = isExpanded("spec", allReady);

  const biosOpt = preflight.cpuVendor === "AMD" ? "SVM Mode" : "Intel VT-x";
  const biosShort = preflight.cpuVendor === "AMD" ? "SVM" : "VT-x";
  const androidVer = settings.apiLevel === 30 ? "11" : "13";

  const headerSubtitle = allReady
    ? t.allReadySub
    : !preflight.cpuVirtualizationEnabled
    ? t.needBiosSub(biosOpt)
    : !preflight.acceleratorReady
    ? t.needDriverSub
    : t.needFilesSub;

  return (
    <div className="h-full w-full flex flex-col bg-transparent">
      {/* Header */}
      <div className="px-7 pt-6 pb-5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <MiniDroid happy={allReady} size={44} />
          <div className="min-w-0">
            <h1 className="text-[17px] font-bold text-neutral-900 tracking-tight">
              Droidy
            </h1>
            <p className="text-[13px] text-neutral-500 truncate mt-0.5">
              {headerSubtitle}
            </p>
          </div>
        </div>
        <GlassButton
          size="sm"
          material="tinted"
          pull={false}
          disabled={busy}
          onClick={onRefreshPreflight}
          className="bg-sky-500 text-white"
        >
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            {t.recheck}
          </span>
        </GlassButton>
      </div>

      {/* Roadmap */}
      <div className="flex-1 overflow-y-auto px-7 py-2">
        <div className="max-w-md mx-auto">
          {/* 1 · Android OS */}
          <StepRow
            index="1"
            title={t.stepAndroid}
            value={`Android ${androidVer}`}
            state={step1State}
            expanded={step1Open}
            onToggle={() => toggle("os", step1Open)}
          >
            <GlassTabs
              aria-label={t.stepAndroid}
              value={String(settings.apiLevel)}
              onValueChange={(v) =>
                onUpdateSettings({ ...settings, apiLevel: Number(v) })
              }
              className="w-full [&_button]:flex-1"
              options={[
                { value: "33", label: "Android 13" },
                { value: "30", label: "Android 11" },
              ]}
            />
          </StepRow>

          {/* 2 · Virtualization */}
          <StepRow
            index="2"
            title={t.stepVirt}
            value={
              preflight.whpxEnabled
                ? "WHPX"
                : preflight.aehdInstalled
                ? "AEHD"
                : !preflight.cpuVirtualizationEnabled
                ? t.biosOff
                : t.installNeeded
            }
            state={step2State}
            expanded={step2Open}
            onToggle={() => toggle("virt", step2Open)}
          >
            <div className="space-y-3 text-[13px]">
              <div className="divide-y divide-neutral-200/80 border-y border-neutral-200/80">
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-neutral-500">{t.biosVirtLabel}</span>
                  <span
                    className={`font-medium ${
                      preflight.cpuVirtualizationEnabled
                        ? "text-neutral-900"
                        : "text-rose-600"
                    }`}
                  >
                    {preflight.cpuVirtualizationEnabled
                      ? t.enabled
                      : `${biosShort} ${t.disabled}`}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between items-center">
                  <span className="text-neutral-500">{t.accelDriverLabel}</span>
                  <span className="text-neutral-900 font-medium">
                    {preflight.whpxEnabled
                      ? "WHPX"
                      : preflight.aehdInstalled
                      ? t.aehdRunning
                      : preflight.aehdDriverPresent
                      ? t.aehdWaiting
                      : t.notInstalled}
                  </span>
                </div>
              </div>

              {!preflight.cpuVirtualizationEnabled && (
                <p className="text-[13px] text-neutral-600 leading-relaxed">
                  {t.biosGuide(biosOpt)}
                </p>
              )}

              {preflight.cpuVirtualizationEnabled && !preflight.acceleratorReady && (
                <div className="flex gap-2 pt-1">
                  <GlassButton
                    material="tinted"
                    disabled={busy}
                    onClick={onInstallAehd}
                    className="flex-1 bg-emerald-500 text-white"
                    icon={
                      installingAccel ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )
                    }
                    iconPosition="start"
                  >
                    {t.installAehd}
                  </GlassButton>
                  <GlassButton
                    material="tinted"
                    disabled={busy}
                    onClick={onEnableWhpx}
                    className="bg-sky-500 text-white"
                  >
                    {t.enableWhpx}
                  </GlassButton>
                </div>
              )}
            </div>
          </StepRow>

          {/* 3 · SDK Runtime */}
          <StepRow
            index="3"
            title={t.stepFiles}
            value={sdkReady ? t.filesDone : t.downloadNeeded}
            state={step3State}
            expanded={step3Open}
            onToggle={() => toggle("sdk", step3Open)}
          >
            <div className="space-y-3 text-[13px]">
              <div className="divide-y divide-neutral-200/80 border-y border-neutral-200/80">
                {[
                  { name: t.adbTools, ok: sdkStatus.hasPlatformTools },
                  { name: t.emulatorEngine, ok: sdkStatus.hasEmulator },
                  {
                    name: `Android ${androidVer} Play Store`,
                    ok: hasSelectedSysImg,
                  },
                  { name: t.screenBridge, ok: sdkStatus.hasScrcpyServer },
                ].map((c) => (
                  <div key={c.name} className="py-2 flex justify-between items-center">
                    <span className="text-neutral-600">{c.name}</span>
                    <span
                      className={`text-xs font-medium ${
                        c.ok ? "text-neutral-400" : "text-neutral-900"
                      }`}
                    >
                      {c.ok ? t.done : t.needed}
                    </span>
                  </div>
                ))}
              </div>

              {provisioning && progress && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-neutral-600">
                    <span className="truncate pr-2">{progress.label}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {progress.status === "extracting"
                        ? t.extracting
                        : `${progress.percent.toFixed(0)}% · ${formatBytes(progress.downloadedBytes)}`}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all duration-200"
                      style={{ width: `${Math.max(4, progress.percent)}%` }}
                    />
                  </div>
                </div>
              )}

              {!sdkReady && (
                <GlassButton
                  material="tinted"
                  disabled={busy}
                  onClick={() =>
                    onStartProvisioning(settings.sdkRoot, settings.apiLevel)
                  }
                  className="w-full bg-emerald-500 text-white"
                  icon={
                    provisioning ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )
                  }
                  iconPosition="start"
                >
                  {t.downloadMissing}
                </GlassButton>
              )}
            </div>
          </StepRow>

          {/* 4 · Specs */}
          <StepRow
            index="4"
            title={t.stepSpecs}
            value={`${settings.ramMb / 1024}GB · ${settings.cpuCores}${t.coresUnit} · ${settings.resolution.width}p`}
            state="done"
            expanded={step4Open}
            onToggle={() => toggle("spec", step4Open)}
            isLast
          >
            <div className="space-y-2.5">
              <div className="text-[11px] font-mono text-neutral-400 flex items-center justify-between px-0.5">
                <span className="truncate max-w-[230px]">{preflight.cpuName}</span>
                <span className="shrink-0">
                  {preflight.cpuLogicalCores ?? 4}T · {Math.round(preflight.totalRamGb)}GB RAM
                </span>
              </div>

              <GlassTabs
                aria-label="RAM"
                size="sm"
                value={String(settings.ramMb)}
                onValueChange={(v) =>
                  onUpdateSettings({ ...settings, ramMb: Number(v) })
                }
                className="w-full [&_button]:flex-1"
                options={buildRamOptions(preflight.totalRamGb).map((mb) => ({
                  value: String(mb),
                  label: `${mb / 1024}GB`,
                }))}
              />

              <GlassTabs
                aria-label="CPU"
                size="sm"
                value={String(settings.cpuCores)}
                onValueChange={(v) =>
                  onUpdateSettings({ ...settings, cpuCores: Number(v) })
                }
                className="w-full [&_button]:flex-1"
                options={buildCoreOptions(preflight.cpuLogicalCores ?? 4).map((c) => ({
                  value: String(c),
                  label: `${c}${t.coresUnit}`,
                }))}
              />

              <GlassTabs
                aria-label="Resolution"
                size="sm"
                value={String(settings.resolution.width)}
                onValueChange={(w) => {
                  const found = RESOLUTIONS.find((r) => r.value === w);
                  if (found) {
                    onUpdateSettings({ ...settings, resolution: found.preset });
                  }
                }}
                className="w-full [&_button]:flex-1"
                options={RESOLUTIONS.map((r) => ({
                  value: r.value,
                  label: r.label,
                }))}
              />
            </div>
          </StepRow>

          {errorMessage && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 break-words whitespace-pre-wrap">
              {errorMessage}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Launch Bar */}
      <div className="px-7 py-4 border-t border-neutral-200/80 bg-[#fafafa]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
        <span className="text-[13px] font-medium text-neutral-600 truncate">
          {allReady
            ? t.readyWithVersion(androidVer)
            : !preflight.cpuVirtualizationEnabled
            ? t.needBiosShort(biosShort)
            : !preflight.acceleratorReady
            ? t.needDriverShort
            : t.needFilesShort}
        </span>

        <GlassButton
          material="tinted"
          pull={allReady}
          disabled={!allReady || busy}
          onClick={onStart}
          size="md"
          className="bg-emerald-500 text-white"
        >
          <span className="inline-flex items-center gap-1.5">
            <Play className="w-3.5 h-3.5 fill-current" />
            {t.startBtn}
          </span>
        </GlassButton>
      </div>
    </div>
  );
};
