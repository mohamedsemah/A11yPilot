import { AdaptationEngine } from "./adaptation/engine";
import { analyzePage } from "./analysis/pageAnalyzer";
import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import { RequestMessageSchema, type ResponseMessage } from "@/shared/messages";
import { DEFAULT_TOKENS, type ActionProposal, type PageMap } from "@/shared/schemas";
import { ExtensionStorage } from "@/shared/storage";
import lexend400Woff2 from "@fontsource/lexend/files/lexend-latin-400-normal.woff2?url";
import lexend700Woff2 from "@fontsource/lexend/files/lexend-latin-700-normal.woff2?url";
import openDyslexic400Woff2 from "@fontsource/opendyslexic/files/opendyslexic-latin-400-normal.woff2?url";
import openDyslexic700Woff2 from "@fontsource/opendyslexic/files/opendyslexic-latin-700-normal.woff2?url";

const tabScopedEngine = new AdaptationEngine();
const runtimeLogger = new RuntimeLogger("content", new ExtensionStorage(), { persist: true });
let currentTokens = DEFAULT_TOKENS;
let committedActions: ActionProposal[] = [];
let previewActions: ActionProposal[] = [];
let currentPageMap: PageMap | null = null;
let adaptationActive = false;
let mutationTimer: number | undefined;
let extensionContextAlive = true;
let suppressMutationsUntil = 0;
let pendingMutationFlush = false;
let suppressionDeferrals = 0;
let deferredFlushTimer: number | undefined;
let stabilizationTimer: number | undefined;
let lastObservedHref = location.href;
const MUTATION_REPLAY_DEBOUNCE_MS = 500;
const SELF_MUTATION_SUPPRESSION_MS = 700;
const MAX_SUPPRESSION_DEFERRALS = 4;
const STABILIZATION_PASS_DELAY_MS = 1800;
let adaptiveFontsInitialized = false;

const response = (msg: ResponseMessage): ResponseMessage => msg;

const extractErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === "string") return maybeMessage;
    const maybeReason = (error as { reason?: unknown }).reason;
    if (typeof maybeReason === "string") return maybeReason;
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return String(error);
};

const isExtensionContextInvalidatedError = (error: unknown): boolean => {
  const message = extractErrorMessage(error).toLowerCase();
  return (
    message.includes("extension context invalidated") ||
    message.includes("context invalidated") ||
    message.includes("receiving end does not exist") ||
    message.includes("message port closed")
  );
};

const stopContentRuntime = () => {
  extensionContextAlive = false;
  pendingMutationFlush = false;
  suppressionDeferrals = 0;
  if (mutationTimer) {
    window.clearTimeout(mutationTimer);
    mutationTimer = undefined;
  }
  if (deferredFlushTimer) {
    window.clearTimeout(deferredFlushTimer);
    deferredFlushTimer = undefined;
  }
  if (stabilizationTimer) {
    window.clearTimeout(stabilizationTimer);
    stabilizationTimer = undefined;
  }
};

const markContextDeadIfNeeded = (error: unknown): void => {
  if (isExtensionContextInvalidatedError(error)) {
    const message = extractErrorMessage(error);
    stopContentRuntime();
    runtimeLogger.debug("extension-context-invalidated", {
      error: message === "[object Object]" || message === "{}" ? "Extension context invalidated." : message
    });
  }
};

const ensureAdaptiveFontsLoaded = () => {
  if (adaptiveFontsInitialized) return;
  adaptiveFontsInitialized = true;

  if (typeof FontFace === "undefined" || !("fonts" in document)) {
    runtimeLogger.debug("adaptive-font-loading-unsupported");
    return;
  }

  const fontsToLoad = [
    { family: "Lexend", source: lexend400Woff2, weight: "400" },
    { family: "Lexend", source: lexend700Woff2, weight: "700" },
    { family: "OpenDyslexic", source: openDyslexic400Woff2, weight: "400" },
    { family: "OpenDyslexic", source: openDyslexic700Woff2, weight: "700" }
  ] as const;

  fontsToLoad.forEach(({ family, source, weight }) => {
    try {
      const face = new FontFace(family, `url("${source}") format("woff2")`, {
        style: "normal",
        weight,
        display: "swap"
      });
      void face
        .load()
        .then((loadedFace) => {
          document.fonts.add(loadedFace);
          runtimeLogger.debug("adaptive-font-loaded", { family, weight });
        })
        .catch((error: unknown) => {
          runtimeLogger.warn("adaptive-font-load-failed", {
            family,
            weight,
            error: extractErrorMessage(error)
          });
        });
    } catch (error) {
      runtimeLogger.warn("adaptive-font-registration-failed", {
        family,
        weight,
        error: extractErrorMessage(error)
      });
    }
  });
};

const renderSession = (): ResponseMessage => {
  suppressMutationsUntil = Date.now() + SELF_MUTATION_SUPPRESSION_MS;
  runtimeLogger.debug("render-session-started", {
    committedActionCount: committedActions.length,
    previewActionCount: previewActions.length,
    hasPageMap: Boolean(currentPageMap)
  });
  const result = tabScopedEngine.syncSession({
    tokens: currentTokens,
    committedActions,
    previewActions,
    pageMap: currentPageMap
  });
  if (!result.ok || !result.report) {
    runtimeLogger.error("render-session-failed", { error: result.error ?? "unknown" });
    return response({ kind: "aw:error", code: "APPLY_FAILED", message: result.error ?? "Failed to apply changes." });
  }
  adaptationActive =
    committedActions.length > 0 ||
    previewActions.length > 0 ||
    JSON.stringify(currentTokens) !== JSON.stringify(DEFAULT_TOKENS);
  runtimeLogger.info("render-session-finished", {
    adaptationActive,
    committedApplied: result.report.appliedCommittedActionIds.length,
    previewApplied: result.report.appliedPreviewActionIds.length,
    skipped: result.report.skipped.length,
    selectorNotFound: result.report.diagnostics.counters.selectorNotFound,
    sensitiveBlocked: result.report.diagnostics.counters.sensitiveBlocked,
    matchCapReached: result.report.diagnostics.counters.matchCapReached
  });
  const suppressionMsRemaining = Math.max(0, suppressMutationsUntil - Date.now());
  result.report.diagnostics.replay = {
    pending: pendingMutationFlush,
    suppressionActive: suppressionMsRemaining > 0,
    suppressionMsRemaining
  };
  return response({ kind: "aw:apply-report", report: result.report });
};

const isOwnedByExtension = (node: Node | null): boolean => {
  if (!(node instanceof Element)) return false;
  if (node.id === "aw-extension-root" || node.id === "aw-extension-style") return true;
  return Boolean(node.closest("#aw-extension-root, #aw-extension-style"));
};

const isLikelySelfMutation = (record: MutationRecord): boolean => {
  if (isOwnedByExtension(record.target)) return true;
  if (record.type !== "attributes") return false;
  if (!(record.target instanceof Element)) return false;
  const name = record.attributeName ?? "";
  if (name.startsWith("data-aw-")) return true;
  if (record.target === document.documentElement && (name === "style" || name === "class")) return true;
  return false;
};

const scheduleMutationFlush = () => {
  if (deferredFlushTimer) {
    window.clearTimeout(deferredFlushTimer);
    deferredFlushTimer = undefined;
  }
  if (mutationTimer) window.clearTimeout(mutationTimer);
  mutationTimer = window.setTimeout(() => {
    if (!extensionContextAlive) return;
    pendingMutationFlush = false;
    suppressionDeferrals = 0;
    currentPageMap = analyzePage();
    runtimeLogger.debug("mutation-observer-flush", {
      adaptationActive,
      regionCount: currentPageMap.regions.length
    });
    if (adaptationActive) {
      void renderSession();
      scheduleStabilizationPass();
    }
    postPageMapHeartbeat();
  }, MUTATION_REPLAY_DEBOUNCE_MS);
  runtimeLogger.debug("mutation-flush-scheduled", {
    debounceMs: MUTATION_REPLAY_DEBOUNCE_MS,
    suppressionRemaining: Math.max(0, suppressMutationsUntil - Date.now())
  });
};

const scheduleStabilizationPass = () => {
  if (stabilizationTimer) {
    window.clearTimeout(stabilizationTimer);
  }
  stabilizationTimer = window.setTimeout(() => {
    if (!adaptationActive || !extensionContextAlive) return;
    const suppressionRemaining = suppressMutationsUntil - Date.now();
    if (suppressionRemaining > 0) {
      scheduleStabilizationPass();
      return;
    }
    currentPageMap = analyzePage();
    runtimeLogger.debug("stabilization-reconcile-pass", {
      regionCount: currentPageMap.regions.length,
      href: location.href
    });
    void renderSession();
    postPageMapHeartbeat();
  }, STABILIZATION_PASS_DELAY_MS);
};

chrome.runtime.onMessage.addListener((raw, _sender, sendResponse) => {
  const parsed = RequestMessageSchema.safeParse(raw);
  if (!parsed.success) {
    runtimeLogger.warn("content-message-parse-failed");
    sendResponse(response({ kind: "aw:error", code: "BAD_REQUEST", message: "Invalid content request payload." }));
    return;
  }
  const message = parsed.data;
  runtimeLogger.debug("content-message-received", { kind: message.kind });

  if (message.kind === "aw:get-page-map" || message.kind === "aw:analyze-page") {
    currentPageMap = analyzePage();
    runtimeLogger.info("page-map-generated", {
      regionCount: currentPageMap.regions.length,
      domain: currentPageMap.domain
    });
    sendResponse(response({ kind: "aw:page-map", pageMap: currentPageMap }));
    return;
  }

  if (message.kind === "aw:sync-session-state") {
    currentTokens = message.tokens;
    committedActions = message.committedActions;
    previewActions = message.previewActions;
    currentPageMap = message.pageMap ?? analyzePage();
    runtimeLogger.info("session-state-synced", {
      committedActionCount: committedActions.length,
      previewActionCount: previewActions.length,
      usedProvidedPageMap: Boolean(message.pageMap)
    });
    sendResponse(renderSession());
    return;
  }

  if (message.kind === "aw:reset") {
    adaptationActive = false;
    currentTokens = DEFAULT_TOKENS;
    committedActions = [];
    previewActions = [];
    if (mutationTimer) {
      window.clearTimeout(mutationTimer);
      mutationTimer = undefined;
    }
    if (deferredFlushTimer) {
      window.clearTimeout(deferredFlushTimer);
      deferredFlushTimer = undefined;
    }
    if (stabilizationTimer) {
      window.clearTimeout(stabilizationTimer);
      stabilizationTimer = undefined;
    }
    pendingMutationFlush = false;
    suppressionDeferrals = 0;
    tabScopedEngine.resetAll();
    runtimeLogger.warn("content-reset");
    sendResponse(response({ kind: "aw:ok" }));
    return;
  }

  runtimeLogger.warn("content-message-unsupported", { kind: message.kind });
  sendResponse(response({ kind: "aw:error", code: "UNSUPPORTED", message: "Message is not handled in content runtime." }));
});

const postPageMapHeartbeat = () => {
  if (!extensionContextAlive) return;
  try {
    currentPageMap = analyzePage();
    runtimeLogger.debug("page-map-heartbeat-posted", {
      regionCount: currentPageMap.regions.length,
      href: location.href
    });
    chrome.runtime
      .sendMessage({ kind: "aw:page-map-heartbeat", pageMap: currentPageMap, href: location.href })
      .catch((error) => {
        markContextDeadIfNeeded(error);
      });
  } catch (error) {
    markContextDeadIfNeeded(error);
  }
};

const setupMutationObserver = () => {
  const observer = new MutationObserver((records) => {
    if (!extensionContextAlive) {
      observer.disconnect();
      return;
    }

    if (records.every((record) => isLikelySelfMutation(record))) {
      runtimeLogger.debug("mutation-ignored-self", { recordCount: records.length });
      return;
    }

    const hrefChanged = location.href !== lastObservedHref;
    if (hrefChanged) {
      lastObservedHref = location.href;
      pendingMutationFlush = true;
      suppressionDeferrals = 0;
      runtimeLogger.info("mutation-route-change-detected", { href: location.href });
      scheduleMutationFlush();
      return;
    }

    const suppressionRemaining = suppressMutationsUntil - Date.now();
    if (suppressionRemaining > 0) {
      pendingMutationFlush = true;
      suppressionDeferrals += 1;
      runtimeLogger.debug("mutation-deferred-suppression", {
        recordCount: records.length,
        suppressionRemaining,
        suppressionDeferrals
      });
      if (suppressionDeferrals >= MAX_SUPPRESSION_DEFERRALS) {
        runtimeLogger.debug("mutation-deferral-cap-reached", {
          suppressionDeferrals,
          suppressionRemaining
        });
        scheduleMutationFlush();
        return;
      }
      deferredFlushTimer = window.setTimeout(() => {
        if (!pendingMutationFlush || !extensionContextAlive) return;
        if (Date.now() < suppressMutationsUntil) return;
        scheduleMutationFlush();
      }, suppressionRemaining + 10);
      return;
    }

    runtimeLogger.debug("mutation-external-detected", { recordCount: records.length });
    scheduleMutationFlush();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
};

setupMutationObserver();
ensureAdaptiveFontsLoaded();
postPageMapHeartbeat();
