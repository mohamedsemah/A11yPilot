import type { AccessibilityTokens, ProfileType } from "./schemas";
import { DEFAULT_TOKENS } from "./schemas";

export type ProfileDefinition = {
  id: ProfileType;
  title: string;
  summary: string;
  priorities: string[];
  baselineTokens: AccessibilityTokens;
  suggestedPrompts: string[];
};

const merge = (overrides: Partial<AccessibilityTokens>): AccessibilityTokens => ({
  ...DEFAULT_TOKENS,
  ...overrides
});

export const PROFILE_DEFINITIONS: Record<ProfileType, ProfileDefinition> = {
  dyslexia: {
    id: "dyslexia",
    title: "Dyslexia",
    summary: "Prioritizes line tracking, generous spacing, and steadier text flow.",
    priorities: ["reading fluency", "line tracking", "letter distinction"],
    baselineTokens: merge({
      fontScale: 1.14,
      lineHeight: 1.82,
      letterSpacing: 0.032,
      wordSpacing: 0.18,
      maxLineWidth: 68,
      readingGuideEnabled: true,
      dyslexiaFontFamily: "lexend",
      headingEmphasis: 0.45,
      linkVisibility: 0.32
    }),
    suggestedPrompts: [
      "Make paragraphs easier to scan line by line.",
      "Keep text calm and easy to track.",
      "Use stronger spacing without making the page feel sparse."
    ]
  },
  adhd: {
    id: "adhd",
    title: "ADHD",
    summary: "Narrows the reading path, tones down distractions, and surfaces one clear task flow.",
    priorities: ["distraction suppression", "focus guidance", "progress cues"],
    baselineTokens: merge({
      clutterReduction: 0.68,
      focusMode: true,
      focusIntensity: 0.58,
      navSimplification: 0.48,
      progressiveDisclosure: 0.35,
      summaryDensity: 0.3,
      headingEmphasis: 0.48
    }),
    suggestedPrompts: [
      "Reduce distractions and focus on the article.",
      "Keep only the essentials visible at first.",
      "Make it easier to stay on one section at a time."
    ]
  },
  impairedVision: {
    id: "impairedVision",
    title: "Impaired Vision",
    summary: "Boosts legibility, contrast, and target size for clearer scanning and interaction.",
    priorities: ["legibility", "high contrast", "larger targets"],
    baselineTokens: merge({
      fontScale: 1.34,
      lineHeight: 1.82,
      contrastMode: "high",
      targetSizeBoost: 0.62,
      linkVisibility: 0.88,
      headingEmphasis: 0.72,
      plainLanguageAssist: true
    }),
    suggestedPrompts: [
      "Make links and buttons easier to see.",
      "Increase contrast without making the page harsh.",
      "Improve form readability and click targets."
    ]
  },
  sensorySensitivity: {
    id: "sensorySensitivity",
    title: "Sensory Sensitivity",
    summary: "Reduces motion, visual intensity, autoplay, and peripheral noise.",
    priorities: ["motion reduction", "calm visuals", "lower stimulation"],
    baselineTokens: merge({
      lowStimulusMode: true,
      motionReduction: 1,
      contrastMode: "calm",
      clutterReduction: 0.42,
      focusIntensity: 0.36,
      navSimplification: 0.24,
      summaryDensity: 0.18
    }),
    suggestedPrompts: [
      "Tone down the colors and stop the animations.",
      "Calm the page down without losing clarity.",
      "Keep moving or flashing elements from pulling attention."
    ]
  },
  cognitiveOverload: {
    id: "cognitiveOverload",
    title: "Cognitive Overload",
    summary: "Simplifies information density with summary-first reading and progressive disclosure.",
    priorities: ["chunking", "summary first", "reduced density"],
    baselineTokens: merge({
      progressiveDisclosure: 0.72,
      summaryDensity: 0.78,
      navSimplification: 0.62,
      clutterReduction: 0.62,
      plainLanguageAssist: true,
      maxLineWidth: 68
    }),
    suggestedPrompts: [
      "Summarize the page before the details.",
      "Only show the core sections at first.",
      "Reduce the amount of information visible at once."
    ]
  }
};

export const PROFILE_ORDER: ProfileType[] = [
  "dyslexia",
  "adhd",
  "impairedVision",
  "sensorySensitivity",
  "cognitiveOverload"
];
