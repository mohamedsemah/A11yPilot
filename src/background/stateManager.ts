import {
  AppliedPatchSchema,
  DEFAULT_TOKENS,
  ExtensionTabStateSchema,
  type ActionExecutionReport,
  type ActionProposal,
  type ActionSource,
  type ExtensionTabState,
  type PageMap,
  type ProfileType,
  type ProviderMode,
  type ProviderStatus,
  type SavedPreset,
  type SiteRule
} from "@/shared/schemas";
import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import { applyActionsToTokens, profileToActions, syncTokenDrivenActions } from "@/shared/actions";
import { PROFILE_DEFINITIONS } from "@/shared/profiles";
import { ExtensionStorage } from "@/shared/storage";
import { domainFromUrl, mergeActionLists, uid } from "@/shared/utils";

const MAX_PATCH_HISTORY = 80;

type PatchOptions = {
  source: ActionSource;
  label: string;
  explanation: string;
  deltaActions?: ActionProposal[];
  nextTokens: ExtensionTabState["tokens"];
  nextActions: ActionProposal[];
  nextProfile?: ProfileType | null;
  nextPresetId?: string | null;
  nextResolvedSiteRuleId?: string | null;
};

export type TabHydrationResult = {
  state: ExtensionTabState;
  lifecycle: "created" | "continued" | "rotated";
  autoAppliedRule: boolean;
};

export class StateManager {
  private readonly runtimeLogger: RuntimeLogger;

  constructor(private readonly storage: ExtensionStorage, runtimeLogger?: RuntimeLogger) {
    this.runtimeLogger = runtimeLogger ?? new RuntimeLogger("background/state", storage, { persist: true });
  }

  async hydrateTabState(tabId: number, url: string): Promise<TabHydrationResult> {
    const existing = await this.storage.getTabState(tabId);
    const providerMode = await this.storage.getProviderMode();
    const nextDomain = domainFromUrl(url);

    if (!existing) {
      const state = await this.createStateForUrl(tabId, url, providerMode);
      this.runtimeLogger.info("tab-hydrated", {
        tabId,
        url,
        lifecycle: "created",
        autoAppliedRule: Boolean(state.resolvedSiteRuleId)
      });
      return {
        state,
        lifecycle: "created",
        autoAppliedRule: Boolean(state.resolvedSiteRuleId)
      };
    }

    const sameDomain = !url || !nextDomain || existing.domain === nextDomain;
    if (sameDomain) {
      const state = ExtensionTabStateSchema.parse({
        ...existing,
        url: url || existing.url,
        domain: nextDomain || existing.domain,
        providerMode,
        providerStatus: { ...existing.providerStatus, mode: providerMode },
        lastUpdated: Date.now()
      });
      await this.storage.setTabState(state);
      this.runtimeLogger.debug("tab-hydrated", {
        tabId,
        url: state.url,
        lifecycle: "continued",
        domain: state.domain
      });
      return {
        state,
        lifecycle: "continued",
        autoAppliedRule: false
      };
    }

    const state = await this.createStateForUrl(tabId, url, providerMode);
    this.runtimeLogger.info("tab-hydrated", {
      tabId,
      url,
      lifecycle: "rotated",
      autoAppliedRule: Boolean(state.resolvedSiteRuleId)
    });
    return {
      state,
      lifecycle: "rotated",
      autoAppliedRule: Boolean(state.resolvedSiteRuleId)
    };
  }

  async ensureTabState(tabId: number, url: string): Promise<ExtensionTabState> {
    return (await this.hydrateTabState(tabId, url)).state;
  }

  async patchTabState(tabId: number, patch: Partial<ExtensionTabState>): Promise<ExtensionTabState> {
    const base = await this.ensureTabState(tabId, patch.url ?? "");
    const next = ExtensionTabStateSchema.parse({
      ...base,
      ...patch,
      lastUpdated: Date.now()
    });
    await this.storage.setTabState(next);
    this.runtimeLogger.debug("tab-state-patched", {
      tabId,
      patchKeys: Object.keys(patch)
    });
    return next;
  }

  async setProviderMode(tabId: number, mode: ProviderMode): Promise<ExtensionTabState> {
    this.runtimeLogger.info("provider-mode-set", { tabId, mode });
    return this.patchTabState(tabId, {
      providerMode: mode,
      providerStatus: defaultProviderStatus(mode)
    });
  }

  async setProviderStatus(tabId: number, status: ProviderStatus): Promise<ExtensionTabState> {
    this.runtimeLogger.debug("provider-status-set", { tabId, mode: status.mode, available: status.available });
    return this.patchTabState(tabId, { providerStatus: status });
  }

  async setPageMap(tabId: number, pageMap: PageMap, url?: string): Promise<ExtensionTabState> {
    this.runtimeLogger.debug("page-map-set", {
      tabId,
      url: url ?? pageMap.url,
      domain: pageMap.domain,
      regionCount: pageMap.regions.length
    });
    return this.patchTabState(tabId, {
      pageMap,
      url: url ?? pageMap.url,
      domain: domainFromUrl(url ?? pageMap.url)
    });
  }

  async applyProfile(tabId: number, url: string, profile: ProfileType): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, url);
    const definition = PROFILE_DEFINITIONS[profile];
    const baselineActions = profileToActions(profile, definition.baselineTokens);
    this.runtimeLogger.info("profile-apply-requested", {
      tabId,
      url,
      profile,
      baselineActionCount: baselineActions.length
    });

    return this.appendCommittedPatch(state, {
      source: "profile",
      label: `${definition.title} profile`,
      explanation: definition.summary,
      deltaActions: baselineActions,
      nextTokens: definition.baselineTokens,
      nextActions: baselineActions,
      nextProfile: profile,
      nextPresetId: null,
      nextResolvedSiteRuleId: state.resolvedSiteRuleId
    });
  }

  async applyPreset(tabId: number, url: string, preset: SavedPreset): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, url);
    this.runtimeLogger.info("preset-apply-requested", {
      tabId,
      url,
      presetId: preset.id,
      actionCount: preset.actions.length
    });
    return this.appendCommittedPatch(state, {
      source: "preset",
      label: `Preset: ${preset.name}`,
      explanation: "Applied a saved preset.",
      deltaActions: preset.actions,
      nextTokens: preset.tokens,
      nextActions: preset.actions,
      nextProfile: preset.profileBase,
      nextPresetId: preset.id,
      nextResolvedSiteRuleId: state.resolvedSiteRuleId
    });
  }

  async applyResolvedSiteRule(tabId: number, url: string, rule: SiteRule): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, url);
    this.runtimeLogger.info("site-rule-apply-requested", {
      tabId,
      url,
      ruleId: rule.id,
      domain: rule.domain,
      actionCount: rule.actions.length
    });
    return this.appendCommittedPatch(state, {
      source: "siteRule",
      label: `Site rule for ${rule.domain}`,
      explanation: "Auto-applied your saved site preference.",
      deltaActions: rule.actions,
      nextTokens: rule.tokens,
      nextActions: rule.actions,
      nextProfile: rule.profile,
      nextPresetId: null,
      nextResolvedSiteRuleId: rule.id
    });
  }

  async updateTokens(tabId: number, source: ActionSource, tokens: ExtensionTabState["tokens"]): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    const changedKeys = changedTokenKeys(state.tokens, tokens);
    if (!changedKeys.length) {
      this.runtimeLogger.debug("tokens-update-skipped", {
        tabId,
        source
      });
      return state;
    }
    const manualTweaksAfterAi =
      source === "manual" && state.session.lastAiProposalAt ? state.session.manualTweaksAfterAi + 1 : state.session.manualTweaksAfterAi;

    const next = await this.appendCommittedPatch(state, {
      source,
      label: "Updated direct controls",
      explanation: "Adjusted the accessibility controls.",
      deltaActions: [],
      nextTokens: tokens,
      nextActions: syncTokenDrivenActions(state.appliedActions, tokens),
      nextProfile: state.activeProfile,
      nextPresetId: state.activePresetId,
      nextResolvedSiteRuleId: state.resolvedSiteRuleId
    });

      if (manualTweaksAfterAi === next.session.manualTweaksAfterAi) {
      this.runtimeLogger.debug("tokens-updated", {
        tabId,
        source,
        manualTweaksAfterAi,
        changedKeys
      });
      return next;
    }

    this.runtimeLogger.info("tokens-updated", {
      tabId,
      source,
      manualTweaksAfterAi,
      changedKeys
    });
    return this.patchTabState(tabId, {
      session: {
        ...next.session,
        manualTweaksAfterAi
      }
    });
  }

  async commitActions(
    tabId: number,
    source: ActionSource,
    actions: ActionProposal[],
    options?: { replace?: boolean; label?: string; explanation?: string }
  ): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    const nextActions = options?.replace ? actions : mergeActionLists(state.appliedActions, actions);
    this.runtimeLogger.info("actions-commit-requested", {
      tabId,
      source,
      actionCount: actions.length,
      replace: Boolean(options?.replace)
    });
    return this.appendCommittedPatch(state, {
      source,
      label: options?.label ?? "Applied actions",
      explanation: options?.explanation ?? "Applied structured accessibility changes.",
      deltaActions: actions,
      nextTokens: applyActionsToTokens(state.tokens, actions),
      nextActions,
      nextProfile: state.activeProfile,
      nextPresetId: state.activePresetId,
      nextResolvedSiteRuleId: state.resolvedSiteRuleId
    });
  }

  async setPreviewActions(tabId: number, actions: ActionProposal[]): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    this.runtimeLogger.info("preview-set", {
      tabId,
      actionCount: actions.length,
      actionTypes: actions.map((action) => action.type)
    });
    return this.patchTabState(tabId, {
      previewActions: actions,
      session: {
        ...state.session,
        lastInteractionAt: Date.now(),
        lastPreviewAt: Date.now()
      }
    });
  }

  async clearPreview(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    if (!state.previewActions.length) return state;
    this.runtimeLogger.info("preview-cleared", {
      tabId,
      previewCount: state.previewActions.length
    });

    return this.patchTabState(tabId, {
      previewActions: [],
      session: {
        ...state.session,
        lastInteractionAt: Date.now()
      }
    });
  }

  async commitPreview(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    if (!state.previewActions.length) return state;
    this.runtimeLogger.info("preview-commit-requested", {
      tabId,
      previewCount: state.previewActions.length
    });

    return this.appendCommittedPatch(state, {
      source: "ai",
      label: "Applied previewed proposal",
      explanation: "Promoted the previewed AI proposal into the live adaptation.",
      deltaActions: state.previewActions,
      nextTokens: applyActionsToTokens(state.tokens, state.previewActions),
      nextActions: mergeActionLists(state.appliedActions, state.previewActions),
      nextProfile: state.activeProfile,
      nextPresetId: state.activePresetId,
      nextResolvedSiteRuleId: state.resolvedSiteRuleId
    });
  }

  async markProposalPrepared(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    this.runtimeLogger.debug("proposal-marked-prepared", { tabId });
    return this.patchTabState(tabId, {
      session: {
        ...state.session,
        lastInteractionAt: Date.now(),
        lastAiProposalAt: Date.now()
      }
    });
  }

  async appendConversation(tabId: number, conversation: ExtensionTabState["conversation"]): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    this.runtimeLogger.debug("conversation-appended", {
      tabId,
      turnCount: conversation.length,
      latestRole: conversation.at(-1)?.role
    });
    return this.patchTabState(tabId, {
      conversation,
      session: {
        ...state.session,
        lastInteractionAt: Date.now()
      }
    });
  }

  async applyExecutionReport(tabId: number, report: ActionExecutionReport): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    const committedIds = new Set(report.appliedCommittedActionIds);
    const previewIds = new Set(report.appliedPreviewActionIds);
    const patches = [...state.patches];

    if (state.historyIndex >= 0 && patches[state.historyIndex]) {
      const currentPatch = patches[state.historyIndex];
      patches[state.historyIndex] = AppliedPatchSchema.parse({
        ...currentPatch,
        effectiveActions: currentPatch.actions.filter((action) => committedIds.has(action.id)),
        skipped: report.skipped.filter((skip) => skip.phase === currentPatch.mode || currentPatch.mode === "committed"),
        nextActions: currentPatch.nextActions.filter(
          (action) => committedIds.has(action.id) || !currentPatch.actions.some((candidate) => candidate.id === action.id)
        )
      });
    }

    this.runtimeLogger.debug("execution-report-applied", {
      tabId,
      committedApplied: report.appliedCommittedActionIds.length,
      previewApplied: report.appliedPreviewActionIds.length,
      skipped: report.skipped.length
    });
    return this.patchTabState(tabId, {
      appliedActions: state.appliedActions.filter((action) => committedIds.has(action.id)),
      previewActions: state.previewActions.filter((action) => previewIds.has(action.id)),
      lastExecutionDiagnostics: report.diagnostics,
      patches
    });
  }

  async undo(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    if (state.historyIndex < 0) return state;
    this.runtimeLogger.info("undo-requested", {
      tabId,
      previousHistoryIndex: state.historyIndex
    });

    const patches = [...state.patches];
    patches[state.historyIndex] = AppliedPatchSchema.parse({
      ...patches[state.historyIndex],
      status: "undone"
    });

    const nextIndex = state.historyIndex - 1;
    const nextPatch = nextIndex >= 0 ? patches[nextIndex] : null;
    const next = ExtensionTabStateSchema.parse({
      ...state,
      patches,
      historyIndex: nextIndex,
      tokens: nextPatch?.nextTokens ?? DEFAULT_TOKENS,
      appliedActions: nextPatch?.nextActions ?? [],
      previewActions: [],
      activeProfile: nextPatch?.nextProfile ?? null,
      activePresetId: nextPatch?.nextPresetId ?? null,
      resolvedSiteRuleId: nextPatch?.nextResolvedSiteRuleId ?? null,
      session: {
        ...state.session,
        lastInteractionAt: Date.now()
      },
      lastUpdated: Date.now()
    });
    await this.storage.setTabState(next);
    return next;
  }

  async redo(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    const nextIndex = state.historyIndex + 1;
    if (nextIndex >= state.patches.length) return state;
    this.runtimeLogger.info("redo-requested", {
      tabId,
      nextHistoryIndex: nextIndex
    });

    const patches = [...state.patches];
    patches[nextIndex] = AppliedPatchSchema.parse({
      ...patches[nextIndex],
      status: "active"
    });
    const nextPatch = patches[nextIndex];
    const next = ExtensionTabStateSchema.parse({
      ...state,
      patches,
      historyIndex: nextIndex,
      tokens: nextPatch.nextTokens,
      appliedActions: nextPatch.nextActions,
      previewActions: [],
      activeProfile: nextPatch.nextProfile,
      activePresetId: nextPatch.nextPresetId,
      resolvedSiteRuleId: nextPatch.nextResolvedSiteRuleId,
      session: {
        ...state.session,
        lastInteractionAt: Date.now(),
        lastAppliedAt: Date.now()
      },
      lastUpdated: Date.now()
    });
    await this.storage.setTabState(next);
    return next;
  }

  async reset(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    this.runtimeLogger.warn("reset-requested", {
      tabId,
      patchCount: state.patches.length,
      appliedActionCount: state.appliedActions.length
    });
    const next = ExtensionTabStateSchema.parse({
      ...state,
      activeProfile: null,
      activePresetId: null,
      resolvedSiteRuleId: null,
      tokens: DEFAULT_TOKENS,
      lastExecutionDiagnostics: null,
      appliedActions: [],
      previewActions: [],
      patches: [],
      historyIndex: -1,
      session: {
        ...state.session,
        lastInteractionAt: Date.now(),
        lastAppliedAt: Date.now()
      },
      lastUpdated: Date.now()
    });
    await this.storage.setTabState(next);
    return next;
  }

  async markSatisfied(tabId: number): Promise<ExtensionTabState> {
    const state = await this.ensureTabState(tabId, "");
    this.runtimeLogger.info("session-marked-satisfied", {
      tabId,
      elapsedMs: Date.now() - state.session.startedAt
    });
    return this.patchTabState(tabId, {
      session: {
        ...state.session,
        lastInteractionAt: Date.now(),
        satisfiedAt: Date.now()
      }
    });
  }

  async getAutoApplicableRule(url: string): Promise<SiteRule | null> {
    const rule = await this.storage.matchSiteRule(url);
    this.runtimeLogger.debug("site-rule-match-checked", {
      url,
      matchedRuleId: rule?.id ?? null,
      autoApply: rule?.autoApply ?? false
    });
    return rule?.autoApply ? rule : null;
  }

  private async createStateForUrl(tabId: number, url: string, providerMode: ProviderMode): Promise<ExtensionTabState> {
    const now = Date.now();
    const base = ExtensionTabStateSchema.parse({
      tabId,
      url,
      domain: domainFromUrl(url),
      activeProfile: null,
      activePresetId: null,
      resolvedSiteRuleId: null,
      tokens: DEFAULT_TOKENS,
      pageMap: null,
      lastExecutionDiagnostics: null,
      appliedActions: [],
      previewActions: [],
      patches: [],
      historyIndex: -1,
      conversation: [],
      providerMode,
      providerStatus: defaultProviderStatus(providerMode),
      session: {
        startedAt: now,
        lastInteractionAt: now,
        lastAiProposalAt: null,
        lastPreviewAt: null,
        lastAppliedAt: null,
        satisfiedAt: null,
        manualTweaksAfterAi: 0
      },
      lastUpdated: now
    });

    const rule = await this.getAutoApplicableRule(url);
    if (!rule) {
      await this.storage.setTabState(base);
      this.runtimeLogger.debug("tab-state-created", {
        tabId,
        url,
        providerMode,
        autoAppliedRule: false
      });
      return base;
    }

    const patch = createPatch(base, {
      source: "siteRule",
      label: `Site rule for ${rule.domain}`,
      explanation: "Auto-applied your saved site preference.",
      deltaActions: rule.actions,
      nextTokens: rule.tokens,
      nextActions: rule.actions,
      nextProfile: rule.profile,
      nextPresetId: null,
      nextResolvedSiteRuleId: rule.id
    });
    const next = ExtensionTabStateSchema.parse({
      ...base,
      activeProfile: rule.profile,
      resolvedSiteRuleId: rule.id,
      tokens: rule.tokens,
      appliedActions: rule.actions,
      patches: [patch],
      historyIndex: 0,
      session: {
        ...base.session,
        lastAppliedAt: patch.timestamp
      },
      lastUpdated: patch.timestamp
    });
    await this.storage.setTabState(next);
    this.runtimeLogger.info("tab-state-created", {
      tabId,
      url,
      providerMode,
      autoAppliedRule: true,
      resolvedSiteRuleId: rule.id
    });
    return next;
  }

  private async appendCommittedPatch(state: ExtensionTabState, options: PatchOptions): Promise<ExtensionTabState> {
    const patch = createPatch(state, options);
    const activePatches = state.patches.slice(0, state.historyIndex + 1);
    const nextPatches = [...activePatches, patch].slice(-MAX_PATCH_HISTORY);
    const next = ExtensionTabStateSchema.parse({
      ...state,
      activeProfile: patch.nextProfile,
      activePresetId: patch.nextPresetId,
      resolvedSiteRuleId: patch.nextResolvedSiteRuleId,
      tokens: patch.nextTokens,
      appliedActions: patch.nextActions,
      previewActions: [],
      patches: nextPatches,
      historyIndex: nextPatches.length - 1,
      session: {
        ...state.session,
        lastInteractionAt: patch.timestamp,
        lastAppliedAt: patch.timestamp
      },
      lastUpdated: patch.timestamp
    });
    await this.storage.setTabState(next);
    this.runtimeLogger.info("patch-appended", {
      tabId: state.tabId,
      patchId: patch.id,
      source: patch.source,
      label: patch.label,
      deltaActionCount: patch.actions.length,
      nextHistoryIndex: next.historyIndex
    });
    return next;
  }
}

const createPatch = (state: ExtensionTabState, options: PatchOptions) =>
  AppliedPatchSchema.parse({
    id: uid("patch"),
    tabId: state.tabId,
    url: state.url,
    timestamp: Date.now(),
    source: options.source,
    mode: "committed",
    status: "active",
    label: options.label,
    explanation: options.explanation,
    actions: options.deltaActions ?? [],
    effectiveActions: options.deltaActions ?? [],
    skipped: [],
    previousProfile: state.activeProfile,
    nextProfile: options.nextProfile ?? state.activeProfile,
    previousPresetId: state.activePresetId,
    nextPresetId: options.nextPresetId ?? state.activePresetId,
    previousResolvedSiteRuleId: state.resolvedSiteRuleId,
    nextResolvedSiteRuleId: options.nextResolvedSiteRuleId ?? state.resolvedSiteRuleId,
    previousTokens: state.tokens,
    nextTokens: options.nextTokens,
    previousActions: state.appliedActions,
    nextActions: options.nextActions,
    replayKey: uid("replay"),
    providerMode: state.providerMode
  });

const defaultProviderStatus = (mode: ProviderMode): ProviderStatus => {
  if (mode === "deterministic") {
    return {
      mode,
      available: false,
      label: "Deterministic Controls",
      reasonCode: "MODE_DISABLED",
      reason: "The assistant is disabled until you explicitly enable the cloud route."
    };
  }

  return {
    mode,
    available: false,
    label: "Cloud Assistant",
    reasonCode: "MISSING_CONFIG",
    reason: "Cloud AI needs endpoint and API key configuration."
  };
};

const changedTokenKeys = (previous: ExtensionTabState["tokens"], next: ExtensionTabState["tokens"]): string[] =>
  Object.keys(next).filter((key) => previous[key as keyof typeof previous] !== next[key as keyof typeof next]);
