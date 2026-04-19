import { z } from "zod";

const TimestampSchema = z.number().int().nonnegative();
const SelectorArraySchema = z.array(z.string().min(1)).max(120).default([]);
const EmptyObjectSchema = z.object({}).strict().default({});
const LevelSchema = z.number().min(0).max(1);
const ContrastModeSchema = z.enum(["default", "enhanced", "high", "calm"]);
const DyslexiaFontFamilySchema = z.enum(["system", "opendyslexic", "lexend"]);

export const ProfileTypeSchema = z.enum([
  "dyslexia",
  "adhd",
  "impairedVision",
  "sensorySensitivity",
  "cognitiveOverload"
]);

export const ProviderModeSchema = z.enum(["deterministic", "cloud"]);

export const ProviderReasonCodeSchema = z.enum([
  "READY",
  "MODE_DISABLED",
  "MISSING_CONFIG",
  "OFFLINE",
  "UNAVAILABLE"
]);

export const ProviderStatusSchema = z.object({
  mode: ProviderModeSchema,
  available: z.boolean(),
  label: z.string(),
  reasonCode: ProviderReasonCodeSchema,
  reason: z.string()
});

export const AccessibilityTokensSchema = z.object({
  fontScale: z.number().min(0.8).max(2.2).default(1),
  lineHeight: z.number().min(1).max(2.2).default(1.5),
  letterSpacing: z.number().min(0).max(0.2).default(0.01),
  wordSpacing: z.number().min(0).max(0.5).default(0.08),
  maxLineWidth: z.number().min(35).max(120).default(75),
  contrastMode: ContrastModeSchema.default("default"),
  lowStimulusMode: z.boolean().default(false),
  motionReduction: LevelSchema.default(0),
  focusMode: z.boolean().default(false),
  focusIntensity: LevelSchema.default(0.4),
  headingEmphasis: LevelSchema.default(0.3),
  targetSizeBoost: LevelSchema.default(0.1),
  navSimplification: LevelSchema.default(0),
  clutterReduction: LevelSchema.default(0),
  summaryDensity: LevelSchema.default(0),
  plainLanguageAssist: z.boolean().default(false),
  readingGuideEnabled: z.boolean().default(false),
  dyslexiaFontFamily: DyslexiaFontFamilySchema.default("system"),
  linkVisibility: LevelSchema.default(0.2),
  progressiveDisclosure: LevelSchema.default(0)
});

export const PageRegionTypeSchema = z.enum([
  "main",
  "article",
  "nav",
  "sidebar",
  "banner",
  "sticky",
  "media",
  "form",
  "footer",
  "modal",
  "section",
  "unknown"
]);

export const PageRegionSchema = z.object({
  id: z.string(),
  type: PageRegionTypeSchema,
  selectors: SelectorArraySchema,
  textDensity: z.number().min(0).max(1),
  linkDensity: z.number().min(0).max(1),
  interactiveDensity: z.number().min(0).max(1),
  wordCount: z.number().int().nonnegative(),
  headingCount: z.number().int().nonnegative(),
  isFixed: z.boolean(),
  isVisible: z.boolean(),
  confidence: z.number().min(0).max(1),
  notes: z.array(z.string()).default([])
});

export const PageMapSchema = z.object({
  title: z.string(),
  url: z.string().url(),
  domain: z.string(),
  generatedAt: TimestampSchema,
  regions: z.array(PageRegionSchema),
  headingTrail: z.array(z.string()).default([]),
  primaryContentSelectors: SelectorArraySchema,
  distractionSelectors: SelectorArraySchema,
  cautionSelectors: SelectorArraySchema,
  headingHierarchyScore: z.number().min(0).max(1),
  paragraphDensity: z.number().min(0).max(1),
  mediaDensity: z.number().min(0).max(1),
  motionSignals: z.number().min(0).max(1),
  contrastRiskScore: z.number().min(0).max(1).default(0),
  formComplexityScore: z.number().min(0).max(1).default(0),
  landmarkCoverageScore: z.number().min(0).max(1).default(0),
  complexityScore: z.number().min(0).max(1),
  likelyDistractions: z.array(z.string()).default([]),
  insights: z.array(z.string()).default([]),
  readabilityScore: z.number().min(0).max(1),
  summary: z.string().default("")
});

export const ActionTypeSchema = z.enum([
  "setTypography",
  "setContrast",
  "reduceMotion",
  "focusMainContent",
  "hideSelectors",
  "collapseSelectors",
  "dimPeripheralContent",
  "simplifyNavigation",
  "adjustSpacing",
  "setReadingGuide",
  "setLinkVisibility",
  "setTargetSize",
  "setColorTheme",
  "emphasizeHeadings",
  "suppressAutoPlayMedia",
  "improveFormReadability",
  "addContentSummaryOverlay",
  "progressiveDisclosure",
  "restoreSelectors"
]);

const ActionRiskSchema = z.enum(["low", "medium", "high"]);
const ActionBaseSchema = z.object({
  id: z.string().min(1),
  rationale: z.string().min(3),
  confidence: z.number().min(0).max(1),
  reversible: z.boolean().default(true),
  risk: ActionRiskSchema.default("low"),
  affectedSelectors: SelectorArraySchema,
  regionIds: z.array(z.string()).default([])
});

const TypographyParamsSchema = z
  .object({
    fontScale: AccessibilityTokensSchema.shape.fontScale.optional(),
    lineHeight: AccessibilityTokensSchema.shape.lineHeight.optional(),
    letterSpacing: AccessibilityTokensSchema.shape.letterSpacing.optional(),
    wordSpacing: AccessibilityTokensSchema.shape.wordSpacing.optional(),
    maxLineWidth: AccessibilityTokensSchema.shape.maxLineWidth.optional(),
    dyslexiaFontFamily: DyslexiaFontFamilySchema.optional()
  })
  .strict()
  .default({});

const SpacingParamsSchema = z
  .object({
    lineHeight: AccessibilityTokensSchema.shape.lineHeight.optional(),
    letterSpacing: AccessibilityTokensSchema.shape.letterSpacing.optional(),
    wordSpacing: AccessibilityTokensSchema.shape.wordSpacing.optional(),
    maxLineWidth: AccessibilityTokensSchema.shape.maxLineWidth.optional()
  })
  .strict()
  .default({});

const ContrastParamsSchema = z
  .object({
    mode: ContrastModeSchema.default("enhanced")
  })
  .strict()
  .default({ mode: "enhanced" });

const ColorThemeParamsSchema = z
  .object({
    theme: ContrastModeSchema.default("calm")
  })
  .strict()
  .default({ theme: "calm" });

const ReadingGuideParamsSchema = z
  .object({
    enabled: z.boolean().default(true)
  })
  .strict()
  .default({ enabled: true });

const FocusParamsSchema = z
  .object({
    intensity: LevelSchema.optional()
  })
  .strict()
  .default({});

const LevelParamsSchema = z
  .object({
    level: LevelSchema.optional()
  })
  .strict()
  .default({});

const LinkVisibilityParamsSchema = z
  .object({
    strength: LevelSchema.optional()
  })
  .strict()
  .default({});

const SummaryOverlayParamsSchema = z
  .object({
    density: LevelSchema.optional(),
    plainLanguage: z.boolean().optional(),
    summary: z.string().min(3).max(400).optional()
  })
  .strict()
  .default({});

const CollapseParamsSchema = z
  .object({
    collapsedHeightRem: z.number().min(1.5).max(12).optional()
  })
  .strict()
  .default({});

const SetTypographyActionSchema = ActionBaseSchema.extend({
  type: z.literal("setTypography"),
  params: TypographyParamsSchema
});

const SetContrastActionSchema = ActionBaseSchema.extend({
  type: z.literal("setContrast"),
  params: ContrastParamsSchema
});

const ReduceMotionActionSchema = ActionBaseSchema.extend({
  type: z.literal("reduceMotion"),
  params: LevelParamsSchema
});

const FocusMainContentActionSchema = ActionBaseSchema.extend({
  type: z.literal("focusMainContent"),
  params: FocusParamsSchema
});

const HideSelectorsActionSchema = ActionBaseSchema.extend({
  type: z.literal("hideSelectors"),
  params: EmptyObjectSchema
});

const CollapseSelectorsActionSchema = ActionBaseSchema.extend({
  type: z.literal("collapseSelectors"),
  params: CollapseParamsSchema
});

const DimPeripheralContentActionSchema = ActionBaseSchema.extend({
  type: z.literal("dimPeripheralContent"),
  params: LevelParamsSchema
});

const SimplifyNavigationActionSchema = ActionBaseSchema.extend({
  type: z.literal("simplifyNavigation"),
  params: LevelParamsSchema
});

const AdjustSpacingActionSchema = ActionBaseSchema.extend({
  type: z.literal("adjustSpacing"),
  params: SpacingParamsSchema
});

const SetReadingGuideActionSchema = ActionBaseSchema.extend({
  type: z.literal("setReadingGuide"),
  params: ReadingGuideParamsSchema
});

const SetLinkVisibilityActionSchema = ActionBaseSchema.extend({
  type: z.literal("setLinkVisibility"),
  params: LinkVisibilityParamsSchema
});

const SetTargetSizeActionSchema = ActionBaseSchema.extend({
  type: z.literal("setTargetSize"),
  params: LevelParamsSchema
});

const SetColorThemeActionSchema = ActionBaseSchema.extend({
  type: z.literal("setColorTheme"),
  params: ColorThemeParamsSchema
});

const EmphasizeHeadingsActionSchema = ActionBaseSchema.extend({
  type: z.literal("emphasizeHeadings"),
  params: LevelParamsSchema
});

const SuppressAutoplayMediaActionSchema = ActionBaseSchema.extend({
  type: z.literal("suppressAutoPlayMedia"),
  params: EmptyObjectSchema
});

const ImproveFormReadabilityActionSchema = ActionBaseSchema.extend({
  type: z.literal("improveFormReadability"),
  params: LevelParamsSchema
});

const AddContentSummaryOverlayActionSchema = ActionBaseSchema.extend({
  type: z.literal("addContentSummaryOverlay"),
  params: SummaryOverlayParamsSchema
});

const ProgressiveDisclosureActionSchema = ActionBaseSchema.extend({
  type: z.literal("progressiveDisclosure"),
  params: LevelParamsSchema
});

const RestoreSelectorsActionSchema = ActionBaseSchema.extend({
  type: z.literal("restoreSelectors"),
  params: EmptyObjectSchema
});

export const ActionProposalSchema = z.discriminatedUnion("type", [
  SetTypographyActionSchema,
  SetContrastActionSchema,
  ReduceMotionActionSchema,
  FocusMainContentActionSchema,
  HideSelectorsActionSchema,
  CollapseSelectorsActionSchema,
  DimPeripheralContentActionSchema,
  SimplifyNavigationActionSchema,
  AdjustSpacingActionSchema,
  SetReadingGuideActionSchema,
  SetLinkVisibilityActionSchema,
  SetTargetSizeActionSchema,
  SetColorThemeActionSchema,
  EmphasizeHeadingsActionSchema,
  SuppressAutoplayMediaActionSchema,
  ImproveFormReadabilityActionSchema,
  AddContentSummaryOverlayActionSchema,
  ProgressiveDisclosureActionSchema,
  RestoreSelectorsActionSchema
]);

export const ActionValidationIssueSchema = z.object({
  code: z.string(),
  message: z.string(),
  severity: z.enum(["info", "warning", "error"]),
  actionId: z.string().optional()
});

export const ActionValidationResultSchema = z.object({
  status: z.enum(["approved", "revised", "rejected"]),
  revisedActions: z.array(ActionProposalSchema).default([]),
  issues: z.array(ActionValidationIssueSchema).default([]),
  uncertainty: z.number().min(0).max(1).default(0),
  summary: z.string().default("")
});

export const ConversationTurnSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system"]),
  text: z.string(),
  timestamp: TimestampSchema,
  attachedActionIds: z.array(z.string()).default([])
});

export const AgentStepSchema = z.object({
  agent: z.enum(["supervisor", "profile", "pageAnalysis", "transformation", "validation"]),
  reason: z.string(),
  expectedOutput: z.string()
});

export const AgentPlanSchema = z.object({
  steps: z.array(AgentStepSchema),
  mergedProposal: z.array(ActionProposalSchema),
  confidence: z.number().min(0).max(1),
  explanation: z.string(),
  requestSummary: z.string().default(""),
  safetyNotes: z.array(z.string()).default([]),
  comparisonSummary: z.array(z.string()).default([])
});

export const ActionSourceSchema = z.enum([
  "profile",
  "manual",
  "ai",
  "preset",
  "siteRule",
  "system"
]);

export const PatchModeSchema = z.enum(["committed", "preview"]);

export const PatchStatusSchema = z.enum(["active", "undone", "rejected", "failed"]);

export const ActionExecutionSkipSchema = z.object({
  actionId: z.string(),
  reasonCode: z
    .enum([
      "NO_SAFE_SELECTOR",
      "SENSITIVE_SELECTOR_BLOCKED",
      "SELECTOR_NOT_FOUND",
      "MATCH_CAP_REACHED",
      "SENSITIVE_NODE_BLOCKED",
      "MALFORMED_SELECTOR",
      "RUNTIME_SUPPRESSED",
      "UNSUPPORTED_ACTION",
      "UNKNOWN"
    ])
    .default("UNKNOWN"),
  reason: z.string(),
  phase: z.enum(["committed", "preview"])
});

export const ActionSelectorDiagnosticSchema = z.object({
  actionId: z.string(),
  actionType: ActionTypeSchema,
  phase: z.enum(["committed", "preview"]),
  selector: z.string(),
  matched: z.number().int().nonnegative().default(0),
  applied: z.number().int().nonnegative().default(0),
  blocked: z.number().int().nonnegative().default(0),
  truncated: z.boolean().default(false),
  fromShadowDom: z.boolean().default(false),
  notes: z.array(z.string()).default([])
});

export const ActionExecutionDiagnosticsSchema = z.object({
  selectorDiagnostics: z.array(ActionSelectorDiagnosticSchema).default([]),
  counters: z
    .object({
      selectorNotFound: z.number().int().nonnegative().default(0),
      sensitiveBlocked: z.number().int().nonnegative().default(0),
      matchCapReached: z.number().int().nonnegative().default(0),
      malformedSelector: z.number().int().nonnegative().default(0),
      runtimeSuppressed: z.number().int().nonnegative().default(0),
      shadowDomMatches: z.number().int().nonnegative().default(0)
    })
    .default({}),
  replay: z
    .object({
      pending: z.boolean().default(false),
      suppressionActive: z.boolean().default(false),
      suppressionMsRemaining: z.number().int().nonnegative().default(0)
    })
    .optional()
});

export const AppliedPatchSchema = z.object({
  id: z.string(),
  tabId: z.number(),
  url: z.string(),
  timestamp: TimestampSchema,
  source: ActionSourceSchema,
  mode: PatchModeSchema.default("committed"),
  status: PatchStatusSchema.default("active"),
  label: z.string().default("Change"),
  explanation: z.string().default(""),
  actions: z.array(ActionProposalSchema).default([]),
  effectiveActions: z.array(ActionProposalSchema).default([]),
  skipped: z.array(ActionExecutionSkipSchema).default([]),
  previousProfile: ProfileTypeSchema.nullable().default(null),
  nextProfile: ProfileTypeSchema.nullable().default(null),
  previousPresetId: z.string().nullable().default(null),
  nextPresetId: z.string().nullable().default(null),
  previousResolvedSiteRuleId: z.string().nullable().default(null),
  nextResolvedSiteRuleId: z.string().nullable().default(null),
  previousTokens: AccessibilityTokensSchema,
  nextTokens: AccessibilityTokensSchema,
  previousActions: z.array(ActionProposalSchema).default([]),
  nextActions: z.array(ActionProposalSchema).default([]),
  replayKey: z.string().default(""),
  providerMode: ProviderModeSchema.optional()
});

export const ActionExecutionReportSchema = z.object({
  appliedCommittedActionIds: z.array(z.string()).default([]),
  appliedPreviewActionIds: z.array(z.string()).default([]),
  skipped: z.array(ActionExecutionSkipSchema).default([]),
  diagnostics: ActionExecutionDiagnosticsSchema.default({})
});

export const SiteRuleSchema = z.object({
  id: z.string(),
  domain: z.string(),
  profile: ProfileTypeSchema.nullable(),
  tokens: AccessibilityTokensSchema,
  actions: z.array(ActionProposalSchema).default([]),
  autoApply: z.boolean().default(false),
  updatedAt: TimestampSchema
});

export const SavedPresetSchema = z.object({
  id: z.string(),
  name: z.string().min(2),
  profileBase: ProfileTypeSchema.nullable(),
  tokens: AccessibilityTokensSchema,
  actions: z.array(ActionProposalSchema).default([]),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema
});

export const InstrumentationEventTypeSchema = z.enum([
  "session_started",
  "profile_selected",
  "profile_applied",
  "customization_changed",
  "chat_prompt_sent",
  "chat_proposal_returned",
  "preview_shown",
  "preview_applied",
  "preview_rejected",
  "actions_applied",
  "action_undone",
  "action_redone",
  "reset_invoked",
  "site_rule_saved",
  "site_rule_auto_applied",
  "preset_applied",
  "manual_tweak_after_ai",
  "provider_mode_changed",
  "session_satisfied",
  "validation_rejected",
  "validation_revised"
]);

export const InstrumentationEventSchema = z.object({
  id: z.string(),
  type: InstrumentationEventTypeSchema,
  timestamp: TimestampSchema,
  tabId: z.number().optional(),
  domain: z.string().optional(),
  payload: z.record(z.unknown()).default({})
});

export const RuntimeLogLevelSchema = z.enum(["debug", "info", "warn", "error"]);

export const RuntimeLogEntrySchema = z.object({
  id: z.string(),
  timestamp: TimestampSchema,
  level: RuntimeLogLevelSchema,
  scope: z.string().min(1),
  event: z.string().min(1),
  context: z.record(z.unknown()).default({})
});

export const SessionStateSchema = z.object({
  startedAt: TimestampSchema,
  lastInteractionAt: TimestampSchema,
  lastAiProposalAt: TimestampSchema.nullable().default(null),
  lastPreviewAt: TimestampSchema.nullable().default(null),
  lastAppliedAt: TimestampSchema.nullable().default(null),
  satisfiedAt: TimestampSchema.nullable().default(null),
  manualTweaksAfterAi: z.number().int().nonnegative().default(0)
});

export const ExtensionTabStateSchema = z.object({
  tabId: z.number(),
  url: z.string().default(""),
  domain: z.string().default(""),
  activeProfile: ProfileTypeSchema.nullable().default(null),
  activePresetId: z.string().nullable().default(null),
  resolvedSiteRuleId: z.string().nullable().default(null),
  tokens: AccessibilityTokensSchema,
  pageMap: PageMapSchema.nullable().default(null),
  lastExecutionDiagnostics: ActionExecutionDiagnosticsSchema.nullable().default(null),
  appliedActions: z.array(ActionProposalSchema).default([]),
  previewActions: z.array(ActionProposalSchema).default([]),
  patches: z.array(AppliedPatchSchema).default([]),
  historyIndex: z.number().int().min(-1).default(-1),
  conversation: z.array(ConversationTurnSchema).default([]),
  providerMode: ProviderModeSchema.default("deterministic"),
  providerStatus: ProviderStatusSchema.default({
    mode: "deterministic",
    available: false,
    label: "Deterministic Controls",
    reasonCode: "MODE_DISABLED",
    reason: "The assistant is disabled until you explicitly enable the cloud route."
  }),
  session: SessionStateSchema,
  lastUpdated: TimestampSchema
});

export type ProfileType = z.infer<typeof ProfileTypeSchema>;
export type ProviderMode = z.infer<typeof ProviderModeSchema>;
export type ProviderReasonCode = z.infer<typeof ProviderReasonCodeSchema>;
export type ProviderStatus = z.infer<typeof ProviderStatusSchema>;
export type AccessibilityTokens = z.infer<typeof AccessibilityTokensSchema>;
export type PageRegion = z.infer<typeof PageRegionSchema>;
export type PageMap = z.infer<typeof PageMapSchema>;
export type ActionType = z.infer<typeof ActionTypeSchema>;
export type ActionProposal = z.infer<typeof ActionProposalSchema>;
export type ActionProposalOf<T extends ActionType> = Extract<ActionProposal, { type: T }>;
export type ActionValidationIssue = z.infer<typeof ActionValidationIssueSchema>;
export type ActionValidationResult = z.infer<typeof ActionValidationResultSchema>;
export type ConversationTurn = z.infer<typeof ConversationTurnSchema>;
export type AgentStep = z.infer<typeof AgentStepSchema>;
export type AgentPlan = z.infer<typeof AgentPlanSchema>;
export type ActionSource = z.infer<typeof ActionSourceSchema>;
export type PatchMode = z.infer<typeof PatchModeSchema>;
export type PatchStatus = z.infer<typeof PatchStatusSchema>;
export type ActionExecutionSkip = z.infer<typeof ActionExecutionSkipSchema>;
export type ActionSelectorDiagnostic = z.infer<typeof ActionSelectorDiagnosticSchema>;
export type ActionExecutionDiagnostics = z.infer<typeof ActionExecutionDiagnosticsSchema>;
export type AppliedPatch = z.infer<typeof AppliedPatchSchema>;
export type ActionExecutionReport = z.infer<typeof ActionExecutionReportSchema>;
export type SiteRule = z.infer<typeof SiteRuleSchema>;
export type SavedPreset = z.infer<typeof SavedPresetSchema>;
export type InstrumentationEvent = z.infer<typeof InstrumentationEventSchema>;
export type RuntimeLogLevel = z.infer<typeof RuntimeLogLevelSchema>;
export type RuntimeLogEntry = z.infer<typeof RuntimeLogEntrySchema>;
export type SessionState = z.infer<typeof SessionStateSchema>;
export type ExtensionTabState = z.infer<typeof ExtensionTabStateSchema>;

export const DEFAULT_TOKENS: AccessibilityTokens = AccessibilityTokensSchema.parse({});
