import { create } from "zustand";
import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import type {
  ActionProposal,
  ActionValidationResult,
  AccessibilityTokens,
  AgentPlan,
  ExtensionTabState,
  ProfileType,
  ProviderMode,
  SavedPreset,
  SiteRule
} from "@/shared/schemas";
import { DEFAULT_TOKENS } from "@/shared/schemas";
import { ExtensionStorage } from "@/shared/storage";
import { sendBackgroundMessage } from "./api";

type ViewName = "home" | "customize";
type CustomizeTab = "text" | "layout" | "color" | "motion" | "focus" | "assistant" | "rules";
type FeedbackTone = "info" | "success" | "warning" | "error";

type ActionFeedback = {
  tone: FeedbackTone;
  message: string;
};

type AppStore = {
  loading: boolean;
  error: string | null;
  actionPending: string | null;
  actionFeedback: ActionFeedback | null;
  tabId: number | null;
  view: ViewName;
  customizeTab: CustomizeTab;
  state: ExtensionTabState | null;
  siteRules: SiteRule[];
  presets: SavedPreset[];
  latestPlan: AgentPlan | null;
  latestValidation: ActionValidationResult | null;
  aiPending: boolean;
  chatHardFail: string | null;
  clearFeedback: () => void;
  initialize: () => Promise<void>;
  refresh: () => Promise<void>;
  setView: (view: ViewName) => void;
  setCustomizeTab: (tab: CustomizeTab) => void;
  applyProfile: (profile: ProfileType) => Promise<void>;
  applyPreset: (presetId: string) => Promise<void>;
  updateTokens: (tokens: AccessibilityTokens) => Promise<void>;
  previewActions: (actions: ActionProposal[]) => Promise<void>;
  clearPreview: () => Promise<void>;
  applyPreview: () => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  reset: () => Promise<void>;
  chatRequest: (text: string) => Promise<void>;
  saveSiteRule: (rule: SiteRule) => Promise<void>;
  savePreset: (preset: SavedPreset) => Promise<void>;
  setProviderMode: (mode: ProviderMode) => Promise<void>;
  markSatisfied: () => Promise<void>;
  exportLogs: () => Promise<string>;
};

const ensureActiveTab = async (): Promise<number> => {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!activeTab?.id) throw new Error("No active tab available.");
  return activeTab.id;
};

const readTabState = async (tabId: number): Promise<ExtensionTabState> => {
  const result = await sendBackgroundMessage({ kind: "aw:get-tab-state", tabId });
  if (result.kind !== "aw:tab-state") {
    throw new Error(result.kind === "aw:error" ? result.message : "Unable to read tab state.");
  }
  return result.state;
};

const runtimeLogger = new RuntimeLogger("sidepanel/store", new ExtensionStorage(), { persist: true });

const applyTabStateResult = (
  set: (partial: Partial<AppStore>) => void,
  result: Awaited<ReturnType<typeof sendBackgroundMessage>>,
  extras: Partial<AppStore> = {},
  actionLabel?: string
): boolean => {
  if (result.kind === "aw:tab-state") {
    set({
      state: result.state,
      error: null,
      actionFeedback: actionLabel ? { tone: "success", message: actionLabel } : null,
      ...extras
    });
    return true;
  }

  if (result.kind === "aw:error") {
    set({
      error: result.message,
      actionFeedback: { tone: "error", message: result.message },
      ...extras
    });
  }
  return false;
};

const tokensEqual = (left: AccessibilityTokens, right: AccessibilityTokens): boolean =>
  Object.keys(left).every((key) => left[key as keyof AccessibilityTokens] === right[key as keyof AccessibilityTokens]);

export const useAppStore = create<AppStore>((set, get) => {
  let latestTokenUpdateSeq = 0;
  let queuedTokenUpdate: { tokens: AccessibilityTokens; seq: number } | null = null;
  let tokenUpdateInFlight = false;

  const invalidatePendingTokenSync = () => {
    latestTokenUpdateSeq += 1;
    queuedTokenUpdate = null;
  };

  const flushQueuedTokenUpdate = async (): Promise<void> => {
    if (tokenUpdateInFlight || !queuedTokenUpdate) {
      return;
    }

    const tabId = get().tabId;
    if (!tabId) {
      queuedTokenUpdate = null;
      return;
    }

    const pending = queuedTokenUpdate;
    queuedTokenUpdate = null;
    tokenUpdateInFlight = true;
    runtimeLogger.debug("update-tokens-flush", { tabId, seq: pending.seq });

    try {
      const result = await sendBackgroundMessage({
        kind: "aw:update-tokens",
        tabId,
        source: "manual",
        tokens: pending.tokens
      });

      if (pending.seq === latestTokenUpdateSeq) {
        applyTabStateResult(set, result);
        return;
      }

      runtimeLogger.debug("update-tokens-response-stale", {
        tabId,
        responseSeq: pending.seq,
        latestSeq: latestTokenUpdateSeq
      });
    } finally {
      tokenUpdateInFlight = false;
      if (queuedTokenUpdate) {
        void flushQueuedTokenUpdate();
      }
    }
  };

  return {
  loading: false,
  error: null,
  actionPending: null,
  actionFeedback: null,
  tabId: null,
  view: "home",
  customizeTab: "text",
  state: null,
  siteRules: [],
  presets: [],
  latestPlan: null,
  latestValidation: null,
  aiPending: false,
  chatHardFail: null,
  clearFeedback: () => set({ actionFeedback: null }),

  initialize: async () => {
    set({ loading: true, error: null, actionPending: "Preparing side panel..." });
    runtimeLogger.info("initialize-started");
    try {
      const tabId = await ensureActiveTab();
      const [state, siteRulesResult, presetsResult] = await Promise.all([
        readTabState(tabId),
        sendBackgroundMessage({ kind: "aw:list-site-rules" }),
        sendBackgroundMessage({ kind: "aw:list-presets" })
      ]);

      set({
        tabId,
        state,
        siteRules: siteRulesResult.kind === "aw:site-rules" ? siteRulesResult.rules : [],
        presets: presetsResult.kind === "aw:presets" ? presetsResult.presets : [],
        loading: false,
        actionPending: null,
        actionFeedback: {
          tone: "info",
          message: "Panel ready. Choose a profile or continue customizing."
        }
      });
      runtimeLogger.info("initialize-finished", {
        tabId,
        siteRuleCount: siteRulesResult.kind === "aw:site-rules" ? siteRulesResult.rules.length : 0,
        presetCount: presetsResult.kind === "aw:presets" ? presetsResult.presets.length : 0
      });
    } catch (error) {
      runtimeLogger.error("initialize-failed", { error });
      set({
        loading: false,
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to initialize.",
        actionFeedback: { tone: "error", message: "Failed to initialize the side panel." }
      });
    }
  },

  refresh: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    runtimeLogger.debug("refresh-started", { tabId });
    try {
      const state = await readTabState(tabId);
      set({ state, error: null });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : "Unable to refresh state.",
        actionFeedback: { tone: "error", message: "Could not refresh tab state." }
      });
    }
  },

  setView: (view) => set({ view }),
  setCustomizeTab: (customizeTab) => set({ customizeTab }),

  applyProfile: async (profile) => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("apply-profile", { tabId, profile });
    set({ actionPending: "Applying profile..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:apply-profile", tabId, profile });
      applyTabStateResult(
        set,
        result,
        { view: "customize", latestPlan: null, latestValidation: null, chatHardFail: null, actionPending: null },
        "Profile applied. You can now fine-tune in Customize."
      );
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to apply profile.",
        actionFeedback: { tone: "error", message: "Could not apply this profile." }
      });
    }
  },

  applyPreset: async (presetId) => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("apply-preset", { tabId, presetId });
    set({ actionPending: "Applying preset..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:apply-preset", tabId, presetId });
      applyTabStateResult(
        set,
        result,
        { latestPlan: null, latestValidation: null, chatHardFail: null, actionPending: null },
        "Preset applied to the current page."
      );
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to apply preset.",
        actionFeedback: { tone: "error", message: "Could not apply preset." }
      });
    }
  },

  updateTokens: async (tokens) => {
    const tabId = get().tabId;
    const currentState = get().state;
    if (!tabId || !currentState) return;
    if (tokensEqual(currentState.tokens, tokens)) return;

    const seq = latestTokenUpdateSeq + 1;
    latestTokenUpdateSeq = seq;
    queuedTokenUpdate = { tokens, seq };
    set({
      state: {
        ...currentState,
        tokens
      },
      error: null,
      actionFeedback: { tone: "info", message: "Adjusting tokens..." }
    });
    runtimeLogger.debug("update-tokens-queued", { tabId, seq });
    void flushQueuedTokenUpdate();
  },

  previewActions: async (actions) => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("preview-actions", { tabId, actionCount: actions.length });
    set({ actionPending: "Rendering preview..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:preview-actions", tabId, actions });
      applyTabStateResult(set, result, { actionPending: null }, "Preview rendered. Review changes on the page.");
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to preview actions.",
        actionFeedback: { tone: "error", message: "Could not render preview." }
      });
    }
  },

  clearPreview: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("clear-preview", { tabId });
    set({ actionPending: "Clearing preview..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:clear-preview", tabId });
      applyTabStateResult(set, result, { actionPending: null }, "Preview cleared.");
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to clear preview.",
        actionFeedback: { tone: "error", message: "Could not clear preview." }
      });
    }
  },

  applyPreview: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("apply-preview", { tabId });
    set({ actionPending: "Applying preview..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:apply-preview", tabId });
      applyTabStateResult(
        set,
        result,
        { latestPlan: null, latestValidation: null, chatHardFail: null, actionPending: null },
        "Preview committed. Use Undo if needed."
      );
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to apply preview.",
        actionFeedback: { tone: "error", message: "Could not apply preview." }
      });
    }
  },

  undo: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("undo", { tabId });
    set({ actionPending: "Undoing last change..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:undo", tabId });
      applyTabStateResult(set, result, { actionPending: null }, "Last change undone.");
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to undo.",
        actionFeedback: { tone: "error", message: "Undo failed." }
      });
    }
  },

  redo: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("redo", { tabId });
    set({ actionPending: "Reapplying change..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:redo", tabId });
      applyTabStateResult(set, result, { actionPending: null }, "Change reapplied.");
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to redo.",
        actionFeedback: { tone: "error", message: "Redo failed." }
      });
    }
  },

  reset: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.warn("reset", { tabId });
    set({ actionPending: "Resetting page adaptation..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:reset", tabId });
      applyTabStateResult(
        set,
        result,
        { latestPlan: null, latestValidation: null, chatHardFail: null, actionPending: null },
        "Adaptation reset. You can start from profiles again."
      );
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to reset adaptation.",
        actionFeedback: { tone: "error", message: "Reset failed." }
      });
    }
  },

  chatRequest: async (text) => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();

    set({ aiPending: true, error: null, chatHardFail: null, actionPending: "Preparing assistant proposal..." });
    runtimeLogger.info("chat-request", { tabId, promptLength: text.length });
    const response = await sendBackgroundMessage({ kind: "aw:chat-request", tabId, text });
    if (response.kind === "aw:agent-plan") {
      runtimeLogger.info("chat-request-finished", {
        tabId,
        validationStatus: response.validation.status,
        proposalCount: response.plan.mergedProposal.length
      });
      set({
        latestPlan: response.plan,
        latestValidation: response.validation,
        chatHardFail: null,
        error: null,
        actionFeedback: { tone: "success", message: "Proposal ready. Review and preview selected changes." }
      });
    } else if (response.kind === "aw:error") {
      runtimeLogger.warn("chat-request-failed", { tabId, code: response.code, message: response.message });
      set({
        error: response.message,
        chatHardFail: response.message,
        actionFeedback: { tone: "error", message: response.message }
      });
    }
    set({ aiPending: false, actionPending: null });
    await get().refresh();
  },

  saveSiteRule: async (rule) => {
    runtimeLogger.info("save-site-rule", { domain: rule.domain, autoApply: rule.autoApply });
    set({ actionPending: "Saving site rule..." });
    try {
      await sendBackgroundMessage({ kind: "aw:save-site-rule", rule });
      const response = await sendBackgroundMessage({ kind: "aw:list-site-rules" });
      if (response.kind === "aw:site-rules") {
        set({
          siteRules: response.rules,
          actionPending: null,
          actionFeedback: { tone: "success", message: "Site rule saved." }
        });
      } else {
        set({ actionPending: null });
      }
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to save site rule.",
        actionFeedback: { tone: "error", message: "Could not save site rule." }
      });
    }
  },

  savePreset: async (preset) => {
    runtimeLogger.info("save-preset", { presetId: preset.id, name: preset.name });
    set({ actionPending: "Saving preset..." });
    try {
      await sendBackgroundMessage({ kind: "aw:save-preset", preset });
      const response = await sendBackgroundMessage({ kind: "aw:list-presets" });
      if (response.kind === "aw:presets") {
        set({
          presets: response.presets,
          actionPending: null,
          actionFeedback: { tone: "success", message: "Preset saved." }
        });
      } else {
        set({ actionPending: null });
      }
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to save preset.",
        actionFeedback: { tone: "error", message: "Could not save preset." }
      });
    }
  },

  setProviderMode: async (mode) => {
    invalidatePendingTokenSync();
    runtimeLogger.info("set-provider-mode", { mode });
    set({ actionPending: "Updating assistant mode..." });
    try {
      await sendBackgroundMessage({ kind: "aw:set-provider-mode", mode });
      await get().refresh();
      set({
        actionPending: null,
        actionFeedback: {
          tone: "success",
          message: mode === "cloud" ? "Cloud Assistant enabled for this session." : "Switched to controls-only mode."
        }
      });
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to update provider mode.",
        actionFeedback: { tone: "error", message: "Could not update assistant mode." }
      });
    }
  },

  markSatisfied: async () => {
    const tabId = get().tabId;
    if (!tabId) return;
    invalidatePendingTokenSync();
    runtimeLogger.info("mark-satisfied", { tabId });
    set({ actionPending: "Marking session satisfactory..." });
    try {
      const result = await sendBackgroundMessage({ kind: "aw:mark-session-satisfied", tabId });
      applyTabStateResult(set, result, { actionPending: null }, "Session marked satisfactory.");
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to mark session.",
        actionFeedback: { tone: "error", message: "Could not mark this session." }
      });
    }
  },

  exportLogs: async () => {
    runtimeLogger.info("export-logs");
    set({ actionPending: "Exporting logs..." });
    try {
      const response = await sendBackgroundMessage({ kind: "aw:export-instrumentation" });
      set({
        actionPending: null,
        actionFeedback: {
          tone: "success",
          message: "Logs exported. Paste them where needed."
        }
      });
      return response.kind === "aw:instrumentation-export" ? response.payload : "[]";
    } catch (error) {
      set({
        actionPending: null,
        error: error instanceof Error ? error.message : "Failed to export logs.",
        actionFeedback: { tone: "error", message: "Could not export logs." }
      });
      return "[]";
    }
  }
};
});

export const selectTokens = (state: ExtensionTabState | null): AccessibilityTokens =>
  state?.tokens ?? DEFAULT_TOKENS;
