import { PROFILE_DEFINITIONS } from "./profiles";
import { ActionProposalSchema, type AccessibilityTokens, type ActionProposal, type ActionProposalOf, type ActionType, type ProfileType } from "./schemas";
import { uid } from "./utils";

const createActionProposal = <T extends ActionType>(input: {
  type: T;
  rationale: string;
  params: ActionProposalOf<T>["params"];
  affectedSelectors?: string[];
  confidence?: number;
  risk?: ActionProposal["risk"];
}): ActionProposalOf<T> =>
  ActionProposalSchema.parse({
    id: uid("action"),
    type: input.type,
    params: input.params,
    rationale: input.rationale,
    confidence: input.confidence ?? 0.78,
    reversible: true,
    risk: input.risk ?? "low",
    affectedSelectors: input.affectedSelectors ?? [],
    regionIds: []
  }) as ActionProposalOf<T>;

export const profileToActions = (profile: ProfileType, tokens: AccessibilityTokens): ActionProposal[] => {
  const definition = PROFILE_DEFINITIONS[profile];

  switch (profile) {
    case "dyslexia":
      return [
        createActionProposal({
          type: "setTypography",
          rationale: "Dyslexia mode increases text stability and reading comfort.",
          params: {
            fontScale: tokens.fontScale,
            lineHeight: tokens.lineHeight,
            letterSpacing: tokens.letterSpacing,
            wordSpacing: tokens.wordSpacing,
            maxLineWidth: tokens.maxLineWidth,
            dyslexiaFontFamily: tokens.dyslexiaFontFamily
          }
        }),
        createActionProposal({
          type: "setReadingGuide",
          rationale: "A reading guide helps keep the current line in view.",
          params: { enabled: true }
        }),
        createActionProposal({
          type: "emphasizeHeadings",
          rationale: "Clearer section headings make page structure easier to follow.",
          params: { level: tokens.headingEmphasis }
        })
      ];
    case "adhd":
      return [
        createActionProposal({
          type: "focusMainContent",
          rationale: "Focus mode emphasizes the main content and de-emphasizes side material.",
          params: { intensity: tokens.focusIntensity },
          affectedSelectors: ["main", "[role='main']", "article"]
        }),
        createActionProposal({
          type: "dimPeripheralContent",
          rationale: "Peripheral content is dimmed to reduce visual competition.",
          params: { level: tokens.clutterReduction },
          affectedSelectors: ["aside", "nav", "header", ".sidebar", "[role='complementary']", "[data-testid*='rail']"]
        }),
        createActionProposal({
          type: "progressiveDisclosure",
          rationale: "Sections are collapsed into smaller chunks to support single-task focus.",
          params: { level: tokens.progressiveDisclosure },
          affectedSelectors: ["main section", "article section", "main [data-section]", "article [data-section]"]
        }),
        createActionProposal({
          type: "simplifyNavigation",
          rationale: "Navigation chrome is minimized to reduce distraction load.",
          params: { level: tokens.navSimplification },
          affectedSelectors: ["nav", "header nav", "[role='navigation']"]
        })
      ];
    case "impairedVision":
      return [
        createActionProposal({
          type: "setContrast",
          rationale: "Higher contrast improves overall visual clarity.",
          params: { mode: "high" }
        }),
        createActionProposal({
          type: "setTargetSize",
          rationale: "Larger hit targets improve pointing and tapping accuracy.",
          params: { level: tokens.targetSizeBoost }
        }),
        createActionProposal({
          type: "setLinkVisibility",
          rationale: "Stronger link styling improves link discovery.",
          params: { strength: tokens.linkVisibility }
        }),
        createActionProposal({
          type: "improveFormReadability",
          rationale: "Forms are padded and clarified for easier reading.",
          params: { level: 0.55 }
        }),
        createActionProposal({
          type: "emphasizeHeadings",
          rationale: "Stronger headings improve scannability.",
          params: { level: tokens.headingEmphasis }
        })
      ];
    case "sensorySensitivity":
      return [
        createActionProposal({
          type: "reduceMotion",
          rationale: "Animations and transitions are reduced to lower sensory load.",
          params: { level: tokens.motionReduction }
        }),
        createActionProposal({
          type: "suppressAutoPlayMedia",
          rationale: "Autoplaying media is stopped to reduce unexpected stimuli.",
          params: {}
        }),
        createActionProposal({
          type: "setColorTheme",
          rationale: "A calmer visual theme reduces intensity.",
          params: { theme: "calm" }
        }),
        createActionProposal({
          type: "dimPeripheralContent",
          rationale: "Peripheral banners and sticky elements are softened.",
          params: { level: Math.max(tokens.clutterReduction, 0.35) },
          affectedSelectors: ["aside", "nav", "[role='banner']", ".banner", ".cookie", ".popup", "[data-sticky='true']"]
        })
      ];
    case "cognitiveOverload":
      return [
        createActionProposal({
          type: "addContentSummaryOverlay",
          rationale: "A summary-first overlay gives a quick orientation before details.",
          params: { density: tokens.summaryDensity, plainLanguage: tokens.plainLanguageAssist }
        }),
        createActionProposal({
          type: "progressiveDisclosure",
          rationale: "Content is chunked so the page reveals information in smaller steps.",
          params: { level: tokens.progressiveDisclosure },
          affectedSelectors: ["main section", "article section", "main [data-section]", "article [data-section]", ".accordion", "[role='region']"]
        }),
        createActionProposal({
          type: "simplifyNavigation",
          rationale: "Navigation chrome is compressed to emphasize the primary task path.",
          params: { level: tokens.navSimplification },
          affectedSelectors: ["nav", "header nav", "[role='navigation']", ".breadcrumbs"]
        }),
        createActionProposal({
          type: "dimPeripheralContent",
          rationale: "Tertiary content is de-emphasized to reduce information density.",
          params: { level: tokens.clutterReduction },
          affectedSelectors: ["aside", "footer", ".related", ".recommendations", "[role='complementary']"]
        })
      ];
    default:
      return [
        createActionProposal({
          type: "setTypography",
          rationale: `${definition.title} starts from a more readable text baseline.`,
          params: {
            fontScale: tokens.fontScale,
            lineHeight: tokens.lineHeight
          }
        })
      ];
  }
};

export const syncTokenDrivenActions = (actions: ActionProposal[], tokens: AccessibilityTokens): ActionProposal[] =>
  actions.map((action) => {
    switch (action.type) {
      case "setTypography":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.fontScale !== undefined ? { fontScale: tokens.fontScale } : {}),
            ...(action.params.lineHeight !== undefined ? { lineHeight: tokens.lineHeight } : {}),
            ...(action.params.letterSpacing !== undefined ? { letterSpacing: tokens.letterSpacing } : {}),
            ...(action.params.wordSpacing !== undefined ? { wordSpacing: tokens.wordSpacing } : {}),
            ...(action.params.maxLineWidth !== undefined ? { maxLineWidth: tokens.maxLineWidth } : {}),
            ...(action.params.dyslexiaFontFamily !== undefined ? { dyslexiaFontFamily: tokens.dyslexiaFontFamily } : {})
          }
        });
      case "adjustSpacing":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.lineHeight !== undefined ? { lineHeight: tokens.lineHeight } : {}),
            ...(action.params.letterSpacing !== undefined ? { letterSpacing: tokens.letterSpacing } : {}),
            ...(action.params.wordSpacing !== undefined ? { wordSpacing: tokens.wordSpacing } : {}),
            ...(action.params.maxLineWidth !== undefined ? { maxLineWidth: tokens.maxLineWidth } : {})
          }
        });
      case "setContrast":
        return ActionProposalSchema.parse({
          ...action,
          params: { mode: tokens.contrastMode }
        });
      case "reduceMotion":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.level !== undefined ? { level: tokens.motionReduction } : {})
          }
        });
      case "focusMainContent":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.intensity !== undefined ? { intensity: tokens.focusIntensity } : {})
          }
        });
      case "dimPeripheralContent":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.level !== undefined ? { level: tokens.clutterReduction } : {})
          }
        });
      case "simplifyNavigation":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.level !== undefined ? { level: tokens.navSimplification } : {})
          }
        });
      case "progressiveDisclosure":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.level !== undefined ? { level: tokens.progressiveDisclosure } : {})
          }
        });
      case "setReadingGuide":
        return ActionProposalSchema.parse({
          ...action,
          params: { enabled: tokens.readingGuideEnabled }
        });
      case "setLinkVisibility":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.strength !== undefined ? { strength: tokens.linkVisibility } : {})
          }
        });
      case "setTargetSize":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.level !== undefined ? { level: tokens.targetSizeBoost } : {})
          }
        });
      case "setColorTheme":
        return ActionProposalSchema.parse({
          ...action,
          params: { theme: tokens.contrastMode }
        });
      case "emphasizeHeadings":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.level !== undefined ? { level: tokens.headingEmphasis } : {})
          }
        });
      case "addContentSummaryOverlay":
        return ActionProposalSchema.parse({
          ...action,
          params: {
            ...action.params,
            ...(action.params.density !== undefined ? { density: tokens.summaryDensity } : {}),
            ...(action.params.plainLanguage !== undefined ? { plainLanguage: tokens.plainLanguageAssist } : {})
          }
        });
      default:
        return action;
    }
  });

export const applyActionsToTokens = (tokens: AccessibilityTokens, actions: ActionProposal[]): AccessibilityTokens =>
  actions.reduce<AccessibilityTokens>((nextTokens, action) => {
    switch (action.type) {
      case "setTypography":
      case "adjustSpacing":
        return {
          ...nextTokens,
          ...action.params
        };
      case "setContrast":
        return {
          ...nextTokens,
          contrastMode: action.params.mode
        };
      case "setColorTheme":
        return {
          ...nextTokens,
          contrastMode: action.params.theme
        };
      case "reduceMotion":
        return action.params.level === undefined
          ? nextTokens
          : {
              ...nextTokens,
              motionReduction: action.params.level
            };
      case "focusMainContent":
        return {
          ...nextTokens,
          focusMode: true,
          ...(action.params.intensity !== undefined ? { focusIntensity: action.params.intensity } : {})
        };
      case "dimPeripheralContent":
        return action.params.level === undefined
          ? nextTokens
          : {
              ...nextTokens,
              clutterReduction: action.params.level
            };
      case "simplifyNavigation":
        return action.params.level === undefined
          ? nextTokens
          : {
              ...nextTokens,
              navSimplification: action.params.level
            };
      case "progressiveDisclosure":
        return action.params.level === undefined
          ? nextTokens
          : {
              ...nextTokens,
              progressiveDisclosure: action.params.level
            };
      case "setReadingGuide":
        return {
          ...nextTokens,
          readingGuideEnabled: action.params.enabled
        };
      case "setLinkVisibility":
        return action.params.strength === undefined
          ? nextTokens
          : {
              ...nextTokens,
              linkVisibility: action.params.strength
            };
      case "setTargetSize":
        return action.params.level === undefined
          ? nextTokens
          : {
              ...nextTokens,
              targetSizeBoost: action.params.level
            };
      case "emphasizeHeadings":
        return action.params.level === undefined
          ? nextTokens
          : {
              ...nextTokens,
              headingEmphasis: action.params.level
            };
      case "addContentSummaryOverlay":
        return {
          ...nextTokens,
          ...(action.params.density !== undefined ? { summaryDensity: action.params.density } : {}),
          ...(action.params.plainLanguage !== undefined ? { plainLanguageAssist: action.params.plainLanguage } : {})
        };
      default:
        return nextTokens;
    }
  }, tokens);
