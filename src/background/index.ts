import { InstrumentationLogger } from "@/instrumentation/logger";
import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import { RequestMessageSchema, ResponseMessageSchema, type ResponseMessage } from "@/shared/messages";
import { ConversationTurnSchema, PageMapSchema, type ExtensionTabState } from "@/shared/schemas";
import { domainFromUrl, uid } from "@/shared/utils";
import { AiOrchestrator, AiRouteError } from "./aiOrchestrator";
import { StateManager, type TabHydrationResult } from "./stateManager";
import { ExtensionStorage } from "@/shared/storage";

const storage = new ExtensionStorage();
const runtimeLogger = new RuntimeLogger("background", storage, { persist: true });
const stateManager = new StateManager(storage, runtimeLogger.child("state"));
const ai = new AiOrchestrator(runtimeLogger.child("ai"));
const logger = new InstrumentationLogger(storage);

const INJECTABLE_PROTOCOLS = ["http:", "https:"] as const;

const canInjectIntoTabUrl = (url?: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return INJECTABLE_PROTOCOLS.includes(parsed.protocol as (typeof INJECTABLE_PROTOCOLS)[number]);
  } catch {
    return false;
  }
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const respond = (message: ResponseMessage): ResponseMessage => message;

const tryInjectContentScript = async (tabId: number): Promise<boolean> => {
  const tab = await chrome.tabs.get(tabId);
  if (!canInjectIntoTabUrl(tab.url)) return false;
  try {
    runtimeLogger.info("content-script-injection-attempt", { tabId, url: tab.url });
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"]
    });
    runtimeLogger.info("content-script-injection-succeeded", { tabId });
    return true;
  } catch {
    runtimeLogger.warn("content-script-injection-failed", { tabId });
    return false;
  }
};

const sendToTab = async (tabId: number, payload: unknown): Promise<ResponseMessage> => {
  runtimeLogger.debug("tab-message-send", { tabId, kind: (payload as { kind?: string })?.kind ?? "unknown" });
  let raw: unknown;
  try {
    raw = await chrome.tabs.sendMessage(tabId, payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    runtimeLogger.warn("tab-message-send-failed", {
      tabId,
      kind: (payload as { kind?: string })?.kind ?? "unknown",
      error: message
    });
    if (!message.includes("Receiving end does not exist")) {
      return {
        kind: "aw:error",
        code: "TAB_UNREACHABLE",
        message: "The page runtime could not be reached."
      };
    }

    const reinjected = await tryInjectContentScript(tabId);
    if (!reinjected) {
      return {
        kind: "aw:error",
        code: "UNSUPPORTED_TAB",
        message: "This page cannot be adapted. Open a regular http(s) webpage."
      };
    }

    for (const delayMs of [120, 280, 540]) {
      await wait(delayMs);
      try {
        raw = await chrome.tabs.sendMessage(tabId, payload);
        runtimeLogger.info("tab-message-retry-succeeded", {
          tabId,
          kind: (payload as { kind?: string })?.kind ?? "unknown",
          delayMs
        });
        break;
      } catch {
        raw = undefined;
      }
    }
  }

  const parsed = ResponseMessageSchema.safeParse(raw);
  if (!parsed.success) {
    runtimeLogger.error("tab-message-invalid-response", {
      tabId,
      kind: (payload as { kind?: string })?.kind ?? "unknown"
    });
    return {
      kind: "aw:error",
      code: "INVALID_TAB_RESPONSE",
      message: "Received malformed response from the page runtime."
    };
  }

  runtimeLogger.debug("tab-message-response", {
    tabId,
    kind: parsed.data.kind
  });
  return parsed.data;
};

const refreshProviderStatus = async (state: ExtensionTabState): Promise<ExtensionTabState> => {
  const nextStatus = ai.getProviderStatus(state.providerMode);
  if (JSON.stringify(state.providerStatus) === JSON.stringify(nextStatus)) {
    return state;
  }
  runtimeLogger.info("provider-status-refresh", {
    tabId: state.tabId,
    mode: nextStatus.mode,
    available: nextStatus.available,
    reasonCode: nextStatus.reasonCode
  });
  return stateManager.setProviderStatus(state.tabId, nextStatus);
};

const getManagedState = async (tabId: number, url = ""): Promise<ExtensionTabState> => {
  const state = await stateManager.ensureTabState(tabId, url);
  return refreshProviderStatus(state);
};

const syncStateToTab = async (state: ExtensionTabState) => {
  runtimeLogger.debug("session-sync-started", {
    tabId: state.tabId,
    committedActionCount: state.appliedActions.length,
    previewActionCount: state.previewActions.length
  });
  const responseMessage = await sendToTab(state.tabId, {
    kind: "aw:sync-session-state",
    tabId: state.tabId,
    tokens: state.tokens,
    committedActions: state.appliedActions,
    previewActions: state.previewActions,
    pageMap: state.pageMap
  });

  if (responseMessage.kind === "aw:apply-report") {
    const nextState = await stateManager.applyExecutionReport(state.tabId, responseMessage.report);
    runtimeLogger.info("session-sync-finished", {
      tabId: state.tabId,
      committedApplied: responseMessage.report.appliedCommittedActionIds.length,
      previewApplied: responseMessage.report.appliedPreviewActionIds.length,
      skipped: responseMessage.report.skipped.length,
      selectorNotFound: responseMessage.report.diagnostics.counters.selectorNotFound,
      sensitiveBlocked: responseMessage.report.diagnostics.counters.sensitiveBlocked,
      matchCapReached: responseMessage.report.diagnostics.counters.matchCapReached,
      shadowDomMatches: responseMessage.report.diagnostics.counters.shadowDomMatches,
      replayPending: responseMessage.report.diagnostics.replay?.pending ?? false
    });
    return {
      state: nextState,
      report: responseMessage.report,
      error: null as ResponseMessage | null
    };
  }

  if (responseMessage.kind === "aw:error") {
    runtimeLogger.warn("session-sync-failed", {
      tabId: state.tabId,
      code: responseMessage.code,
      message: responseMessage.message
    });
    return {
      state,
      report: null,
      error: responseMessage
    };
  }

  runtimeLogger.debug("session-sync-finished-without-report", { tabId: state.tabId });
  return {
    state,
    report: null,
    error: null as ResponseMessage | null
  };
};

const syncMutationResult = async (state: ExtensionTabState) => syncStateToTab(await refreshProviderStatus(state));

const logTabHydration = async (hydration: TabHydrationResult) => {
  const { state, lifecycle, autoAppliedRule } = hydration;
  if (lifecycle !== "continued") {
    await logger.log("session_started", { url: state.url, lifecycle }, { tabId: state.tabId, domain: state.domain });
  }
  if (autoAppliedRule) {
    await logger.log("site_rule_auto_applied", { ruleId: state.resolvedSiteRuleId }, { tabId: state.tabId, domain: state.domain });
  }
};

chrome.runtime.onInstalled.addListener(async () => {
  runtimeLogger.info("extension-installed");
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== "complete" || !tab.url) return;
  runtimeLogger.info("tab-updated", { tabId, url: tab.url, status: info.status });
  const hydration = await stateManager.hydrateTabState(tabId, tab.url);
  const state = await refreshProviderStatus(hydration.state);
  const syncResult = await syncStateToTab(state);
  if (!syncResult.error) {
    await logTabHydration({ ...hydration, state: syncResult.state });
  }
});

chrome.runtime.onMessage.addListener((raw, sender, sendResponse) => {
  (async () => {
    const parsed = RequestMessageSchema.safeParse(raw);
    if (!parsed.success) {
      runtimeLogger.warn("message-parse-failed", {
        senderTabId: sender.tab?.id ?? null
      });
      sendResponse(respond({ kind: "aw:error", code: "BAD_REQUEST", message: "Invalid request payload." }));
      return;
    }

    const message = parsed.data;
    runtimeLogger.info("message-received", {
      kind: message.kind,
      senderTabId: sender.tab?.id ?? null
    });

    if (message.kind === "aw:page-map-heartbeat") {
      const tabId = sender.tab?.id;
      if (!tabId) {
        runtimeLogger.warn("page-map-heartbeat-without-tab");
        sendResponse(respond({ kind: "aw:ok" }));
        return;
      }

      const safePageMap = PageMapSchema.safeParse(message.pageMap);
      if (!safePageMap.success) {
        runtimeLogger.warn("page-map-heartbeat-invalid", { tabId });
        sendResponse(respond({ kind: "aw:error", code: "INVALID_HEARTBEAT", message: "Heartbeat page map failed validation." }));
        return;
      }

      let state = await getManagedState(tabId, sender.tab?.url ?? message.href);
      state = await stateManager.setPageMap(tabId, safePageMap.data, message.href);
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:get-tab-state") {
      const tab = await chrome.tabs.get(message.tabId);
      const state = await getManagedState(message.tabId, tab.url ?? "");
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:get-page-map" || message.kind === "aw:analyze-page") {
      const pageMapResponse = await sendToTab(message.tabId, { kind: "aw:get-page-map", tabId: message.tabId });
      if (pageMapResponse.kind !== "aw:page-map") {
        runtimeLogger.warn("page-map-request-failed", { tabId: message.tabId, responseKind: pageMapResponse.kind });
        sendResponse(respond({ kind: "aw:error", code: "PAGE_MAP_UNAVAILABLE", message: "No page map is available for this tab." }));
        return;
      }

      const state = await stateManager.setPageMap(message.tabId, pageMapResponse.pageMap);
      sendResponse(message.kind === "aw:get-page-map" ? pageMapResponse : respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:apply-profile") {
      const tab = await chrome.tabs.get(message.tabId);
      let state = await stateManager.applyProfile(message.tabId, tab.url ?? "", message.profile);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("profile_selected", { profile: message.profile }, { tabId: message.tabId, domain: state.domain });
      await logger.log("profile_applied", { profile: message.profile }, { tabId: message.tabId, domain: state.domain });
      await logger.log("actions_applied", { source: "profile", count: state.appliedActions.length }, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:apply-preset") {
      const tab = await chrome.tabs.get(message.tabId);
      const preset = await storage.getPresetById(message.presetId);
      if (!preset) {
        runtimeLogger.warn("preset-missing", { tabId: message.tabId, presetId: message.presetId });
        sendResponse(respond({ kind: "aw:error", code: "PRESET_NOT_FOUND", message: "That preset could not be found." }));
        return;
      }

      let state = await stateManager.applyPreset(message.tabId, tab.url ?? "", preset);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("preset_applied", { presetId: preset.id, name: preset.name }, { tabId: message.tabId, domain: state.domain });
      await logger.log("actions_applied", { source: "preset", count: state.appliedActions.length }, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:update-tokens") {
      const before = await getManagedState(message.tabId);
      let state = await stateManager.updateTokens(message.tabId, message.source, message.tokens);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("customization_changed", { source: message.source }, { tabId: message.tabId, domain: state.domain });
      if (message.source === "manual" && state.session.manualTweaksAfterAi > before.session.manualTweaksAfterAi) {
        await logger.log(
          "manual_tweak_after_ai",
          { total: state.session.manualTweaksAfterAi },
          { tabId: message.tabId, domain: state.domain }
        );
      }
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:apply-actions") {
      let state = await stateManager.commitActions(message.tabId, message.source, message.actions, {
        label: "Applied actions",
        explanation: "Committed structured accessibility actions."
      });
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log(
        "actions_applied",
        { source: message.source, count: message.actions.length, skipped: sync.report?.skipped ?? [] },
        { tabId: message.tabId, domain: state.domain }
      );
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:preview-actions") {
      let state = await stateManager.setPreviewActions(message.tabId, message.actions);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log(
        "preview_shown",
        { count: state.previewActions.length, skipped: sync.report?.skipped.filter((skip) => skip.phase === "preview") ?? [] },
        { tabId: message.tabId, domain: state.domain }
      );
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:clear-preview") {
      let state = await stateManager.clearPreview(message.tabId);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("preview_rejected", {}, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:apply-preview") {
      let state = await stateManager.commitPreview(message.tabId);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("preview_applied", { count: state.appliedActions.length }, { tabId: message.tabId, domain: state.domain });
      await logger.log("actions_applied", { source: "ai", count: state.appliedActions.length }, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:undo") {
      let state = await stateManager.undo(message.tabId);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("action_undone", {}, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:redo") {
      let state = await stateManager.redo(message.tabId);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("action_redone", {}, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:reset") {
      let state = await stateManager.reset(message.tabId);
      const sync = await syncMutationResult(state);
      state = sync.state;
      if (sync.error) {
        sendResponse(sync.error);
        return;
      }

      await logger.log("reset_invoked", {}, { tabId: message.tabId, domain: state.domain });
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:chat-request") {
      let state = await getManagedState(message.tabId);
      if (!state.providerStatus.available) {
        runtimeLogger.warn("chat-request-blocked", {
          tabId: message.tabId,
          mode: state.providerMode,
          reason: state.providerStatus.reason
        });
        sendResponse(respond({ kind: "aw:error", code: "AI_UNAVAILABLE", message: state.providerStatus.reason }));
        return;
      }

      const pageMapResponse = await sendToTab(message.tabId, { kind: "aw:get-page-map", tabId: message.tabId });
      if (pageMapResponse.kind !== "aw:page-map") {
        runtimeLogger.warn("chat-request-no-page-map", { tabId: message.tabId });
        sendResponse(respond({ kind: "aw:error", code: "NO_PAGE_MAP", message: "Cannot process AI request without page analysis." }));
        return;
      }

      state = await stateManager.setPageMap(message.tabId, pageMapResponse.pageMap);

      const userTurn = ConversationTurnSchema.parse({
        id: uid("turn"),
        role: "user",
        text: message.text,
        timestamp: Date.now()
      });
      state = await stateManager.appendConversation(message.tabId, [...state.conversation, userTurn]);
      await logger.log("chat_prompt_sent", { chars: message.text.length }, { tabId: message.tabId, domain: state.domain });

      let planAndValidation: Awaited<ReturnType<typeof ai.processChatRequest>>;
      try {
        planAndValidation = await ai.processChatRequest({
          state,
          pageMap: pageMapResponse.pageMap,
          userText: message.text
        });
      } catch (error) {
        runtimeLogger.error("chat-request-failed", {
          tabId: message.tabId,
          error
        });
        if (error instanceof AiRouteError) {
          sendResponse(respond({ kind: "aw:error", code: error.code, message: error.message }));
          return;
        }
        sendResponse(respond({ kind: "aw:error", code: "AI_UNAVAILABLE", message: "The assistant is currently unavailable." }));
        return;
      }

      const { plan, validation } = planAndValidation;
      if (validation.status === "rejected") {
        await logger.log("validation_rejected", { issues: validation.issues }, { tabId: message.tabId, domain: state.domain });
      }
      if (validation.status === "revised") {
        await logger.log("validation_revised", { issues: validation.issues }, { tabId: message.tabId, domain: state.domain });
      }

      const assistantTurn = ConversationTurnSchema.parse({
        id: uid("turn"),
        role: "assistant",
        text: plan.explanation,
        timestamp: Date.now(),
        attachedActionIds: plan.mergedProposal.map((proposal) => proposal.id)
      });
      state = await stateManager.appendConversation(message.tabId, [...state.conversation, assistantTurn]);
      state = await stateManager.markProposalPrepared(message.tabId);
      await logger.log(
        "chat_proposal_returned",
        { count: plan.mergedProposal.length, provider: ai.getProviderName(state.providerMode) },
        { tabId: message.tabId, domain: state.domain }
      );
      sendResponse(respond({ kind: "aw:agent-plan", plan, validation }));
      return;
    }

    if (message.kind === "aw:set-provider-mode") {
      await storage.setProviderMode(message.mode);
      const tabs = await chrome.tabs.query({});
      await Promise.all(
        tabs
          .map((tab) => tab.id)
          .filter((id): id is number => typeof id === "number")
          .map(async (tabId) => {
            await stateManager.setProviderMode(tabId, message.mode);
            return stateManager.setProviderStatus(tabId, ai.getProviderStatus(message.mode));
          })
      );
      await logger.log("provider_mode_changed", { mode: message.mode });
      sendResponse(respond({ kind: "aw:ok" }));
      return;
    }

    if (message.kind === "aw:list-site-rules") {
      sendResponse(respond({ kind: "aw:site-rules", rules: await storage.getSiteRules() }));
      return;
    }

    if (message.kind === "aw:save-site-rule") {
      await storage.upsertSiteRule(message.rule);
      await logger.log("site_rule_saved", { domain: message.rule.domain }, { domain: message.rule.domain });
      sendResponse(respond({ kind: "aw:ok" }));
      return;
    }

    if (message.kind === "aw:list-presets") {
      sendResponse(respond({ kind: "aw:presets", presets: await storage.getPresets() }));
      return;
    }

    if (message.kind === "aw:save-preset") {
      const presets = await storage.getPresets();
      const existingIndex = presets.findIndex((preset) => preset.id === message.preset.id);
      if (existingIndex >= 0) {
        presets[existingIndex] = message.preset;
      } else {
        presets.push(message.preset);
      }
      await storage.setPresets(presets);
      sendResponse(respond({ kind: "aw:ok" }));
      return;
    }

    if (message.kind === "aw:mark-session-satisfied") {
      const state = await stateManager.markSatisfied(message.tabId);
      await logger.log(
        "session_satisfied",
        {
          elapsedMs: Date.now() - state.session.startedAt,
          manualTweaksAfterAi: state.session.manualTweaksAfterAi
        },
        { tabId: message.tabId, domain: state.domain }
      );
      sendResponse(respond({ kind: "aw:tab-state", state }));
      return;
    }

    if (message.kind === "aw:export-instrumentation") {
      sendResponse(respond({ kind: "aw:instrumentation-export", payload: await logger.export() }));
      return;
    }

    if (message.kind === "aw:log-event") {
      await storage.appendInstrumentationEvent(message.event);
      sendResponse(respond({ kind: "aw:ok" }));
      return;
    }

    sendResponse(respond({ kind: "aw:error", code: "UNSUPPORTED", message: "Request was not handled." }));
  })().catch((error: unknown) => {
    runtimeLogger.error("message-handler-crashed", {
      error,
      senderTabId: sender.tab?.id ?? null
    });
    sendResponse(
      respond({
        kind: "aw:error",
        code: "INTERNAL",
        message: error instanceof Error ? error.message : "Unknown background failure."
      })
    );
  });

  return true;
});
