import {
  ActionValidationResultSchema,
  type ActionProposal,
  type ActionValidationIssue,
  type ActionValidationResult,
  type PageMap
} from "@/shared/schemas";

const CRITICAL_HINTS = ["login", "signin", "account", "billing", "payment", "checkout", "password", "security"];
const GLOBAL_SELECTORS = new Set(["*", "html", "body"]);

export const validateActionSafety = (actions: ActionProposal[], pageMap: PageMap): ActionValidationResult => {
  const issues: ActionValidationIssue[] = [];
  const revisedActions: ActionProposal[] = [];
  const seenConflicts = new Set<string>();

  for (const action of actions) {
    const actionIssues = validateOne(action, pageMap);
    issues.push(...actionIssues);
    if (actionIssues.some((issue) => issue.severity === "error")) {
      continue;
    }

    const revisedAction = reviseAction(action, pageMap, issues);
    const conflictKey = `${revisedAction.type}:${revisedAction.affectedSelectors.join("|")}:${JSON.stringify(revisedAction.params)}`;
    if (seenConflicts.has(conflictKey)) {
      issues.push({
        code: "DUPLICATE_ACTION",
        message: `Duplicate action removed for ${revisedAction.type}.`,
        severity: "warning",
        actionId: revisedAction.id
      });
      continue;
    }

    seenConflicts.add(conflictKey);
    revisedActions.push(revisedAction);
  }

  const status =
    issues.some((issue) => issue.severity === "error")
      ? revisedActions.length
        ? "revised"
        : "rejected"
      : issues.length
      ? "revised"
      : "approved";

  return ActionValidationResultSchema.parse({
    status,
    revisedActions,
    issues,
    uncertainty: issues.length ? Math.min(0.82, 0.16 + issues.length * 0.07) : 0.08,
    summary: buildSummary(status, issues, revisedActions.length)
  });
};

const validateOne = (action: ActionProposal, pageMap: PageMap): ActionValidationIssue[] => {
  const issues: ActionValidationIssue[] = [];
  const selectors = normalizeSelectors(action.affectedSelectors);
  const destructiveAction = action.type === "hideSelectors" || action.type === "collapseSelectors";

  if (selectors.some((selector) => GLOBAL_SELECTORS.has(selector))) {
    issues.push({
      code: "GLOBAL_SELECTOR_BLOCKED",
      message: "Global selectors are not allowed for adaptive actions.",
      severity: "error",
      actionId: action.id
    });
  }

  if (selectors.some((selector) => hasCriticalToken(selector))) {
    issues.push({
      code: "CRITICAL_SELECTOR_BLOCKED",
      message: destructiveAction
        ? "Sensitive account, auth, billing, or payment UI cannot be destructively targeted."
        : "Sensitive UI selectors were retained only for non-destructive adaptation.",
      severity: destructiveAction ? "error" : "warning",
      actionId: action.id
    });
  }

  if (hasMalformedSelector(action.affectedSelectors)) {
    issues.push({
      code: "MALFORMED_SELECTOR",
      message: "One or more selectors looked malformed and were rejected.",
      severity: "error",
      actionId: action.id
    });
  }

  if ((action.type === "hideSelectors" || action.type === "collapseSelectors") && selectors.length > 6) {
    issues.push({
      code: "SELECTOR_COVERAGE_TOO_BROAD",
      message: "Hiding or collapsing too many selectors is unsafe on arbitrary pages.",
      severity: "error",
      actionId: action.id
    });
  }

  if (
    (action.type === "hideSelectors" || action.type === "collapseSelectors") &&
    intersects(selectors, normalizeSelectors(pageMap.primaryContentSelectors))
  ) {
    issues.push({
      code: "MAIN_CONTENT_BLOCKED",
      message: "Primary content regions cannot be hidden or collapsed by default.",
      severity: "error",
      actionId: action.id
    });
  }

  if (
    (action.type === "hideSelectors" || action.type === "collapseSelectors") &&
    !intersects(selectors, normalizeSelectors(pageMap.distractionSelectors)) &&
    selectors.length > 0
  ) {
    issues.push({
      code: "TARGETS_NOT_IN_DISTRACTION_SET",
      message: "Selectors outside the page's distraction model were narrowed or dropped during validation.",
      severity: "warning",
      actionId: action.id
    });
  }

  if ((action.type === "progressiveDisclosure" || action.type === "focusMainContent") && !selectors.length) {
    issues.push({
      code: "TARGETS_MISSING",
      message: "Validation will fall back to structured page landmarks for this action.",
      severity: "warning",
      actionId: action.id
    });
  }

  if (action.type === "addContentSummaryOverlay" && !action.params.summary && typeof action.params.density !== "number") {
    issues.push({
      code: "SUMMARY_PARAMS_INFERRED",
      message: "Validation inferred summary density from the page structure.",
      severity: "info",
      actionId: action.id
    });
  }

  return issues;
};

const reviseAction = (action: ActionProposal, pageMap: PageMap, issues: ActionValidationIssue[]): ActionProposal => {
  const destructiveAction = action.type === "hideSelectors" || action.type === "collapseSelectors";
  const sanitizedSelectors = sanitizeSelectors(action.affectedSelectors, destructiveAction);

  switch (action.type) {
    case "focusMainContent": {
      const fallbackSelectors = sanitizedSelectors.length ? sanitizedSelectors : pageMap.primaryContentSelectors.slice(0, 3);
      return {
        ...action,
        affectedSelectors: fallbackSelectors.length ? fallbackSelectors : ["main", "article"],
        confidence: Math.min(0.92, action.confidence)
      };
    }
    case "dimPeripheralContent":
    case "simplifyNavigation": {
      const fallbackSelectors = sanitizedSelectors.length ? sanitizedSelectors : pageMap.distractionSelectors.slice(0, 6);
      return {
        ...action,
        affectedSelectors: fallbackSelectors,
        confidence: Math.min(0.9, action.confidence)
      };
    }
    case "progressiveDisclosure": {
      const fallbackSelectors = sanitizedSelectors.length
        ? sanitizedSelectors
        : pageMap.primaryContentSelectors.slice(0, 3).map((selector) => `${selector} section`);
      return {
        ...action,
        affectedSelectors: fallbackSelectors.filter(Boolean).slice(0, 6),
        confidence: Math.min(0.88, action.confidence)
      };
    }
    case "hideSelectors":
    case "collapseSelectors": {
      const distractionSelectors = new Set(normalizeSelectors(pageMap.distractionSelectors));
      const narrowed = sanitizedSelectors.filter((selector) => distractionSelectors.has(selector)).slice(0, 6);
      if (narrowed.length !== sanitizedSelectors.length) {
        issues.push({
          code: "SELECTORS_NARROWED_TO_DISTRACTIONS",
          message: "Selector targeting was narrowed to known distraction regions.",
          severity: "warning",
          actionId: action.id
        });
      }
      return {
        ...action,
        affectedSelectors: narrowed,
        confidence: Math.min(action.confidence, narrowed.length ? 0.72 : 0.5),
        risk: narrowed.length ? action.risk : "medium"
      };
    }
    case "addContentSummaryOverlay": {
      return {
        ...action,
        params: {
          density: action.params.density ?? inferSummaryDensity(pageMap),
          plainLanguage: action.params.plainLanguage,
          summary: action.params.summary ?? (pageMap.summary || undefined)
        }
      };
    }
    default:
      return {
        ...action,
        affectedSelectors: sanitizedSelectors
      };
  }
};

const normalizeSelectors = (selectors: string[]): string[] =>
  selectors.map((selector) => selector.trim().toLowerCase()).filter(Boolean);

const sanitizeSelectors = (selectors: string[], strictCritical = true): string[] =>
  Array.from(new Set(normalizeSelectors(selectors))).filter(
    (selector) => !GLOBAL_SELECTORS.has(selector) && (!strictCritical || !hasCriticalToken(selector))
  );

const hasMalformedSelector = (selectors: string[]): boolean =>
  selectors.some((selector) => {
    const trimmed = selector.trim();
    if (!trimmed) return true;
    if (trimmed.includes(";;")) return true;
    if (trimmed.includes("{") || trimmed.includes("}")) return true;
    if (trimmed.includes("<") || trimmed.includes(">")) return true;
    return false;
  });

const intersects = (left: string[], right: string[]): boolean =>
  left.some((value) => right.includes(value));

const inferSummaryDensity = (pageMap: PageMap): number =>
  Math.max(0.25, Math.min(0.85, 0.2 + pageMap.complexityScore * 0.35 + (1 - pageMap.readabilityScore) * 0.2));

const criticalTokenRegex = new RegExp(`\\b(${CRITICAL_HINTS.join("|")})\\b`, "i");

const hasCriticalToken = (selector: string): boolean => criticalTokenRegex.test(selector);

const buildSummary = (status: ActionValidationResult["status"], issues: ActionValidationIssue[], actionCount: number): string => {
  if (status === "rejected") {
    return "The proposal was rejected because it targeted risky or unsupported parts of the page.";
  }
  if (status === "revised") {
    return `Validation revised the proposal to keep ${actionCount} safe, reversible change${actionCount === 1 ? "" : "s"}.`;
  }
  if (issues.length === 0) {
    return `Validation approved ${actionCount} reversible change${actionCount === 1 ? "" : "s"} with no blocking issues.`;
  }
  return "Validation completed with minor notes.";
};
