import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X, Trash2, HardDrive, Lock, Loader2, RefreshCw } from "lucide-react";
import {
  AppSettings,
  EmulatorLifecycle,
  PreflightReport,
  StorageSummary,
} from "../types/emulator";
import { GlassButton, GlassTabs } from "./liquid-glass";
import { Switch as GlassSwitch } from "./liquid-glass/controls/Switch";
import {
  getStorageTranslations,
  getTranslations,
  LocaleCode,
  normalizeLocale,
  SUPPORTED_LOCALES,
} from "../i18n";

interface SettingsModalProps {
  settings: AppSettings;
  lifecycle: EmulatorLifecycle;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<boolean> | boolean | void;
  onWipeSnapshot: () => void;
  onStorageUpdated: (report: PreflightReport) => void;
  onShowToast: (text: string, tone?: "info" | "error") => void;
}

function formatSize(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  lifecycle,
  onClose,
  onSave,
  onWipeSnapshot,
  onStorageUpdated,
  onShowToast,
}) => {
  const [tab, setTab] = useState<"general" | "storage">("general");
  const [draft, setDraft] = useState<AppSettings>({
    ...settings,
    language: normalizeLocale(settings.language),
  });
  const [storage, setStorage] = useState<StorageSummary | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const t = getTranslations(draft.language);
  const st = getStorageTranslations(draft.language);
  const isPoweredOff = lifecycle === "idle" || lifecycle === "error";

  const loadStorage = useCallback(async () => {
    setLoadingStorage(true);
    try {
      const summary = await invoke<StorageSummary>("get_storage_summary");
      setStorage(summary);
    } catch (err) {
      onShowToast(String(err), "error");
    } finally {
      setLoadingStorage(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    if (tab === "storage") {
      setConfirmId(null);
      void loadStorage();
    }
  }, [tab, loadStorage]);

  const handleDeleteItem = async (itemId: string) => {
    if (!isPoweredOff || deletingId) return;
    if (confirmId !== itemId) {
      setConfirmId(itemId);
      return;
    }
    setDeletingId(itemId);
    setConfirmId(null);
    try {
      const [nextSummary, nextReport] = await invoke<[StorageSummary, PreflightReport]>(
        "delete_storage_item",
        { itemId }
      );
      setStorage(nextSummary);
      onStorageUpdated(nextReport);
      const label = st.itemNames[itemId] ?? itemId;
      onShowToast(st.toastDeleted(label));
    } catch (err) {
      onShowToast(String(err), "error");
    } finally {
      setDeletingId(null);
    }
  };

  const installedItems = storage?.items.filter((i) => i.installed) ?? [];

  return (
    <div
      className="fixed inset-0 bg-neutral-900/20 backdrop-blur-md flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white/95 backdrop-blur-2xl border border-neutral-200/90 rounded-[26px] shadow-[0_24px_60px_-16px_rgba(0,0,0,0.18)] overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 pt-4 pb-3 border-b border-neutral-100 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-bold text-neutral-900 tracking-tight">
              {t.settingsTitle}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200/80 flex items-center justify-center text-neutral-500 hover:text-neutral-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <GlassTabs
            aria-label={t.settingsTitle}
            size="sm"
            value={tab}
            onValueChange={(v) => setTab(v as "general" | "storage")}
            className="w-full [&_button]:flex-1"
            options={[
              { value: "general", label: st.tabGeneral },
              { value: "storage", label: st.tabStorage },
            ]}
          />
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 text-[13px] max-h-[65vh] overflow-y-auto">
          {tab === "general" ? (
            <>
              {/* Language */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-500 block">
                  {t.languageLabel}
                </label>
                <select
                  value={normalizeLocale(draft.language)}
                  onChange={(e) =>
                    setDraft({ ...draft, language: e.target.value as LocaleCode })
                  }
                  className="w-full h-10 px-3.5 rounded-xl bg-neutral-50 border border-neutral-200 text-neutral-900 text-[13px] font-medium outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                >
                  {SUPPORTED_LOCALES.map((loc) => (
                    <option key={loc.code} value={loc.code}>
                      {loc.nativeName} ({loc.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Display Mode */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-neutral-500">
                  {t.renderModeLabel}
                </div>
                <GlassTabs
                  aria-label={t.renderModeLabel}
                  value={draft.renderMode}
                  onValueChange={(mode) =>
                    setDraft({
                      ...draft,
                      renderMode: mode as "integrated" | "native",
                    })
                  }
                  className="w-full [&_button]:flex-1"
                  options={[
                    { value: "integrated", label: t.renderIntegrated },
                    { value: "native", label: t.renderNative },
                  ]}
                />
              </div>

              <div className="divide-y divide-neutral-100 border-y border-neutral-100">
                <div className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-neutral-900 font-semibold">
                      {t.quickBootTitle}
                    </div>
                    <div className="text-xs text-neutral-400 mt-0.5">
                      {t.quickBootDesc}
                    </div>
                  </div>
                  <GlassSwitch
                    theme="light"
                    color="#10b981"
                    size="sm"
                    label=""
                    checked={draft.useQuickBoot}
                    onChange={(v) => setDraft({ ...draft, useQuickBoot: v })}
                  />
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-neutral-900 font-semibold">
                      {t.autoDebloatTitle}
                    </div>
                    <div className="text-xs text-neutral-400 mt-0.5">
                      {t.autoDebloatDesc}
                    </div>
                  </div>
                  <GlassSwitch
                    theme="light"
                    color="#10b981"
                    size="sm"
                    label=""
                    checked={draft.autoDebloat}
                    onChange={(v) => setDraft({ ...draft, autoDebloat: v })}
                  />
                </div>

                <div className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-neutral-900 font-semibold">
                      {t.audioTitle}
                    </div>
                    <div className="text-xs text-neutral-400 mt-0.5">
                      {t.audioDesc}
                    </div>
                  </div>
                  <GlassSwitch
                    theme="light"
                    color="#10b981"
                    size="sm"
                    label=""
                    checked={draft.enableAudio}
                    onChange={(v) => setDraft({ ...draft, enableAudio: v })}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={!isPoweredOff}
                onClick={onWipeSnapshot}
                className="w-full h-10 rounded-full bg-rose-50 hover:bg-rose-100/80 border border-rose-200/80 text-rose-600 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.wipeSnapshotBtn}
              </button>
            </>
          ) : (
            <div className="space-y-3.5">
              {/* Total Storage Summary Card */}
              <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-neutral-500">
                      {st.totalUsed}
                    </div>
                    <div className="text-[15px] font-bold text-neutral-900 tabular-nums leading-tight">
                      {storage ? formatSize(storage.totalBytes) : "—"}
                    </div>
                    {storage && (
                      <div
                        className="text-[10px] font-mono text-neutral-400 truncate mt-0.5"
                        title={storage.rootPath}
                      >
                        {storage.rootPath}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadStorage()}
                  disabled={loadingStorage}
                  className="w-8 h-8 rounded-full bg-white border border-neutral-200/80 hover:bg-neutral-100 flex items-center justify-center text-neutral-500 hover:text-neutral-900 transition-colors shrink-0 disabled:opacity-40"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingStorage ? "animate-spin" : ""}`}
                  />
                </button>
              </div>

              {/* Power-off Guard Banner */}
              {!isPoweredOff && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/90 text-amber-800 text-xs flex items-start gap-2 leading-relaxed">
                  <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>{st.powerOffRequired}</span>
                </div>
              )}

              {/* Installed Items List */}
              {loadingStorage && !storage ? (
                <div className="py-8 flex items-center justify-center text-neutral-400">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : installedItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-400">
                  {st.emptyStorage}
                </div>
              ) : (
                <div className="divide-y divide-neutral-100 border-y border-neutral-100">
                  {installedItems.map((item) => {
                    const isDeleting = deletingId === item.id;
                    const isConfirming = confirmId === item.id;
                    const name = st.itemNames[item.id] ?? item.id;
                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-neutral-900 truncate">
                            {name}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-neutral-400 mt-0.5">
                            {formatSize(item.sizeBytes)}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!isPoweredOff || deletingId !== null}
                          onClick={() => void handleDeleteItem(item.id)}
                          className={`px-2.5 h-7 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors disabled:opacity-35 disabled:pointer-events-none ${
                            isConfirming
                              ? "bg-rose-500 text-white hover:bg-rose-600"
                              : "bg-rose-50 text-rose-600 border border-rose-200/80 hover:bg-rose-100"
                          }`}
                        >
                          {isDeleting ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              {st.deletingBtn}
                            </>
                          ) : isConfirming ? (
                            st.confirmDeleteBtn
                          ) : (
                            <>
                              <Trash2 className="w-3 h-3" />
                              {st.deleteBtn}
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-100 bg-neutral-50/70 flex justify-end gap-2">
          {tab === "general" ? (
            <>
              <GlassButton
                size="sm"
                tint={0.95}
                pull={false}
                onClick={onClose}
                className="border-neutral-200 text-neutral-600"
              >
                {t.cancel}
              </GlassButton>
              <GlassButton
                size="sm"
                material="tinted"
                pull={false}
                className="bg-emerald-500 text-white"
                onClick={async () => {
                  const ok = await onSave(draft);
                  if (ok !== false) onClose();
                }}
              >
                {t.save}
              </GlassButton>
            </>
          ) : (
            <GlassButton
              size="sm"
              tint={0.95}
              pull={false}
              onClick={onClose}
              className="border-neutral-200 text-neutral-600"
            >
              {t.cancel}
            </GlassButton>
          )}
        </div>
      </div>
    </div>
  );
};
