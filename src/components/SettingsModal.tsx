import React, { useState } from "react";
import { X, Trash2 } from "lucide-react";
import { AppSettings } from "../types/emulator";
import { GlassButton, GlassTabs } from "./liquid-glass";
import { Switch as GlassSwitch } from "./liquid-glass/controls/Switch";
import { getTranslations, LocaleCode, normalizeLocale, SUPPORTED_LOCALES } from "../i18n";

interface SettingsModalProps {
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => Promise<boolean> | boolean | void;
  onWipeSnapshot: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onClose,
  onSave,
  onWipeSnapshot,
}) => {
  const [draft, setDraft] = useState<AppSettings>({
    ...settings,
    language: normalizeLocale(settings.language),
  });
  const t = getTranslations(draft.language);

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
        <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between">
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

        {/* Body */}
        <div className="px-6 py-5 space-y-4 text-[13px] max-h-[75vh] overflow-y-auto">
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
            onClick={onWipeSnapshot}
            className="w-full h-10 rounded-full bg-rose-50 hover:bg-rose-100/80 border border-rose-200/80 text-rose-600 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t.wipeSnapshotBtn}
          </button>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-100 bg-neutral-50/70 flex justify-end gap-2">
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
        </div>
      </div>
    </div>
  );
};
