import { PROFILE_DEFINITIONS } from "@/shared/profiles";
import type { ProfileType } from "@/shared/schemas";

export type ProfileAgentOutput = {
  profile: ProfileType;
  title: string;
  priorities: string[];
  baselineIntent: string;
  suggestedPromptHints: string[];
};

export const runProfileAgent = (profile: ProfileType): ProfileAgentOutput => {
  const definition = PROFILE_DEFINITIONS[profile];
  return {
    profile,
    title: definition.title,
    priorities: definition.priorities,
    baselineIntent: definition.summary,
    suggestedPromptHints: definition.suggestedPrompts
  };
};
