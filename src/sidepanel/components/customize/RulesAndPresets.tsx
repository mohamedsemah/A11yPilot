import { useMemo, useState } from "react";
import type { ExtensionTabState, SavedPreset, SiteRule } from "@/shared/schemas";
import { uid } from "@/shared/utils";

type Props = {
  state: ExtensionTabState;
  siteRules: SiteRule[];
  presets: SavedPreset[];
  onSaveSiteRule: (rule: SiteRule) => Promise<void>;
  onSavePreset: (preset: SavedPreset) => Promise<void>;
  onApplyPreset: (presetId: string) => Promise<void>;
};

export function RulesAndPresets({ state, siteRules, presets, onSaveSiteRule, onSavePreset, onApplyPreset }: Props) {
  const [presetName, setPresetName] = useState("");
  const [autoApply, setAutoApply] = useState(true);
  const [localMessage, setLocalMessage] = useState<string | null>(null);

  const currentRule = useMemo(
    () => (state.resolvedSiteRuleId ? siteRules.find((rule) => rule.id === state.resolvedSiteRuleId) ?? null : null),
    [siteRules, state.resolvedSiteRuleId]
  );

  return (
    <section className="space-y-4 rounded-[28px] border border-panelBorder bg-panelCard/95 p-5 shadow-soft">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="inline-flex rounded-full border border-panelBorder/80 bg-panelBg/25 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-panelAccent">
            Persistence
          </div>
          <h3 className="mt-3 text-base font-semibold text-panelText">Site Rules And Saved Presets</h3>
          <p className="mt-1 max-w-[42ch] text-xs leading-5 text-panelMuted">
            Save the current adaptation either for this site only or as a reusable preset. Site rules can auto-apply on future visits without needing to reconfigure the page.
          </p>
        </div>

        <div className="w-full max-w-[14rem] rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-3 text-xs">
          <p className="font-medium text-panelText">Current site</p>
          <p className="mt-1 break-all text-panelMuted">{state.domain || "No active domain detected."}</p>
          <p className="mt-2 leading-5 text-panelMuted">
            {currentRule ? `Rule attached: ${currentRule.autoApply ? "auto-apply" : "manual recall"}` : "No active site rule is attached to this session."}
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4">
            <p className="text-sm font-medium text-panelText">Save Current Site Rule</p>
            <p className="mt-1 text-[11px] leading-5 text-panelMuted">
              Capture the current tokens and committed actions for this domain. Auto-apply is useful when you want the site to open in a familiar accessibility state every time.
            </p>

            <label className="mt-4 flex items-start gap-3 rounded-2xl border border-panelBorder/80 bg-panelBg/30 p-3 text-xs text-panelMuted">
              <input type="checkbox" checked={autoApply} onChange={(event) => setAutoApply(event.currentTarget.checked)} className="mt-0.5" />
              <span>
                Auto-apply on future visits
                <span className="mt-1 block text-[11px] leading-5 text-panelMuted">
                  When enabled, A11yPilot restores this site's saved adaptation as soon as the page session is hydrated.
                </span>
              </span>
            </label>

            <button
              type="button"
              className="mt-4 rounded-full bg-panelAccent px-4 py-2 text-xs font-semibold text-slate-950"
              onClick={async () => {
                if (!state.domain) {
                  setLocalMessage("Open a regular website tab before saving a site rule.");
                  return;
                }
                await onSaveSiteRule({
                  id: currentRule?.id ?? uid("rule"),
                  domain: state.domain,
                  profile: state.activeProfile,
                  tokens: state.tokens,
                  actions: state.appliedActions,
                  autoApply,
                  updatedAt: Date.now()
                });
                setLocalMessage("Site rule saved. It will appear in Saved Site Rules.");
              }}
              disabled={!state.domain}
            >
              Save Rule For {state.domain || "Current Site"}
            </button>
          </div>

          <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4">
            <p className="text-sm font-medium text-panelText">Save Reusable Preset</p>
            <p className="mt-1 text-[11px] leading-5 text-panelMuted">
              Presets are portable. They keep the current profile baseline, direct-control tokens, and committed action set so you can reuse them across pages.
            </p>

            <div className="mt-4 flex gap-2">
              <input
                value={presetName}
                onChange={(event) => setPresetName(event.currentTarget.value)}
                placeholder="Name this preset"
                aria-label="Preset name"
                className="flex-1 rounded-2xl border border-panelBorder bg-panelBg/35 px-3 py-2 text-sm text-panelText outline-none focus:border-panelAccent"
              />
              <button
                type="button"
                className="rounded-full border border-panelBorder px-4 py-2 text-xs font-semibold text-panelText"
                onClick={async () => {
                  if (presetName.trim().length < 2) {
                    setLocalMessage("Preset name must be at least 2 characters.");
                    return;
                  }
                  await onSavePreset({
                    id: uid("preset"),
                    name: presetName.trim(),
                    profileBase: state.activeProfile,
                    tokens: state.tokens,
                    actions: state.appliedActions,
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                  });
                  setPresetName("");
                  setLocalMessage("Preset saved. You can apply it from the Saved Presets list.");
                }}
              >
                Save Preset
              </button>
            </div>
            <p className="mt-2 text-xs text-panelMuted">Tip: include the goal in the name, for example "Calm reading on docs".</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-panelText">Saved Site Rules</p>
                <p className="mt-1 text-[11px] leading-5 text-panelMuted">{siteRules.length} rule(s) saved locally.</p>
              </div>
              {currentRule ? <span className="rounded-full bg-panelGood/15 px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-panelGood">Current rule loaded</span> : null}
            </div>

            <div className="mt-3 space-y-2">
              {siteRules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-panelBorder/80 p-3 text-xs leading-5 text-panelMuted">No saved site rules yet.</div>
              ) : (
                siteRules
                  .slice()
                  .reverse()
                  .slice(0, 8)
                  .map((rule) => (
                    <div key={rule.id} className="rounded-2xl border border-panelBorder/70 bg-panelBg/30 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-panelText">{rule.domain}</p>
                          <p className="mt-1 text-[11px] leading-5 text-panelMuted">
                            {rule.profile ?? "custom configuration"} / {rule.autoApply ? "auto-apply" : "manual"}
                          </p>
                        </div>
                        {state.resolvedSiteRuleId === rule.id ? (
                          <span className="rounded-full border border-panelGood/35 bg-panelGood/10 px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-panelGood">Active</span>
                        ) : null}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-panelText">Saved Presets</p>
                <p className="mt-1 text-[11px] leading-5 text-panelMuted">{presets.length} preset(s) available.</p>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              {presets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-panelBorder/80 p-3 text-xs leading-5 text-panelMuted">No saved presets yet.</div>
              ) : (
                presets
                  .slice()
                  .reverse()
                  .slice(0, 10)
                  .map((preset) => (
                    <div key={preset.id} className="rounded-2xl border border-panelBorder/70 bg-panelBg/30 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-panelText">{preset.name}</p>
                          <p className="mt-1 text-[11px] leading-5 text-panelMuted">
                            {preset.profileBase ?? "custom baseline"} / {preset.actions.length} action(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          className="rounded-full border border-panelBorder px-3 py-1.5 text-xs font-semibold text-panelText"
                          onClick={async () => {
                            await onApplyPreset(preset.id);
                            setLocalMessage(`Applied preset "${preset.name}".`);
                          }}
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      </div>
      {localMessage ? (
        <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/30 p-3 text-xs text-panelMuted" role="status" aria-live="polite">
          {localMessage}
        </div>
      ) : null}
    </section>
  );
}
