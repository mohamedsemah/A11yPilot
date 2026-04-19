import { runSupervisorAgent } from "@/ai/agents/supervisorAgent";
import { CloudProvider } from "@/ai/providers/cloudProvider";
import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import type { ModelProvider } from "@/ai/providers/types";
import type { ExtensionTabState, PageMap, ProviderMode, ProviderStatus } from "@/shared/schemas";

export class AiRouteError extends Error {
  constructor(public readonly code: "AI_CONFIG_MISSING" | "AI_UNAVAILABLE" | "AI_BAD_RESPONSE", message: string) {
    super(message);
  }
}

export class AiOrchestrator {
  private readonly cloudProvider: ModelProvider | null;
  private readonly cloudModel: string;
  private readonly runtimeLogger: RuntimeLogger;

  constructor(runtimeLogger?: RuntimeLogger) {
    this.runtimeLogger = runtimeLogger ?? new RuntimeLogger("background/ai");
    const endpoint = import.meta.env.VITE_AI_ENDPOINT as string | undefined;
    const apiKey = import.meta.env.VITE_AI_API_KEY as string | undefined;
    const model = (import.meta.env.VITE_AI_MODEL as string | undefined) ?? "gpt-5";
    const allowDirectCloud = (import.meta.env.VITE_ENABLE_UNSAFE_DIRECT_CLOUD as string | undefined) === "true";

    this.cloudModel = model;
    this.cloudProvider = endpoint && apiKey && allowDirectCloud ? new CloudProvider({ endpoint, apiKey, model }) : null;
    this.runtimeLogger.info("orchestrator-initialized", {
      cloudConfigured: Boolean(this.cloudProvider),
      model: this.cloudModel,
      directCloudEnabled: allowDirectCloud
    });
  }

  getProviderStatus(mode: ProviderMode): ProviderStatus {
    this.runtimeLogger.debug("provider-status-requested", { mode });
    if (mode === "deterministic") {
      return {
        mode,
        available: false,
        label: "Deterministic Controls",
        reasonCode: "MODE_DISABLED",
        reason: "The assistant is disabled until you explicitly enable the cloud route."
      };
    }

    return this.cloudProvider
      ? {
          mode,
          available: true,
          label: `Cloud Assistant (${this.cloudModel})`,
          reasonCode: "READY",
          reason: "Only a structured page summary and typed action proposal are exchanged with the provider."
        }
      : {
          mode,
          available: false,
          label: `Cloud Assistant (${this.cloudModel})`,
          reasonCode: "MISSING_CONFIG",
          reason: "Set VITE_AI_ENDPOINT, VITE_AI_API_KEY, and VITE_ENABLE_UNSAFE_DIRECT_CLOUD=true to enable the cloud route."
        };
  }

  getProviderName(mode: ProviderMode): string {
    return mode === "cloud" ? `cloud:${this.cloudModel}` : "deterministic";
  }

  async processChatRequest(input: {
    state: ExtensionTabState;
    pageMap: PageMap;
    userText: string;
  }) {
    this.runtimeLogger.info("chat-request-started", {
      tabId: input.state.tabId,
      mode: input.state.providerMode,
      profile: input.state.activeProfile,
      conversationTurns: input.state.conversation.length,
      pageDomain: input.pageMap.domain,
      promptLength: input.userText.length
    });
    const provider = this.resolveProvider(input.state.providerMode);
    try {
      const result = await runSupervisorAgent({
        profile: input.state.activeProfile ?? "cognitiveOverload",
        tokens: input.state.tokens,
        pageMap: input.pageMap,
        history: input.state.conversation,
        latestUserRequest: input.userText,
        provider
      });
      this.runtimeLogger.info("chat-request-finished", {
        tabId: input.state.tabId,
        validationStatus: result.validation.status,
        proposalCount: result.plan.mergedProposal.length,
        confidence: result.plan.confidence
      });
      return result;
    } catch (error) {
      this.runtimeLogger.error("chat-request-failed", {
        tabId: input.state.tabId,
        error
      });
      if (error instanceof SyntaxError) {
        throw new AiRouteError("AI_BAD_RESPONSE", "The provider returned invalid JSON.");
      }
      if (error instanceof Error && error.message.startsWith("AI_BAD_RESPONSE")) {
        throw new AiRouteError("AI_BAD_RESPONSE", error.message.replace("AI_BAD_RESPONSE: ", ""));
      }
      if (error instanceof Error) {
        throw new AiRouteError("AI_UNAVAILABLE", error.message);
      }
      throw new AiRouteError("AI_UNAVAILABLE", "The assistant request failed.");
    }
  }

  private resolveProvider(mode: ProviderMode): ModelProvider {
    if (mode === "deterministic") {
      this.runtimeLogger.warn("provider-resolution-blocked", { mode, reason: "deterministic-mode" });
      throw new AiRouteError("AI_UNAVAILABLE", "The assistant is disabled in deterministic-only mode.");
    }

    if (!this.cloudProvider) {
      this.runtimeLogger.warn("provider-resolution-blocked", { mode, reason: "missing-cloud-config" });
      throw new AiRouteError(
        "AI_CONFIG_MISSING",
        "Cloud AI is not configured. Set VITE_AI_ENDPOINT, VITE_AI_API_KEY, and VITE_ENABLE_UNSAFE_DIRECT_CLOUD=true."
      );
    }

    this.runtimeLogger.debug("provider-resolved", { mode, provider: "cloud", model: this.cloudModel });
    return this.cloudProvider;
  }
}
