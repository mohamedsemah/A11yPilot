import type { ActionProposal, ActionValidationResult, PageMap } from "@/shared/schemas";
import { validateActionSafety } from "@/ai/safety/policy";

export const runValidationAgent = (actions: ActionProposal[], pageMap: PageMap): ActionValidationResult => {
  return validateActionSafety(actions, pageMap);
};
