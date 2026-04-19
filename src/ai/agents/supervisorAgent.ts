import {
  AgentPlanSchema,
  type AccessibilityTokens,
  type AgentPlan,
  type ConversationTurn,
  type PageMap,
  type ProfileType
} from "@/shared/schemas";
import { describeAction } from "@/shared/utils";
import { runPageAnalysisAgent } from "./pageAnalysisAgent";
import { runProfileAgent } from "./profileAgent";
import { runTransformationAgent } from "./transformationAgent";
import { runValidationAgent } from "./validationAgent";
import type { ModelProvider } from "@/ai/providers/types";

export type SupervisorInput = {
  profile: ProfileType;
  tokens: AccessibilityTokens;
  pageMap: PageMap;
  history: ConversationTurn[];
  latestUserRequest: string;
  provider: ModelProvider;
};

export type SupervisorOutput = {
  plan: AgentPlan;
  validation: ReturnType<typeof runValidationAgent>;
};

export const runSupervisorAgent = async (input: SupervisorInput): Promise<SupervisorOutput> => {
  const profile = runProfileAgent(input.profile);
  const page = runPageAnalysisAgent(input.pageMap);
  const transformed = await runTransformationAgent(input.provider, {
    profile,
    page,
    history: input.history,
    latestUserRequest: input.latestUserRequest,
    tokens: input.tokens
  });
  const validation = runValidationAgent(transformed, input.pageMap);
  const mergedProposal =
    validation.status === "approved"
      ? transformed
      : validation.status === "revised"
      ? validation.revisedActions
      : [];

  const averageConfidence =
    mergedProposal.length > 0
      ? mergedProposal.reduce((acc, action) => acc + action.confidence, 0) / mergedProposal.length
      : validation.status === "rejected"
      ? 0.16
      : 0.28;

  const comparisonSummary =
    mergedProposal.length > 0
      ? mergedProposal.map((action) => describeAction(action))
      : ["No live preview was prepared because the request could not be turned into a safe, reversible proposal."];

  const safetyNotes = [
    validation.summary,
    ...validation.issues.slice(0, 3).map((issue) => issue.message)
  ].filter(Boolean);

  const requestSummary = buildRequestSummary(input.latestUserRequest, profile.title, page.summary);

  const explanation =
    validation.status === "rejected"
      ? "The assistant declined to prepare a preview because the request translated into risky or unsupported changes."
      : `Prepared ${mergedProposal.length} reversible change${mergedProposal.length === 1 ? "" : "s"} using ${profile.title} priorities, the live page structure, and your latest request.`;

  const plan = AgentPlanSchema.parse({
    steps: [
      {
        agent: "profile",
        reason: "Load baseline accessibility priorities for the selected profile.",
        expectedOutput: "Profile intent, priorities, and refinement hints."
      },
      {
        agent: "pageAnalysis",
        reason: "Summarize the page's primary content, distractions, and caution regions.",
        expectedOutput: "Structured page context with selectors, metrics, and risk cues."
      },
      {
        agent: "transformation",
        reason: "Generate allowed, reversible action proposals from structured context only.",
        expectedOutput: "Schema-valid action list with rationale and confidence."
      },
      {
        agent: "validation",
        reason: "Reject unsafe selectors, contradictions, excessive scope, and unsupported targeting.",
        expectedOutput: "Approved or revised proposal with uncertainty and review notes."
      }
    ],
    mergedProposal,
    confidence: Math.max(0.16, Math.min(0.96, averageConfidence)),
    explanation,
    requestSummary,
    safetyNotes,
    comparisonSummary
  });

  return { plan, validation };
};

const buildRequestSummary = (request: string, profileTitle: string, pageSummary: string): string => {
  const trimmedRequest = request.trim().replace(/\s+/g, " ");
  const shortRequest = trimmedRequest.length > 140 ? `${trimmedRequest.slice(0, 137)}...` : trimmedRequest;
  const shortPageSummary = pageSummary.length > 120 ? `${pageSummary.slice(0, 117)}...` : pageSummary;
  return `You asked for "${shortRequest}" while working in the ${profileTitle} profile. The current page looks like: ${shortPageSummary}`;
};
