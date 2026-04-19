import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import type {
  ActionProposal,
  ActionValidationResult,
  AgentPlan,
  AppliedPatch,
  ConversationTurn,
  ProviderMode,
  ProviderStatus
} from "@/shared/schemas";
import { describeAction, labelForProviderMode } from "@/shared/utils";

type Props = {
  conversation: ConversationTurn[];
  providerMode: ProviderMode;
  providerStatus: ProviderStatus;
  latestPlan: AgentPlan | null;
  latestValidation: ActionValidationResult | null;
  pending: boolean;
  hardFailMessage: string | null;
  appliedActions: ActionProposal[];
  previewActions: ActionProposal[];
  patches: AppliedPatch[];
  onSend: (text: string) => Promise<void>;
  onPreview: (actions: ActionProposal[]) => Promise<void>;
  onApplyPreview: () => Promise<void>;
  onRejectPreview: () => Promise<void>;
  onUndo: () => Promise<void>;
  onSetProviderMode: (mode: ProviderMode) => Promise<void>;
};

const EXAMPLE_PROMPTS = [
  "Reduce distractions but keep the article structure visible.",
  "Increase contrast without making the page feel harsh.",
  "Show a calmer summary first, then let me read section by section.",
  "Make links and headings easier to scan."
];

const PROVIDER_OPTIONS: Array<{
  mode: ProviderMode;
  label: string;
  detail: string;
}> = [
  {
    mode: "deterministic",
    label: "Controls Only",
    detail: "Disable AI planning and use direct controls only."
  },
  {
    mode: "cloud",
    label: "Cloud Assistant",
    detail: "Use the structured assistant route with validation and preview."
  }
];

export function AssistantPanel({
  conversation,
  providerMode,
  providerStatus,
  latestPlan,
  latestValidation,
  pending,
  hardFailMessage,
  appliedActions,
  previewActions,
  patches,
  onSend,
  onPreview,
  onApplyPreview,
  onRejectPreview,
  onUndo,
  onSetProviderMode
}: Props) {
  const [text, setText] = useState("");
  const [selectedActionIds, setSelectedActionIds] = useState<string[]>([]);
  const latestActions = latestPlan?.mergedProposal ?? [];
  const confidence = latestPlan?.confidence ?? 0;
  const validationStatus = latestValidation?.status ?? "approved";
  const uncertainty = latestValidation?.uncertainty ?? 0;
  const reviewNotes = latestPlan?.safetyNotes.length
    ? latestPlan.safetyNotes
    : latestValidation?.summary
    ? [latestValidation.summary]
    : [];

  const aiPatches = useMemo(() => patches.filter((patch) => patch.source === "ai").slice().reverse().slice(0, 4), [patches]);

  useEffect(() => {
    setSelectedActionIds(latestActions.map((action) => action.id));
  }, [latestActions]);

  const selectedActions = latestActions.filter((action) => selectedActionIds.includes(action.id));

  return (
    <section className="space-y-4 rounded-[28px] border border-panelBorder bg-panelCard/95 p-5 shadow-soft">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex rounded-full border border-panelBorder/80 bg-panelBg/25 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-panelAccent">
            Assisted Personalization
          </div>
          <div>
            <h3 className="text-base font-semibold text-panelText">A11yPilot Assistant</h3>
            <p className="mt-1 max-w-[38ch] text-xs leading-5 text-panelMuted">
              The assistant does not edit the page directly. It prepares a typed proposal, runs safety checks, and lets you preview only the parts you want.
            </p>
          </div>
        </div>

        <div className="w-full max-w-[13rem] rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-3 text-[11px]">
          <p className="font-medium text-panelText">{providerStatus.label}</p>
          <p className="mt-1 leading-5 text-panelMuted">{providerStatus.reason}</p>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        {PROVIDER_OPTIONS.map((option) => {
          const active = providerMode === option.mode;
          return (
            <button
              key={option.mode}
              type="button"
              onClick={() => void onSetProviderMode(option.mode)}
              aria-pressed={active}
              className={`rounded-2xl border p-3 text-left transition ${
                active
                  ? "border-panelAccent/70 bg-panelAccent/12 text-panelText"
                  : "border-panelBorder/80 bg-panelBg/20 text-panelMuted hover:border-panelAccent/40 hover:text-panelText"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{option.label}</span>
                {active ? <span className="rounded-full bg-panelAccent/20 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-panelAccent">Active</span> : null}
              </div>
              <p className="mt-2 text-[11px] leading-5">{option.detail}</p>
            </button>
          );
        })}
      </div>

      {hardFailMessage ? (
        <div className="rounded-2xl border border-panelDanger/60 bg-panelDanger/10 p-3 text-xs leading-5 text-panelDanger" role="alert">
          {hardFailMessage}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-3 rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4" role="region" aria-labelledby="assistant-conversation-title">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-panelText" id="assistant-conversation-title">
                1) Describe your accessibility goal
              </p>
              <p className="mt-1 text-[11px] leading-5 text-panelMuted">
                Ask for a specific accessibility refinement. The assistant will answer with a bounded proposal instead of making changes immediately.
              </p>
            </div>
            <span className="rounded-full border border-panelBorder/80 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-panelMuted">
              {labelForProviderMode(providerMode)}
            </span>
          </div>

          <div className="aw-scroll max-h-56 overflow-y-auto rounded-2xl border border-panelBorder/80 bg-panelBg/35 p-3" aria-live="polite" aria-busy={pending}>
            {conversation.length === 0 ? (
              <p className="text-xs leading-5 text-panelMuted">No assistant turns yet. Start with a request below and the assistant will prepare a safe preview plan.</p>
            ) : (
              <ol className="space-y-2">
                {conversation.map((turn) => (
                  <li
                    key={turn.id}
                    className={`rounded-2xl px-3 py-2.5 text-xs leading-5 ${
                      turn.role === "user"
                        ? "bg-panelAccent/15 text-panelText"
                        : turn.role === "system"
                        ? "border border-panelWarn/40 bg-panelWarn/10 text-panelWarn"
                        : "border border-panelBorder/70 bg-panelBg/40 text-panelText"
                    }`}
                  >
                    <div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-panelMuted">{turn.role}</div>
                    {turn.text}
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="rounded-full border border-panelBorder/80 px-3 py-1.5 text-[11px] text-panelMuted hover:border-panelAccent/40 hover:text-panelText disabled:opacity-50"
                onClick={async () => {
                  setText(prompt);
                  await onSend(prompt);
                  setText("");
                }}
                disabled={pending || !providerStatus.available}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label htmlFor="assistant-request-input" className="text-[11px] uppercase tracking-[0.18em] text-panelMuted">
              Describe The Change
            </label>
            <textarea
              id="assistant-request-input"
              value={text}
              onChange={(event) => setText(event.currentTarget.value)}
              placeholder="Example: keep the article visible, soften sidebars, and help me read one section at a time."
              className="min-h-24 w-full rounded-2xl border border-panelBorder bg-panelBg/35 px-3 py-3 text-sm text-panelText outline-none focus:border-panelAccent"
              disabled={pending}
              aria-label="Accessibility assistant input"
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] leading-5 text-panelMuted">
                The assistant uses the current profile, recent conversation, and a structured page map. It never generates arbitrary code.
              </p>
              <button
                type="button"
                disabled={!text.trim() || !providerStatus.available || pending}
                onClick={async () => {
                  await onSend(text.trim());
                  setText("");
                }}
                className="rounded-full bg-panelAccent px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
              >
                {pending ? "Preparing..." : "Prepare Safe Preview"}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4" role="region" aria-labelledby="assistant-review-title">
          <div>
            <p className="text-sm font-medium text-panelText" id="assistant-review-title">
              2) Review and preview the proposal
            </p>
            <p className="mt-1 text-[11px] leading-5 text-panelMuted">
              Review what the assistant understood, what safety checks ran, and which reversible changes are selected for preview.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <StatPill label="Confidence" value={`${(confidence * 100).toFixed(0)}%`} tone="accent" />
            <StatPill label="Validation" value={validationStatus} tone={validationTone(validationStatus)} />
            <StatPill label="Uncertainty" value={`${(uncertainty * 100).toFixed(0)}%`} tone="muted" />
          </div>

          <div className="rounded-2xl border border-panelBorder/70 bg-panelBg/35 p-3">
            <p className="text-[11px] uppercase tracking-[0.18em] text-panelMuted">What I Heard</p>
            <p className="mt-2 text-sm leading-6 text-panelText">
              {latestPlan?.requestSummary ?? "No proposal yet. Ask for a refinement and the assistant will summarize the request before suggesting changes."}
            </p>
          </div>

          <div className="rounded-2xl border border-panelBorder/70 bg-panelBg/35 p-3">
            <p className="text-[11px] uppercase tracking-[0.18em] text-panelMuted">Safety Review</p>
            <div className="mt-2 space-y-2 text-xs leading-5 text-panelMuted">
              {reviewNotes.length > 0 ? reviewNotes.map((note) => <p key={note}>{note}</p>) : <p>No review notes yet.</p>}
            </div>
          </div>

          {latestPlan?.comparisonSummary.length ? (
            <div className="rounded-2xl border border-panelBorder/70 bg-panelBg/35 p-3">
              <p className="text-[11px] uppercase tracking-[0.18em] text-panelMuted">Expected Effect</p>
              <div className="mt-2 space-y-2 text-xs leading-5 text-panelText">
                {latestPlan.comparisonSummary.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
          ) : null}

          {(latestActions.length > 0 || previewActions.length > 0) ? (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              {latestActions.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.18em] text-panelMuted">Selectable Changes</p>
                  <ul className="space-y-2">
                    {latestActions.map((action) => {
                      const selected = selectedActionIds.includes(action.id);
                      return (
                        <li key={action.id} className={`block rounded-2xl border p-3 transition ${selected ? "border-panelAccent/60 bg-panelAccent/10" : "border-panelBorder/80 bg-panelBg/30"}`}>
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={selected}
                              aria-labelledby={`proposal-${action.id}`}
                              onChange={(event) => {
                                setSelectedActionIds((current) =>
                                  event.currentTarget.checked ? [...current, action.id] : current.filter((id) => id !== action.id)
                                );
                              }}
                              className="mt-1"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-3">
                                <p className="text-sm font-medium text-panelText" id={`proposal-${action.id}`}>
                                  {describeAction(action)}
                                </p>
                                <span className={`rounded-full px-2 py-1 text-[10px] uppercase tracking-[0.16em] ${riskBadgeClass(action.risk)}`}>
                                  {action.risk} risk
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-5 text-panelMuted">{action.rationale}</p>
                              <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-panelMuted">
                                <span>confidence {(action.confidence * 100).toFixed(0)}%</span>
                                <span>{action.affectedSelectors.length ? `targets ${action.affectedSelectors.slice(0, 2).join(", ")}` : "page-level change"}</span>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {latestValidation?.issues.length ? (
                <div className="rounded-2xl border border-panelWarn/40 bg-panelWarn/10 p-3 text-xs leading-5 text-panelWarn">
                  {latestValidation.issues.map((issue) => `[${issue.severity}] ${issue.message}`).join("  ")}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void onPreview(selectedActions)}
                  disabled={!selectedActions.length}
                  className="rounded-full bg-panelAccent px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
                >
                  Preview Selected Changes
                </button>
                <button
                  type="button"
                  onClick={() => void onApplyPreview()}
                  disabled={!previewActions.length}
                  className="rounded-full bg-panelGood px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
                >
                  Apply Preview To Page
                </button>
                <button
                  type="button"
                  onClick={() => void onRejectPreview()}
                  disabled={!previewActions.length && !latestActions.length}
                  className="rounded-full border border-panelBorder px-4 py-2 text-xs text-panelMuted disabled:opacity-50"
                >
                  Clear Proposal
                </button>
                <button type="button" onClick={() => void onUndo()} className="rounded-full border border-panelBorder px-4 py-2 text-xs text-panelMuted">
                  Undo Last Patch
                </button>
              </div>
            </motion.div>
          ) : (
            <div className="rounded-2xl border border-dashed border-panelBorder/80 bg-panelBg/25 p-4 text-xs leading-5 text-panelMuted">
              No assistant proposal is active. Once you send a request, this panel will show the interpreted request, safety notes, and selectable preview actions.
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4">
          <p className="text-sm font-medium text-panelText">Live Adaptation</p>
          <p className="mt-1 text-[11px] leading-5 text-panelMuted">Committed assistant actions remain reversible through undo and reset.</p>
          {appliedActions.length === 0 ? (
            <p className="mt-3 text-xs text-panelMuted">No committed assistant actions yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs leading-5 text-panelText">
              {appliedActions.slice(-6).map((action) => (
                <li key={action.id} className="rounded-xl border border-panelBorder/70 bg-panelBg/30 px-3 py-2">
                  {describeAction(action)}
                </li>
              ))}
            </ul>
          )}
          {previewActions.length ? <p className="mt-3 text-xs text-panelAccent">{previewActions.length} preview change(s) are currently rendered on the page.</p> : null}
        </div>

        <div className="rounded-2xl border border-panelBorder/80 bg-panelBg/25 p-4">
          <p className="text-sm font-medium text-panelText">Recent Assistant Applies</p>
          <p className="mt-1 text-[11px] leading-5 text-panelMuted">Recent committed assistant patches for this tab session.</p>
          {aiPatches.length === 0 ? (
            <p className="mt-3 text-xs text-panelMuted">No assistant-applied patches yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs leading-5 text-panelText">
              {aiPatches.map((patch) => (
                <li key={patch.id} className="rounded-xl border border-panelBorder/70 bg-panelBg/30 px-3 py-2">
                  <div className="font-medium">{patch.label}</div>
                  <div className="text-panelMuted">{new Date(patch.timestamp).toLocaleTimeString()}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function StatPill({ label, value, tone }: { label: string; value: string; tone: "accent" | "good" | "warn" | "bad" | "muted" }) {
  return (
    <div className={`rounded-2xl border px-3 py-2 ${statToneClass(tone)}`}>
      <div className="text-[10px] uppercase tracking-[0.18em]">{label}</div>
      <div className="mt-1 text-sm font-semibold">{value}</div>
    </div>
  );
}

const validationTone = (status: ActionValidationResult["status"]): "good" | "warn" | "bad" =>
  status === "approved" ? "good" : status === "revised" ? "warn" : "bad";

const statToneClass = (tone: "accent" | "good" | "warn" | "bad" | "muted"): string => {
  switch (tone) {
    case "accent":
      return "border-panelAccent/40 bg-panelAccent/10 text-panelAccent";
    case "good":
      return "border-panelGood/35 bg-panelGood/10 text-panelGood";
    case "warn":
      return "border-panelWarn/40 bg-panelWarn/10 text-panelWarn";
    case "bad":
      return "border-panelDanger/40 bg-panelDanger/10 text-panelDanger";
    default:
      return "border-panelBorder/70 bg-panelBg/30 text-panelMuted";
  }
};

const riskBadgeClass = (risk: ActionProposal["risk"]): string => {
  switch (risk) {
    case "low":
      return "bg-panelGood/15 text-panelGood";
    case "medium":
      return "bg-panelWarn/10 text-panelWarn";
    case "high":
      return "bg-panelDanger/10 text-panelDanger";
    default:
      return "bg-panelBg/40 text-panelMuted";
  }
};
