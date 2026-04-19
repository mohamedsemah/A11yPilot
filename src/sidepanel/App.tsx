import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { motion } from "framer-motion";
import { AssistantPanel } from "./components/assistant/AssistantPanel";
import { TokenControls } from "./components/customize/TokenControls";
import { RulesAndPresets } from "./components/customize/RulesAndPresets";
import { ProfileCards } from "./components/home/ProfileCards";
import { useAppStore } from "./state/store";

const customizeTabs = [
  { id: "text", label: "Text", hint: "Typography and readability controls." },
  { id: "layout", label: "Layout", hint: "Chunking and clutter reduction controls." },
  { id: "color", label: "Color", hint: "Contrast and low-stimulus controls." },
  { id: "motion", label: "Motion", hint: "Animation and motion reduction controls." },
  { id: "focus", label: "Focus", hint: "Focus and target size controls." },
  { id: "assistant", label: "Assistant", hint: "Guided proposal workflow with preview." },
  { id: "rules", label: "Rules & Presets", hint: "Save and reuse accessibility setups." }
] as const;

export default function App() {
  const [panelTheme, setPanelTheme] = useState<"dark" | "light">("dark");
  const {
    loading,
    error,
    view,
    customizeTab,
    state,
    siteRules,
    presets,
    latestPlan,
    latestValidation,
    aiPending,
    chatHardFail,
    actionPending,
    actionFeedback,
    initialize,
    clearFeedback,
    setView,
    setCustomizeTab,
    applyProfile,
    applyPreset,
    updateTokens,
    previewActions,
    clearPreview,
    applyPreview,
    undo,
    redo,
    reset,
    chatRequest,
    saveSiteRule,
    savePreset,
    setProviderMode,
    markSatisfied,
    exportLogs
  } = useAppStore();

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem("aw:panel-theme");
    if (storedTheme === "light" || storedTheme === "dark") {
      setPanelTheme(storedTheme);
      document.documentElement.setAttribute("data-theme", storedTheme);
      return;
    }
    document.documentElement.setAttribute("data-theme", "dark");
  }, []);

  const togglePanelTheme = () => {
    const nextTheme = panelTheme === "dark" ? "light" : "dark";
    setPanelTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    window.localStorage.setItem("aw:panel-theme", nextTheme);
  };

  const recentChanges = useMemo(() => state?.patches.slice().reverse().slice(0, 4) ?? [], [state]);
  const latestPatchDiagnostics = useMemo(() => {
    const counters = state?.lastExecutionDiagnostics?.counters;
    if (!counters) {
      return {
        totalSkipped: 0,
        selectorNotFound: 0,
        sensitiveBlocked: 0,
        matchCapReached: 0,
        replayPending: false
      };
    }
    return {
      totalSkipped: state?.patches[state.historyIndex]?.skipped.length ?? 0,
      selectorNotFound: counters.selectorNotFound,
      sensitiveBlocked: counters.sensitiveBlocked,
      matchCapReached: counters.matchCapReached,
      replayPending: Boolean(state?.lastExecutionDiagnostics?.replay?.pending)
    };
  }, [state]);

  if (loading || !state) {
    return (
      <div className="p-5 text-sm text-panelMuted" role="status" aria-live="polite">
        Loading A11yPilot...
      </div>
    );
  }

  const selectedTabMeta = customizeTabs.find((tab) => tab.id === customizeTab);
  const tabIndex = customizeTabs.findIndex((tab) => tab.id === customizeTab);

  const handleCustomizeTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    if (event.key === "Home") {
      setCustomizeTab(customizeTabs[0].id);
      return;
    }
    if (event.key === "End") {
      setCustomizeTab(customizeTabs[customizeTabs.length - 1].id);
      return;
    }
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (tabIndex + delta + customizeTabs.length) % customizeTabs.length;
    setCustomizeTab(customizeTabs[nextIndex].id);
  };

  return (
    <div className="aw-scroll min-h-screen space-y-4 overflow-y-auto p-4" aria-busy={Boolean(actionPending || aiPending)}>
      <header className="rounded-[32px] border border-panelBorder bg-panelCard/95 p-5 shadow-soft">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="inline-flex rounded-full border border-panelBorder/80 bg-panelBg/35 px-3 py-1 text-[11px] uppercase tracking-[0.2em] text-panelAccent">
              UIST Demo Build
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={panelTheme === "light"}
              aria-label="Toggle light and dark panel theme"
              onClick={togglePanelTheme}
              className="inline-flex items-center gap-2 rounded-full border border-panelBorder bg-panelBg/25 px-3 py-1.5 text-xs text-panelText"
            >
              <span className="text-panelMuted">{panelTheme === "dark" ? "Dark" : "Light"}</span>
              <span className="relative inline-flex h-5 w-9 items-center rounded-full bg-panelBorder/80">
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-panelAccent transition ${panelTheme === "light" ? "translate-x-4" : "translate-x-0.5"}`}
                />
              </span>
            </button>
          </div>

          <div>
            <h1 className="text-[1.4rem] font-semibold leading-tight text-panelText">A11yPilot</h1>
            <p className="mt-2 max-w-[45ch] text-sm leading-6 text-panelMuted" id="app-summary">
              Personalized accessibility controls for the current website. Start with a profile, adjust controls, then preview and apply assistant suggestions as needed.
            </p>
          </div>

          <div className="flex flex-wrap gap-2" aria-label="Current session status">
            <StatusChip label={state.domain || "No active site"} accent />
            <StatusChip label={state.activeProfile ? `Profile ${state.activeProfile}` : "No profile selected"} />
            <StatusChip label={state.resolvedSiteRuleId ? "Site rule active" : "No site rule"} />
            <StatusChip label={state.previewActions.length ? `${state.previewActions.length} preview change(s)` : "No preview"} />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2" role="toolbar" aria-label="Global actions">
          <ToolbarButton active={view === "home"} onClick={() => setView("home")} label="Overview" />
          <ToolbarButton active={view === "customize"} onClick={() => setView("customize")} label="Customize" />
          <ToolbarButton onClick={() => void undo()} label="Undo" />
          <ToolbarButton onClick={() => void redo()} label="Redo" />
          <ToolbarButton
            onClick={() => {
              if (window.confirm("Reset all applied and preview changes for this page?")) {
                void reset();
              }
            }}
            label="Reset Page"
            danger
          />
          <ToolbarButton onClick={() => void markSatisfied()} label="Mark Satisfactory" success />
          <ToolbarButton
            onClick={async () => {
              const payload = await exportLogs();
              await navigator.clipboard.writeText(payload);
            }}
            label="Copy Logs"
          />
        </div>
      </header>

      {(actionPending || actionFeedback || error) && (
        <section
          className="rounded-2xl border border-panelBorder bg-panelCard/90 p-3"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              {actionPending ? <p className="text-sm text-panelAccent">Working: {actionPending}</p> : null}
              {actionFeedback ? <p className={feedbackClass(actionFeedback.tone)}>{actionFeedback.message}</p> : null}
              {error ? <p className="text-sm text-panelDanger">{error}</p> : null}
            </div>
            {actionFeedback ? (
              <button
                type="button"
                className="rounded-full border border-panelBorder px-3 py-1 text-xs text-panelMuted"
                onClick={clearFeedback}
              >
                Dismiss
              </button>
            ) : null}
          </div>
        </section>
      )}

      {view === "home" ? (
        <motion.div layout className="space-y-4">
          <ProfileCards
            activeProfile={state.activeProfile}
            onApply={(profile) => void applyProfile(profile)}
            onCustomize={(profile) => {
              void applyProfile(profile);
              setView("customize");
                setCustomizeTab("text");
            }}
          />

          <section className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="rounded-[28px] border border-panelBorder bg-panelCard/95 p-5 shadow-soft">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-panelText">Recent Patch History</p>
                  <p className="mt-1 text-xs leading-5 text-panelMuted">Committed patches from the current tab session. Undo and redo replay this history rather than mutating tokens blindly.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setView("customize");
                    setCustomizeTab("rules");
                  }}
                  className="rounded-full border border-panelBorder px-4 py-2 text-xs font-semibold text-panelText"
                >
                  Save As Rule Or Preset
                </button>
              </div>

              <div className="mt-4 space-y-2">
                {recentChanges.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-panelBorder/80 p-4 text-xs leading-5 text-panelMuted">No committed changes yet.</p>
                ) : (
                  recentChanges.map((patch) => (
                    <div key={patch.id} className="rounded-2xl border border-panelBorder/70 bg-panelBg/30 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-panelText">{patch.label}</p>
                          <p className="mt-1 text-[11px] leading-5 text-panelMuted">
                            {patch.source} / {new Date(patch.timestamp).toLocaleTimeString()}
                          </p>
                        </div>
                        <span className="rounded-full border border-panelBorder/70 px-2 py-1 text-[10px] uppercase tracking-[0.16em] text-panelMuted">
                          {patch.actions.length} action(s)
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-[28px] border border-panelBorder bg-panelCard/95 p-5 shadow-soft">
              <p className="text-base font-semibold text-panelText">Current Page Snapshot</p>
              <div className="mt-4 grid gap-3">
                <SnapshotRow label="Domain" value={state.domain || "No domain detected"} />
                <SnapshotRow label="Active profile" value={state.activeProfile ?? "None"} />
                <SnapshotRow label="Committed actions" value={String(state.appliedActions.length)} />
                <SnapshotRow label="Preview actions" value={String(state.previewActions.length)} />
                <SnapshotRow label="Resolved site rule" value={state.resolvedSiteRuleId ?? "None"} />
                <SnapshotRow label="Saved presets" value={String(presets.length)} />
                <SnapshotRow label="Saved site rules" value={String(siteRules.length)} />
                <SnapshotRow label="Skipped this patch" value={String(latestPatchDiagnostics.totalSkipped)} />
              </div>
            </div>
          </section>
        </motion.div>
      ) : (
        <motion.div layout className="space-y-4" id="customize-content">
          <section className="rounded-[28px] border border-panelBorder bg-panelCard/95 p-4 shadow-soft">
            <h2 className="text-base font-semibold text-panelText">Customization Workspace</h2>
            <p className="mt-1 text-xs leading-5 text-panelMuted">
              Work left to right: pick a section, adjust or preview changes, then apply and save when satisfied.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <QuickActionButton label="Reading Boost" detail="Larger text and calmer line spacing" onClick={() => void applyProfile("dyslexia")} />
              <QuickActionButton label="Calmer Page" detail="Reduce movement and visual intensity" onClick={() => void applyProfile("sensorySensitivity")} />
              <QuickActionButton
                label="Save Current Setup"
                detail="Open rules and presets section"
                onClick={() => setCustomizeTab("rules")}
              />
            </div>
          </section>

          <nav
            className="rounded-[28px] border border-panelBorder bg-panelCard/95 p-3 shadow-soft"
            role="tablist"
            aria-label="Customization sections"
          >
            <div className="flex flex-wrap gap-2">
              {customizeTabs.map((tab) => (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  onClick={() => setCustomizeTab(tab.id)}
                  onKeyDown={handleCustomizeTabKeyDown}
                  role="tab"
                  aria-selected={customizeTab === tab.id}
                  aria-controls={`tabpanel-${tab.id}`}
                  className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                    customizeTab === tab.id ? "bg-panelAccent text-slate-950" : "border border-panelBorder text-panelMuted hover:text-panelText"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-panelMuted">{selectedTabMeta?.hint}</p>
          </nav>

          {(customizeTab === "text" ||
            customizeTab === "layout" ||
            customizeTab === "color" ||
            customizeTab === "motion" ||
            customizeTab === "focus") && (
            <div role="tabpanel" id={`tabpanel-${customizeTab}`} aria-labelledby={`tab-${customizeTab}`}>
              <TokenControls
                tokens={state.tokens}
                tab={customizeTab}
                onChange={async (tokens) => {
                  await updateTokens(tokens);
                }}
              />
            </div>
          )}

          {customizeTab === "assistant" && (
            <div role="tabpanel" id="tabpanel-assistant" aria-labelledby="tab-assistant">
              <AssistantPanel
                conversation={state.conversation}
                providerMode={state.providerMode}
                providerStatus={state.providerStatus}
                latestPlan={latestPlan}
                latestValidation={latestValidation}
                pending={aiPending}
                hardFailMessage={chatHardFail}
                appliedActions={state.appliedActions}
                previewActions={state.previewActions}
                patches={state.patches}
                onSend={chatRequest}
                onPreview={previewActions}
                onApplyPreview={applyPreview}
                onRejectPreview={async () => {
                  await clearPreview();
                }}
                onUndo={undo}
                onSetProviderMode={setProviderMode}
              />
            </div>
          )}

          {customizeTab === "rules" && (
            <div role="tabpanel" id="tabpanel-rules" aria-labelledby="tab-rules">
              <RulesAndPresets
                state={state}
                siteRules={siteRules}
                presets={presets}
                onSaveSiteRule={saveSiteRule}
                onSavePreset={savePreset}
                onApplyPreset={applyPreset}
              />
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}

function StatusChip({ label, accent = false }: { label: string; accent?: boolean }) {
  return (
    <span
      className={`rounded-full border px-3 py-1.5 text-xs ${accent ? "border-panelAccent/45 bg-panelAccent/10 text-panelAccent" : "border-panelBorder/80 bg-panelBg/30 text-panelMuted"}`}
    >
      {label}
    </span>
  );
}

function ToolbarButton({
  label,
  onClick,
  active = false,
  danger = false,
  success = false
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  success?: boolean;
}) {
  const className = active
    ? "bg-panelAccent text-slate-950"
    : danger
    ? "border border-panelWarn/45 bg-panelWarn/10 text-panelWarn"
    : success
    ? "border border-panelGood/40 bg-panelGood/10 text-panelGood"
    : "border border-panelBorder text-panelMuted";

  return (
    <button type="button" onClick={onClick} className={`rounded-full px-4 py-2 text-xs font-semibold transition ${className}`}>
      {label}
    </button>
  );
}

function SnapshotRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-panelBorder/70 bg-panelBg/30 px-3 py-2.5">
      <span className="text-xs text-panelMuted">{label}</span>
      <span className="max-w-[60%] truncate text-sm font-medium text-panelText">{value}</span>
    </div>
  );
}

function feedbackClass(tone: "info" | "success" | "warning" | "error") {
  if (tone === "success") return "text-sm text-panelGood";
  if (tone === "warning") return "text-sm text-panelWarn";
  if (tone === "error") return "text-sm text-panelDanger";
  return "text-sm text-panelMuted";
}

function QuickActionButton({ label, detail, onClick }: { label: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-3 text-left transition hover:border-panelAccent/40"
    >
      <p className="text-sm font-medium text-panelText">{label}</p>
      <p className="mt-1 text-xs leading-5 text-panelMuted">{detail}</p>
    </button>
  );
}
