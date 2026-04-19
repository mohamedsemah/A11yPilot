import {
  ExtensionTabStateSchema,
  InstrumentationEventSchema,
  ProviderModeSchema,
  RuntimeLogEntrySchema,
  SavedPresetSchema,
  SiteRuleSchema,
  type ExtensionTabState,
  type InstrumentationEvent,
  type ProviderMode,
  type RuntimeLogEntry,
  type SavedPreset,
  type SiteRule
} from "./schemas";

const SYNC_KEYS = {
  presets: "aw:sync:presets",
  providerMode: "aw:sync:providerMode"
} as const;

const LOCAL_KEYS = {
  siteRules: "aw:local:siteRules",
  tabState: (tabId: number) => `aw:local:tab:${tabId}`,
  instrumentation: "aw:local:instrumentation",
  runtimeLogs: "aw:local:runtimeLogs"
} as const;

const MAX_RUNTIME_LOGS = 1200;

export class ExtensionStorage {
  async getPresets(): Promise<SavedPreset[]> {
    const raw = (await chrome.storage.sync.get(SYNC_KEYS.presets))[SYNC_KEYS.presets] ?? [];
    return SavedPresetSchema.array().parse(raw);
  }

  async getPresetById(id: string): Promise<SavedPreset | null> {
    const presets = await this.getPresets();
    return presets.find((preset) => preset.id === id) ?? null;
  }

  async setPresets(presets: SavedPreset[]): Promise<void> {
    await chrome.storage.sync.set({ [SYNC_KEYS.presets]: presets });
  }

  async getProviderMode(): Promise<ProviderMode> {
    const raw = (await chrome.storage.sync.get(SYNC_KEYS.providerMode))[SYNC_KEYS.providerMode];
    const parsed = ProviderModeSchema.safeParse(raw);
    return parsed.success ? parsed.data : "deterministic";
  }

  async setProviderMode(value: ProviderMode): Promise<void> {
    await chrome.storage.sync.set({ [SYNC_KEYS.providerMode]: value });
  }

  async getSiteRules(): Promise<SiteRule[]> {
    const raw = (await chrome.storage.local.get(LOCAL_KEYS.siteRules))[LOCAL_KEYS.siteRules] ?? [];
    return SiteRuleSchema.array().parse(raw);
  }

  async upsertSiteRule(rule: SiteRule): Promise<void> {
    const rules = await this.getSiteRules();
    const idx = rules.findIndex((candidate) => candidate.id === rule.id);
    if (idx >= 0) rules[idx] = rule;
    else rules.push(rule);
    await chrome.storage.local.set({ [LOCAL_KEYS.siteRules]: rules });
  }

  async matchSiteRule(url: string): Promise<SiteRule | null> {
    const domain = normalizeDomain(url);
    if (!domain) return null;
    const rules = await this.getSiteRules();
    return (
      rules.find((rule) => {
        const candidate = normalizeDomain(rule.domain);
        return domain === candidate || domain.endsWith(`.${candidate}`);
      }) ?? null
    );
  }

  async getTabState(tabId: number): Promise<ExtensionTabState | null> {
    const key = LOCAL_KEYS.tabState(tabId);
    const raw = (await chrome.storage.local.get(key))[key];
    if (!raw) return null;
    return ExtensionTabStateSchema.parse(raw);
  }

  async setTabState(state: ExtensionTabState): Promise<void> {
    const key = LOCAL_KEYS.tabState(state.tabId);
    await chrome.storage.local.set({ [key]: state });
  }

  async appendInstrumentationEvent(event: InstrumentationEvent): Promise<void> {
    const raw = (await chrome.storage.local.get(LOCAL_KEYS.instrumentation))[LOCAL_KEYS.instrumentation] ?? [];
    const events = InstrumentationEventSchema.array().parse(raw);
    events.push(event);
    await chrome.storage.local.set({ [LOCAL_KEYS.instrumentation]: events });
  }

  async listInstrumentationEvents(): Promise<InstrumentationEvent[]> {
    const raw = (await chrome.storage.local.get(LOCAL_KEYS.instrumentation))[LOCAL_KEYS.instrumentation] ?? [];
    return InstrumentationEventSchema.array().parse(raw);
  }

  async appendRuntimeLog(entry: RuntimeLogEntry): Promise<void> {
    const raw = (await chrome.storage.local.get(LOCAL_KEYS.runtimeLogs))[LOCAL_KEYS.runtimeLogs] ?? [];
    const logs = RuntimeLogEntrySchema.array().parse(raw);
    logs.push(entry);
    await chrome.storage.local.set({ [LOCAL_KEYS.runtimeLogs]: logs.slice(-MAX_RUNTIME_LOGS) });
  }

  async listRuntimeLogs(): Promise<RuntimeLogEntry[]> {
    const raw = (await chrome.storage.local.get(LOCAL_KEYS.runtimeLogs))[LOCAL_KEYS.runtimeLogs] ?? [];
    return RuntimeLogEntrySchema.array().parse(raw);
  }
}

const normalizeDomain = (value: string): string => {
  try {
    const maybeUrl = value.includes("://") ? new URL(value).hostname : value;
    return maybeUrl.replace(/^www\./, "").toLowerCase();
  } catch {
    return value.replace(/^www\./, "").toLowerCase();
  }
};
