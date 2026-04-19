import { z } from "zod";
import {
  ActionExecutionReportSchema,
  ActionProposalSchema,
  ActionSourceSchema,
  ActionValidationResultSchema,
  AccessibilityTokensSchema,
  AgentPlanSchema,
  ExtensionTabStateSchema,
  InstrumentationEventSchema,
  PageMapSchema,
  ProfileTypeSchema,
  ProviderModeSchema,
  SavedPresetSchema,
  SiteRuleSchema
} from "./schemas";

export const RequestMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("aw:get-tab-state"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:analyze-page"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:get-page-map"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:apply-profile"), tabId: z.number(), profile: ProfileTypeSchema }),
  z.object({ kind: z.literal("aw:apply-preset"), tabId: z.number(), presetId: z.string() }),
  z.object({ kind: z.literal("aw:apply-actions"), tabId: z.number(), source: ActionSourceSchema, actions: z.array(ActionProposalSchema) }),
  z.object({ kind: z.literal("aw:preview-actions"), tabId: z.number(), actions: z.array(ActionProposalSchema) }),
  z.object({ kind: z.literal("aw:clear-preview"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:apply-preview"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:update-tokens"), tabId: z.number(), source: ActionSourceSchema, tokens: AccessibilityTokensSchema }),
  z.object({ kind: z.literal("aw:undo"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:redo"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:reset"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:chat-request"), tabId: z.number(), text: z.string().min(1) }),
  z.object({ kind: z.literal("aw:set-provider-mode"), mode: ProviderModeSchema }),
  z.object({ kind: z.literal("aw:list-site-rules") }),
  z.object({ kind: z.literal("aw:save-site-rule"), rule: SiteRuleSchema }),
  z.object({ kind: z.literal("aw:list-presets") }),
  z.object({ kind: z.literal("aw:save-preset"), preset: SavedPresetSchema }),
  z.object({ kind: z.literal("aw:mark-session-satisfied"), tabId: z.number() }),
  z.object({ kind: z.literal("aw:export-instrumentation") }),
  z.object({ kind: z.literal("aw:log-event"), event: InstrumentationEventSchema }),
  z.object({
    kind: z.literal("aw:sync-session-state"),
    tabId: z.number(),
    tokens: AccessibilityTokensSchema,
    committedActions: z.array(ActionProposalSchema),
    previewActions: z.array(ActionProposalSchema),
    pageMap: PageMapSchema.nullable().optional()
  }),
  z.object({ kind: z.literal("aw:page-map-heartbeat"), pageMap: PageMapSchema, href: z.string().url() })
]);

export const ResponseMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("aw:tab-state"), state: ExtensionTabStateSchema }),
  z.object({ kind: z.literal("aw:page-map"), pageMap: PageMapSchema }),
  z.object({ kind: z.literal("aw:agent-plan"), plan: AgentPlanSchema, validation: ActionValidationResultSchema }),
  z.object({ kind: z.literal("aw:apply-report"), report: ActionExecutionReportSchema }),
  z.object({ kind: z.literal("aw:site-rules"), rules: z.array(SiteRuleSchema) }),
  z.object({ kind: z.literal("aw:presets"), presets: z.array(SavedPresetSchema) }),
  z.object({ kind: z.literal("aw:instrumentation-export"), payload: z.string() }),
  z.object({ kind: z.literal("aw:ok") }),
  z.object({ kind: z.literal("aw:error"), code: z.string(), message: z.string() })
]);

export type RequestMessage = z.infer<typeof RequestMessageSchema>;
export type ResponseMessage = z.infer<typeof ResponseMessageSchema>;

export const isAwRequest = (value: unknown): value is RequestMessage =>
  RequestMessageSchema.safeParse(value).success;

export const isAwResponse = (value: unknown): value is ResponseMessage =>
  ResponseMessageSchema.safeParse(value).success;
