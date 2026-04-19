import { z } from "zod";
import { TRANSFORMATION_PROMPT } from "@/ai/prompts/templates";
import { ActionProposalSchema, type AccessibilityTokens, type ActionProposal, type ConversationTurn } from "@/shared/schemas";
import type { ModelProvider } from "@/ai/providers/types";

const TransformationResponseSchema = z.object({
  actions: z.array(ActionProposalSchema).max(8)
});

export type TransformationInput = {
  profile: {
    title: string;
    baselineIntent: string;
    priorities: string[];
    suggestedPromptHints: string[];
  };
  page: {
    summary: string;
    primaryContentSelectors: string[];
    distractionSelectors: string[];
    cautionSelectors: string[];
    mainRegions: Array<{
      id: string;
      type: string;
      selectors: string[];
      confidence: number;
      notes: string[];
    }>;
    metrics: {
      complexity: number;
      readability: number;
      motion: number;
      contrastRisk: number;
      formComplexity: number;
      landmarkCoverage: number;
    };
    insights: string[];
  };
  history: ConversationTurn[];
  latestUserRequest: string;
  tokens: AccessibilityTokens;
};

export const runTransformationAgent = async (
  provider: ModelProvider,
  input: TransformationInput
): Promise<ActionProposal[]> => {
  const userInput = JSON.stringify({
    profile: input.profile,
    page: input.page,
    history: input.history.slice(-6).map((turn) => ({ role: turn.role, text: turn.text })),
    latestUserRequest: input.latestUserRequest,
    tokens: input.tokens
  });

  const result = await provider.generate({
    systemPrompt: TRANSFORMATION_PROMPT,
    userInput,
    responseFormat: "json"
  });

  const parsedJson = JSON.parse(result.text) as unknown;
  const parsed = TransformationResponseSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new Error("AI_BAD_RESPONSE: proposed actions did not match schema.");
  }

  return parsed.data.actions;
};
