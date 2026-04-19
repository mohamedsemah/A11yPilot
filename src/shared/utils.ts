import type { ActionProposal, ProviderMode } from "./schemas";

export const uid = (prefix: string): string =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const domainFromUrl = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const mergeActionLists = (base: ActionProposal[], additions: ActionProposal[]): ActionProposal[] => {
  const byKey = new Map<string, ActionProposal>();
  [...base, ...additions].forEach((action) => {
    const mergeKey = `${action.type}:${action.affectedSelectors.join("|")}:${JSON.stringify(action.params)}`;
    byKey.set(mergeKey, action);
  });
  return Array.from(byKey.values());
};

export const describeAction = (action: ActionProposal): string => {
  switch (action.type) {
    case "setTypography":
    case "adjustSpacing":
      return "Adjusted text sizing and spacing.";
    case "setContrast":
    case "setColorTheme":
      return "Adjusted the visual contrast and color tone.";
    case "reduceMotion":
      return "Reduced motion and animation intensity.";
    case "focusMainContent":
      return "Emphasized the main reading area.";
    case "hideSelectors":
      return "Hidden distracting page regions.";
    case "collapseSelectors":
      return "Collapsed secondary content.";
    case "dimPeripheralContent":
      return "Dimmed peripheral content.";
    case "simplifyNavigation":
      return "Simplified navigation elements.";
    case "setReadingGuide":
      return action.params.enabled ? "Enabled the reading guide." : "Disabled the reading guide.";
    case "setLinkVisibility":
      return "Made links easier to spot.";
    case "setTargetSize":
      return "Increased interactive target sizes.";
    case "emphasizeHeadings":
      return "Strengthened heading emphasis.";
    case "suppressAutoPlayMedia":
      return "Stopped autoplaying media.";
    case "improveFormReadability":
      return "Improved form readability.";
    case "addContentSummaryOverlay":
      return "Added a content overview overlay.";
    case "progressiveDisclosure":
      return "Collapsed content into smaller chunks.";
    case "restoreSelectors":
      return "Restored previously changed selectors.";
    default:
      return "Adjusted the page adaptation.";
  }
};

export const labelForProviderMode = (mode: ProviderMode): string =>
  mode === "cloud" ? "Cloud Assistant" : "Deterministic Controls";
