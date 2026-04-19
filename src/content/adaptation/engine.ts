import {
  ActionExecutionDiagnosticsSchema,
  ActionExecutionReportSchema,
  type ActionExecutionDiagnostics,
  type ActionExecutionSkip,
  type ActionSelectorDiagnostic,
  AccessibilityTokensSchema,
  DEFAULT_TOKENS,
  type AccessibilityTokens,
  type ActionExecutionReport,
  type ActionProposal,
  type PageMap
} from "@/shared/schemas";
import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import { ExtensionStorage } from "@/shared/storage";
import { AW_ROOT_CLASS, DomOwner, baseAdaptiveCss } from "./domOwner";

const SENSITIVE_SELECTOR_HINTS = ["login", "signin", "password", "checkout", "payment", "billing", "account", "security"];
const GLOBAL_SELECTOR_BLOCKLIST = new Set(["*", "html", "body"]);
const MAX_SELECTOR_MATCHES = 36;
const MAX_SELECTOR_MATCHES_DESTRUCTIVE = 24;

type NodeSnapshot = {
  style: {
    display: string;
    opacity: string;
    maxHeight: string;
    overflow: string;
    fontSize: string;
    lineHeight: string;
    letterSpacing: string;
    wordSpacing: string;
    fontFamily: string;
    fontWeight: string;
    textDecoration: string;
    textDecorationThickness: string;
    textUnderlineOffset: string;
    backgroundColor: string;
    boxShadow: string;
    borderRadius: string;
    paddingInline: string;
    maxWidth: string;
  };
  attrs: {
    hidden: string | null;
    collapsed: string | null;
    dimmed: string | null;
    progressive: string | null;
    focusMain: string | null;
  };
};

type SessionSyncInput = {
  tokens: AccessibilityTokens;
  committedActions: ActionProposal[];
  previewActions: ActionProposal[];
  pageMap?: PageMap | null;
};

type ApplyResult = { ok: true } | { ok: false; reason: string };
type TypographyBaseline = { fontSizePx: number };
type MutationSeverity = "destructive" | "mark";
type QueryOutcome = {
  nodes: HTMLElement[];
  truncated: boolean;
  fromShadowDom: boolean;
  malformed: boolean;
};

const TYPOGRAPHY_TEXT_SELECTOR = "p, li, dd, dt, blockquote, figcaption, td, th, caption";
const TYPOGRAPHY_HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6, [role='heading']";
const TYPOGRAPHY_FALLBACK_CONTAINER_SELECTOR =
  "main, article, [role='main'], #search, #rso, #mw-content-text, .site-main, .entry-content, body";

export class AdaptationEngine {
  private readonly owner = new DomOwner();
  private readonly runtimeLogger = new RuntimeLogger("content/engine", new ExtensionStorage(), { persist: true });
  private readonly selectorMemory = new Map<string, HTMLElement[]>();
  private readonly nodeSnapshots = new Map<HTMLElement, NodeSnapshot>();
  private readonly typographyBaselines = new WeakMap<HTMLElement, TypographyBaseline>();
  private selectorDiagnostics: ActionSelectorDiagnostic[] = [];
  private diagnosticsCounters: ActionExecutionDiagnostics["counters"] = {
    selectorNotFound: 0,
    sensitiveBlocked: 0,
    matchCapReached: 0,
    malformedSelector: 0,
    runtimeSuppressed: 0,
    shadowDomMatches: 0
  };
  private currentTokens: AccessibilityTokens = DEFAULT_TOKENS;
  private committedActions: ActionProposal[] = [];
  private previewActions: ActionProposal[] = [];
  private currentPageMap: PageMap | null = null;
  private readingGuideListenerAttached = false;
  private readonly mouseMoveHandler = (event: MouseEvent) => {
    document.documentElement.style.setProperty("--aw-reading-guide-y", `${event.clientY}px`);
    document.documentElement.style.setProperty("--aw-reading-guide-visible", "1");
  };

  constructor() {}

  syncSession(input: SessionSyncInput): { ok: boolean; report?: ActionExecutionReport; error?: string } {
    try {
      this.runtimeLogger.debug("sync-session-requested", {
        committedActionCount: input.committedActions.length,
        previewActionCount: input.previewActions.length,
        hasPageMap: Boolean(input.pageMap)
      });
      this.currentTokens = AccessibilityTokensSchema.parse(input.tokens);
      this.currentPageMap = input.pageMap ?? this.currentPageMap;
      this.committedActions = input.committedActions;
      this.previewActions = input.previewActions;
      const report = this.renderCurrentState();
      this.runtimeLogger.info("sync-session-applied", {
        committedApplied: report.appliedCommittedActionIds.length,
        previewApplied: report.appliedPreviewActionIds.length,
        skipped: report.skipped.length
      });
      return { ok: true, report };
    } catch (error) {
      this.runtimeLogger.error("sync-session-failed", { error });
      return { ok: false, error: error instanceof Error ? error.message : "Unknown adaptation error" };
    }
  }

  resetAll(): void {
    this.runtimeLogger.warn("engine-reset");
    this.committedActions = [];
    this.previewActions = [];
    this.currentTokens = DEFAULT_TOKENS;
    this.currentPageMap = null;
    this.detachReadingGuide();
    this.clearPageMutations();
    this.owner.removeAll();

    const rootStyle = document.documentElement.style;
    [
      "--aw-font-scale",
      "--aw-line-height",
      "--aw-letter-spacing",
      "--aw-word-spacing",
      "--aw-max-line-width",
      "--aw-focus-intensity",
      "--aw-target-size-boost",
      "--aw-heading-emphasis",
      "--aw-link-visibility",
      "--aw-form-readability",
      "--aw-dim-intensity",
      "--aw-progressive-level",
      "--aw-reading-guide-y",
      "--aw-reading-guide-visible",
      "--aw-font-family"
    ].forEach((name) => rootStyle.removeProperty(name));
    this.resetDiagnostics();
  }

  private renderCurrentState(): ActionExecutionReport {
    this.owner.ensureRoot();
    this.owner.ensureStylesheet(baseAdaptiveCss);
    document.documentElement.classList.add(AW_ROOT_CLASS);
    document.documentElement.toggleAttribute("data-aw-preview", this.previewActions.length > 0);

    this.clearPageMutations();
    this.owner.clearLayers();
    this.applyTokens(this.currentTokens);
    this.applyPrimaryContentTypography();
    this.applyTokenDrivenBehaviors();

    this.resetDiagnostics();
    const report: ActionExecutionReport = {
      appliedCommittedActionIds: [],
      appliedPreviewActionIds: [],
      skipped: [],
      diagnostics: ActionExecutionDiagnosticsSchema.parse({})
    };

    this.committedActions.forEach((action) => {
      if (isCommittedTokenOwnedAction(action)) {
        report.appliedCommittedActionIds.push(action.id);
        return;
      }

      const result = this.applyAction(action, "committed");
      if (result.ok) {
        report.appliedCommittedActionIds.push(action.id);
      } else {
        this.runtimeLogger.warn("committed-action-skipped", {
          actionId: action.id,
          type: action.type,
          reason: result.reason
        });
        report.skipped.push({
          actionId: action.id,
          reasonCode: inferSkipReasonCode(result.reason),
          reason: result.reason,
          phase: "committed"
        });
      }
    });

    this.previewActions.forEach((action) => {
      const result = this.applyAction(action, "preview");
      if (result.ok) {
        report.appliedPreviewActionIds.push(action.id);
      } else {
        this.runtimeLogger.warn("preview-action-skipped", {
          actionId: action.id,
          type: action.type,
          reason: result.reason
        });
        report.skipped.push({
          actionId: action.id,
          reasonCode: inferSkipReasonCode(result.reason),
          reason: result.reason,
          phase: "preview"
        });
      }
    });

    this.renderReadingGuide();
    this.renderSummaryOverlay();
    this.renderStatusChips();

    report.diagnostics = ActionExecutionDiagnosticsSchema.parse({
      selectorDiagnostics: this.selectorDiagnostics,
      counters: this.diagnosticsCounters
    });
    return ActionExecutionReportSchema.parse(report);
  }

  private resetDiagnostics(): void {
    this.selectorDiagnostics = [];
    this.diagnosticsCounters = {
      selectorNotFound: 0,
      sensitiveBlocked: 0,
      matchCapReached: 0,
      malformedSelector: 0,
      runtimeSuppressed: 0,
      shadowDomMatches: 0
    };
  }

  private applyTokens(tokens: AccessibilityTokens): void {
    const root = document.documentElement.style;
    root.setProperty("--aw-font-scale", String(tokens.fontScale));
    root.setProperty("--aw-line-height", String(tokens.lineHeight));
    root.setProperty("--aw-letter-spacing", `${tokens.letterSpacing}em`);
    root.setProperty("--aw-word-spacing", `${tokens.wordSpacing}em`);
    root.setProperty("--aw-max-line-width", `${tokens.maxLineWidth}ch`);
    root.setProperty("--aw-focus-intensity", String(tokens.focusIntensity));
    root.setProperty("--aw-target-size-boost", String(tokens.targetSizeBoost));
    root.setProperty("--aw-heading-emphasis", String(tokens.headingEmphasis));
    root.setProperty("--aw-link-visibility", String(tokens.linkVisibility));
    root.setProperty("--aw-form-readability", tokens.plainLanguageAssist ? "0.65" : "0.2");
    root.setProperty("--aw-dim-intensity", String(tokens.clutterReduction));
    root.setProperty("--aw-progressive-level", String(tokens.progressiveDisclosure));
    root.setProperty("--aw-font-family", fontFamilyForToken(tokens.dyslexiaFontFamily));

    document.documentElement.classList.toggle("aw-reduce-motion", tokens.motionReduction > 0.35);
    document.documentElement.classList.toggle("aw-low-stimulus", tokens.lowStimulusMode);
    document.documentElement.classList.toggle("aw-focus-main", tokens.focusMode);
    this.applyContrastMode(tokens.contrastMode);
    document.documentElement.setAttribute("data-aw-reading-guide", tokens.readingGuideEnabled ? "true" : "false");
  }

  private applyContrastMode(mode: AccessibilityTokens["contrastMode"]): void {
    document.documentElement.classList.toggle("aw-contrast-high", mode === "high");
    document.documentElement.classList.toggle("aw-contrast-enhanced", mode === "enhanced");
    document.documentElement.classList.toggle("aw-contrast-calm", mode === "calm");
  }

  private applyTokenDrivenBehaviors(): void {
    if (!this.currentPageMap) return;

    if (this.currentTokens.clutterReduction > 0.2) {
      this.markTokenSelectors(this.currentPageMap.distractionSelectors, "dimPeripheralContent");
    }

    if (this.currentTokens.focusMode) {
      this.markTokenSelectors(this.currentPageMap.distractionSelectors, "focusMainContent");
    }

    if (this.currentTokens.navSimplification > 0.25) {
      this.markTokenSelectors(
        this.currentPageMap.regions.filter((region) => region.type === "nav").flatMap((region) => region.selectors),
        "simplifyNavigation"
      );
    }

    if (this.currentTokens.progressiveDisclosure > 0.32) {
      const sectionTargets = this.currentPageMap.primaryContentSelectors
        .map((selector) => `${selector} section`)
        .filter(Boolean)
        .slice(0, 6);
      this.markTokenSelectors(sectionTargets, "progressiveDisclosure");
    }
  }

  private applyPrimaryContentTypography(): void {
    const selectorPool =
      this.currentPageMap?.primaryContentSelectors.length
        ? this.currentPageMap.primaryContentSelectors
        : TYPOGRAPHY_FALLBACK_CONTAINER_SELECTOR.split(",").map((value) => value.trim());

    const primaryContainers = uniqueElements(selectorPool.flatMap((selector) => this.safeQuery(selector, "mark").nodes)).slice(0, 18);
    if (!primaryContainers.length) return;

    const textTargets = uniqueElements(
      primaryContainers.flatMap((container) => Array.from(container.querySelectorAll<HTMLElement>(TYPOGRAPHY_TEXT_SELECTOR)))
    );
    const headingTargets = uniqueElements(
      primaryContainers.flatMap((container) => Array.from(container.querySelectorAll<HTMLElement>(TYPOGRAPHY_HEADING_SELECTOR)))
    );
    const typographyTargets = uniqueElements([...primaryContainers, ...textTargets, ...headingTargets]);

    typographyTargets.forEach((node) => {
      this.rememberNode(node);
      node.style.lineHeight = String(this.currentTokens.lineHeight);
      node.style.wordSpacing = `${this.currentTokens.wordSpacing}em`;
      node.style.fontFamily = fontFamilyForToken(this.currentTokens.dyslexiaFontFamily);
    });

    uniqueElements([...primaryContainers, ...textTargets]).forEach((node) => {
      this.rememberNode(node);
      node.style.letterSpacing = `${this.currentTokens.letterSpacing}em`;
    });

    headingTargets.forEach((node) => {
      this.rememberNode(node);
      node.style.letterSpacing = `${headingLetterSpacingEm(this.currentTokens.letterSpacing, this.currentTokens.headingEmphasis)}em`;
      node.style.fontWeight = String(Math.round(600 + this.currentTokens.headingEmphasis * 240));
    });

    uniqueElements([...textTargets, ...headingTargets]).forEach((node) => {
      this.rememberNode(node);
      const baseline = this.getTypographyBaseline(node);
      node.style.fontSize = `${baseline.fontSizePx * this.currentTokens.fontScale}px`;
    });

    textTargets.forEach((node) => {
      this.rememberNode(node);
      node.style.maxWidth = `${this.currentTokens.maxLineWidth}ch`;
    });

    headingTargets.forEach((node) => {
      this.rememberNode(node);
      const emphasis = this.currentTokens.headingEmphasis;
      const baseline = this.getTypographyBaseline(node);
      const headingScale = 1 + emphasis * 0.2;
      node.style.fontSize = `${baseline.fontSizePx * this.currentTokens.fontScale * headingScale}px`;
      node.style.fontWeight = String(Math.round(620 + emphasis * 240));
      node.style.textDecoration = emphasis > 0.14 ? "underline" : "none";
      node.style.textDecorationThickness = `${1 + emphasis * 2.2}px`;
      node.style.textUnderlineOffset = `${0.12 + emphasis * 0.18}em`;
      if (emphasis > 0.5) {
        node.style.paddingInline = `${0.08 + emphasis * 0.16}em`;
        node.style.borderRadius = `${4 + emphasis * 6}px`;
        node.style.backgroundColor = `rgba(59, 130, 246, ${Math.min(0.26, emphasis * 0.22)})`;
      } else {
        node.style.paddingInline = "";
        node.style.borderRadius = "";
        node.style.backgroundColor = "";
      }
      if (emphasis > 0.72) {
        node.style.boxShadow = `0 0 0 ${Math.min(3, 1 + emphasis * 2)}px rgba(59, 130, 246, ${Math.min(0.45, emphasis * 0.35)})`;
      } else {
        node.style.boxShadow = "";
      }
    });
  }

  private getTypographyBaseline(node: HTMLElement): TypographyBaseline {
    const cached = this.typographyBaselines.get(node);
    if (cached) return cached;

    const computedSize = Number.parseFloat(window.getComputedStyle(node).fontSize);
    const baseline = {
      fontSizePx: Number.isFinite(computedSize) ? computedSize : 16
    };
    this.typographyBaselines.set(node, baseline);
    return baseline;
  }

  private applyAction(action: ActionProposal, phase: ActionExecutionSkip["phase"]): ApplyResult {
    this.runtimeLogger.debug("action-apply-attempt", {
      actionId: action.id,
      type: action.type,
      selectorCount: action.affectedSelectors.length
    });
    switch (action.type) {
      case "setTypography": {
        this.applyTokens({ ...this.currentTokens, ...action.params });
        return { ok: true };
      }
      case "adjustSpacing": {
        this.applyTokens({ ...this.currentTokens, ...action.params });
        return { ok: true };
      }
      case "setContrast":
        this.applyContrastMode(action.params.mode);
        return { ok: true };
      case "setColorTheme":
        this.applyContrastMode(action.params.theme);
        return { ok: true };
      case "reduceMotion":
        document.documentElement.classList.add("aw-reduce-motion");
        return { ok: true };
      case "focusMainContent":
      case "dimPeripheralContent":
      case "simplifyNavigation":
      case "progressiveDisclosure":
        return this.markSelectors(action, phase, action.affectedSelectors, action.type);
      case "hideSelectors":
        return this.hideSelectors(action, phase, action.affectedSelectors);
      case "collapseSelectors":
        return this.collapseSelectors(action, phase, action.affectedSelectors, action.params.collapsedHeightRem);
      case "restoreSelectors":
        this.restoreSelectors(action.affectedSelectors);
        return { ok: true };
      case "setReadingGuide":
        document.documentElement.setAttribute("data-aw-reading-guide", action.params.enabled ? "true" : "false");
        return { ok: true };
      case "setLinkVisibility":
        document.documentElement.style.setProperty("--aw-link-visibility", String(action.params.strength ?? 0.5));
        return { ok: true };
      case "setTargetSize":
        document.documentElement.style.setProperty("--aw-target-size-boost", String(action.params.level ?? 0.45));
        return { ok: true };
      case "emphasizeHeadings":
        document.documentElement.style.setProperty("--aw-heading-emphasis", String(action.params.level ?? 0.6));
        return { ok: true };
      case "improveFormReadability":
        document.documentElement.style.setProperty("--aw-form-readability", String(action.params.level ?? 0.6));
        return { ok: true };
      case "suppressAutoPlayMedia":
        document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((media) => {
          if (media.autoplay) {
            media.autoplay = false;
          }
          media.pause?.();
        });
        return { ok: true };
      case "addContentSummaryOverlay":
        this.renderSummaryOverlay(action);
        return { ok: true };
      default:
        return exhaustiveActionApply(action, phase, this);
    }
  }

  private isHighRisk(selector: string, severity: MutationSeverity): boolean {
    const lower = selector.toLowerCase();
    if (GLOBAL_SELECTOR_BLOCKLIST.has(lower)) return true;
    if (severity === "destructive") {
      return hasSensitiveToken(lower);
    }
    return false;
  }

  private safeQuery(selector: string, severity: MutationSeverity): QueryOutcome {
    const normalized = selector.trim();
    if (!normalized) {
      return { nodes: [], truncated: false, fromShadowDom: false, malformed: true };
    }
    try {
      const scopedMatches = querySelectorAllAcrossOpenShadows(normalized);
      const uniqueMatches = uniqueElements(scopedMatches.filter((node) => node.isConnected));
      const fromShadowDom = uniqueMatches.some((node) => node.getRootNode() instanceof ShadowRoot);
      const limit = severity === "destructive" ? MAX_SELECTOR_MATCHES_DESTRUCTIVE : MAX_SELECTOR_MATCHES;
      const truncated = uniqueMatches.length > limit;
      if (truncated) {
        this.diagnosticsCounters.matchCapReached += 1;
      }
      if (fromShadowDom) {
        this.diagnosticsCounters.shadowDomMatches += 1;
      }
      return {
        nodes: uniqueMatches.slice(0, limit),
        truncated,
        fromShadowDom,
        malformed: false
      };
    } catch {
      this.diagnosticsCounters.malformedSelector += 1;
      return { nodes: [], truncated: false, fromShadowDom: false, malformed: true };
    }
  }

  private rememberNode(node: HTMLElement): void {
    if (this.nodeSnapshots.has(node)) return;
    this.nodeSnapshots.set(node, {
      style: {
        display: node.style.display,
        opacity: node.style.opacity,
        maxHeight: node.style.maxHeight,
        overflow: node.style.overflow,
        fontSize: node.style.fontSize,
        lineHeight: node.style.lineHeight,
        letterSpacing: node.style.letterSpacing,
        wordSpacing: node.style.wordSpacing,
        fontFamily: node.style.fontFamily,
        fontWeight: node.style.fontWeight,
        textDecoration: node.style.textDecoration,
        textDecorationThickness: node.style.textDecorationThickness,
        textUnderlineOffset: node.style.textUnderlineOffset,
        backgroundColor: node.style.backgroundColor,
        boxShadow: node.style.boxShadow,
        borderRadius: node.style.borderRadius,
        paddingInline: node.style.paddingInline,
        maxWidth: node.style.maxWidth
      },
      attrs: {
        hidden: node.getAttribute("data-aw-hidden"),
        collapsed: node.getAttribute("data-aw-collapsed"),
        dimmed: node.getAttribute("data-aw-dimmed"),
        progressive: node.getAttribute("data-aw-progressive"),
        focusMain: node.getAttribute("data-aw-focus-main")
      }
    });
  }

  private restoreNode(node: HTMLElement): void {
    const snapshot = this.nodeSnapshots.get(node);
    if (!snapshot) return;

    node.style.display = snapshot.style.display;
    node.style.opacity = snapshot.style.opacity;
    node.style.maxHeight = snapshot.style.maxHeight;
    node.style.overflow = snapshot.style.overflow;
    node.style.fontSize = snapshot.style.fontSize;
    node.style.lineHeight = snapshot.style.lineHeight;
    node.style.letterSpacing = snapshot.style.letterSpacing;
    node.style.wordSpacing = snapshot.style.wordSpacing;
    node.style.fontFamily = snapshot.style.fontFamily;
    node.style.fontWeight = snapshot.style.fontWeight;
    node.style.textDecoration = snapshot.style.textDecoration;
    node.style.textDecorationThickness = snapshot.style.textDecorationThickness;
    node.style.textUnderlineOffset = snapshot.style.textUnderlineOffset;
    node.style.backgroundColor = snapshot.style.backgroundColor;
    node.style.boxShadow = snapshot.style.boxShadow;
    node.style.borderRadius = snapshot.style.borderRadius;
    node.style.paddingInline = snapshot.style.paddingInline;
    node.style.maxWidth = snapshot.style.maxWidth;
    this.restoreAttribute(node, "data-aw-hidden", snapshot.attrs.hidden);
    this.restoreAttribute(node, "data-aw-collapsed", snapshot.attrs.collapsed);
    this.restoreAttribute(node, "data-aw-dimmed", snapshot.attrs.dimmed);
    this.restoreAttribute(node, "data-aw-progressive", snapshot.attrs.progressive);
    this.restoreAttribute(node, "data-aw-focus-main", snapshot.attrs.focusMain);
  }

  private restoreAttribute(node: HTMLElement, name: string, value: string | null): void {
    if (value === null) {
      node.removeAttribute(name);
      return;
    }
    node.setAttribute(name, value);
  }

  private hideSelectors(action: ActionProposal, phase: ActionExecutionSkip["phase"], selectors: string[]): ApplyResult {
    const safeSelectors = selectors.filter((selector) => selector && !this.isHighRisk(selector, "destructive"));
    if (!safeSelectors.length) return { ok: false, reason: "All selectors were risky or invalid." };

    let changed = 0;
    let blocked = 0;
    safeSelectors.forEach((selector) => {
      const query = this.safeQuery(selector, "destructive");
      if (query.malformed) {
        this.pushSelectorDiagnostic(action, phase, selector, 0, 0, 0, false, false, ["malformed-selector"]);
        return;
      }
      if (!query.nodes.length) {
        this.diagnosticsCounters.selectorNotFound += 1;
        this.pushSelectorDiagnostic(action, phase, selector, 0, 0, 0, query.truncated, query.fromShadowDom, ["selector-not-found"]);
        return;
      }
      this.selectorMemory.set(selector, query.nodes);
      let selectorApplied = 0;
      let selectorBlocked = 0;
      query.nodes.forEach((node) => {
        if (isSensitiveNode(node, "destructive")) {
          selectorBlocked += 1;
          blocked += 1;
          return;
        }
        this.rememberNode(node);
        node.style.display = "none";
        node.setAttribute("data-aw-hidden", "true");
        selectorApplied += 1;
        changed += 1;
      });
      this.pushSelectorDiagnostic(
        action,
        phase,
        selector,
        query.nodes.length,
        selectorApplied,
        selectorBlocked,
        query.truncated,
        query.fromShadowDom,
        blocked ? ["sensitive-node-blocked"] : []
      );
    });

    if (blocked > 0) {
      this.diagnosticsCounters.sensitiveBlocked += blocked;
    }
    return changed > 0 ? { ok: true } : { ok: false, reason: blocked > 0 ? "Sensitive nodes were blocked." : "No safe elements matched those selectors." };
  }

  private collapseSelectors(
    action: ActionProposal,
    phase: ActionExecutionSkip["phase"],
    selectors: string[],
    collapsedHeightRem = 2.4
  ): ApplyResult {
    const safeSelectors = selectors.filter((selector) => selector && !this.isHighRisk(selector, "destructive"));
    if (!safeSelectors.length) return { ok: false, reason: "All selectors were risky or invalid." };

    let changed = 0;
    let blocked = 0;
    safeSelectors.forEach((selector) => {
      const query = this.safeQuery(selector, "destructive");
      if (query.malformed) {
        this.pushSelectorDiagnostic(action, phase, selector, 0, 0, 0, false, false, ["malformed-selector"]);
        return;
      }
      if (!query.nodes.length) {
        this.diagnosticsCounters.selectorNotFound += 1;
        this.pushSelectorDiagnostic(action, phase, selector, 0, 0, 0, query.truncated, query.fromShadowDom, ["selector-not-found"]);
        return;
      }
      this.selectorMemory.set(selector, query.nodes);
      let selectorApplied = 0;
      let selectorBlocked = 0;
      query.nodes.forEach((node) => {
        if (isSensitiveNode(node, "destructive")) {
          selectorBlocked += 1;
          blocked += 1;
          return;
        }
        this.rememberNode(node);
        node.style.maxHeight = `${collapsedHeightRem}rem`;
        node.style.overflow = "hidden";
        node.setAttribute("data-aw-collapsed", "true");
        selectorApplied += 1;
        changed += 1;
      });
      this.pushSelectorDiagnostic(
        action,
        phase,
        selector,
        query.nodes.length,
        selectorApplied,
        selectorBlocked,
        query.truncated,
        query.fromShadowDom,
        blocked ? ["sensitive-node-blocked"] : []
      );
    });

    if (blocked > 0) {
      this.diagnosticsCounters.sensitiveBlocked += blocked;
    }
    return changed > 0 ? { ok: true } : { ok: false, reason: blocked > 0 ? "Sensitive nodes were blocked." : "No safe elements matched those selectors." };
  }

  private markSelectors(
    action: ActionProposal,
    phase: ActionExecutionSkip["phase"],
    selectors: string[],
    mode: "dimPeripheralContent" | "focusMainContent" | "simplifyNavigation" | "progressiveDisclosure"
  ): ApplyResult {
    const safeSelectors = selectors.filter((selector) => selector && !this.isHighRisk(selector, "mark"));
    if (!safeSelectors.length) return { ok: false, reason: "No safe selectors were available." };

    let changed = 0;
    let blocked = 0;
    safeSelectors.forEach((selector) => {
      const query = this.safeQuery(selector, "mark");
      if (query.malformed) {
        this.pushSelectorDiagnostic(action, phase, selector, 0, 0, 0, false, false, ["malformed-selector"]);
        return;
      }
      if (!query.nodes.length) {
        this.diagnosticsCounters.selectorNotFound += 1;
        this.pushSelectorDiagnostic(action, phase, selector, 0, 0, 0, query.truncated, query.fromShadowDom, ["selector-not-found"]);
        return;
      }
      this.selectorMemory.set(selector, query.nodes);
      let selectorApplied = 0;
      let selectorBlocked = 0;
      query.nodes.forEach((node) => {
        if (isSensitiveNode(node, "mark")) {
          selectorBlocked += 1;
          blocked += 1;
          return;
        }
        this.rememberNode(node);
        if (mode === "dimPeripheralContent" || mode === "focusMainContent") {
          node.setAttribute("data-aw-dimmed", "true");
          if (mode === "focusMainContent") {
            node.setAttribute("data-aw-focus-main", "peripheral");
          }
        }
        if (mode === "simplifyNavigation" || mode === "progressiveDisclosure") {
          node.setAttribute("data-aw-progressive", "collapsed");
        }
        selectorApplied += 1;
        changed += 1;
      });
      this.pushSelectorDiagnostic(
        action,
        phase,
        selector,
        query.nodes.length,
        selectorApplied,
        selectorBlocked,
        query.truncated,
        query.fromShadowDom,
        selectorBlocked ? ["sensitive-node-blocked"] : []
      );
    });

    if (blocked > 0) {
      this.diagnosticsCounters.sensitiveBlocked += blocked;
    }
    return changed > 0 ? { ok: true } : { ok: false, reason: "No matching elements could be marked." };
  }

  private pushSelectorDiagnostic(
    action: ActionProposal,
    phase: ActionExecutionSkip["phase"],
    selector: string,
    matched: number,
    applied: number,
    blocked: number,
    truncated: boolean,
    fromShadowDom: boolean,
    notes: string[] = []
  ): void {
    this.selectorDiagnostics.push({
      actionId: action.id,
      actionType: action.type,
      phase,
      selector,
      matched,
      applied,
      blocked,
      truncated,
      fromShadowDom,
      notes
    });
  }

  private restoreSelectors(selectors: string[]): void {
    if (!selectors.length) {
      this.clearPageMutations();
      return;
    }

    selectors.forEach((selector) => {
      const nodes = this.selectorMemory.get(selector) ?? this.safeQuery(selector, "mark").nodes;
      nodes.forEach((node) => {
        this.restoreNode(node);
        this.nodeSnapshots.delete(node);
      });
      this.selectorMemory.delete(selector);
    });
  }

  private markTokenSelectors(
    selectors: string[],
    mode: "dimPeripheralContent" | "focusMainContent" | "simplifyNavigation" | "progressiveDisclosure"
  ): ApplyResult {
    const syntheticAction = createSyntheticAction(mode);
    return this.markSelectors(syntheticAction, "committed", selectors, mode);
  }

  private clearPageMutations(): void {
    this.selectorMemory.clear();
    this.nodeSnapshots.forEach((_snapshot, element) => {
      this.restoreNode(element);
    });
    this.nodeSnapshots.clear();
  }

  private renderReadingGuide(): void {
    if (!this.currentTokens.readingGuideEnabled) {
      this.detachReadingGuide();
      return;
    }

    if (!this.readingGuideListenerAttached) {
      window.addEventListener("mousemove", this.mouseMoveHandler, true);
      this.readingGuideListenerAttached = true;
    }

    const layer = this.owner.ensureLayer("reading-guide", "aw-layer");
    layer.innerHTML = `<div class="aw-reading-guide"></div>`;
  }

  private detachReadingGuide(): void {
    if (this.readingGuideListenerAttached) {
      window.removeEventListener("mousemove", this.mouseMoveHandler, true);
      this.readingGuideListenerAttached = false;
    }
    document.documentElement.style.setProperty("--aw-reading-guide-visible", "0");
  }

  private renderSummaryOverlay(summaryAction?: Extract<ActionProposal, { type: "addContentSummaryOverlay" }>): void {
    const shouldShow =
      Boolean(summaryAction) ||
      this.currentTokens.summaryDensity > 0.18 ||
      this.currentTokens.plainLanguageAssist ||
      this.committedActions.some((action) => action.type === "addContentSummaryOverlay") ||
      this.previewActions.some((action) => action.type === "addContentSummaryOverlay");

    if (!shouldShow || !this.currentPageMap) return;

    const density = summaryAction?.params.density ?? this.currentTokens.summaryDensity ?? 0.3;
    const bulletCount = Math.max(2, Math.min(6, Math.round(2 + density * 4)));
    const plainLanguage = summaryAction?.params.plainLanguage ?? this.currentTokens.plainLanguageAssist;
    const bullets = buildSummaryBullets(this.currentPageMap, bulletCount, plainLanguage);
    const description = summaryAction?.params.summary
      ? summaryAction.params.summary
      : plainLanguage
      ? "Quick page guide"
      : "Page overview";

    const layer = this.owner.ensureLayer("summary-overlay");
    layer.innerHTML = `
      <div class="aw-summary-overlay">
        <h3>${escapeHtml(description)}</h3>
        <p>${escapeHtml(this.currentPageMap.summary || "A condensed summary of the current page.")}</p>
        <ul>${bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul>
      </div>
    `;
  }

  private renderStatusChips(): void {
    const layer = this.owner.ensureLayer("status-chips");
    const chips: string[] = [];

    if (this.previewActions.length) {
      chips.push(`${this.previewActions.length} preview change${this.previewActions.length === 1 ? "" : "s"}`);
    }
    if (this.currentTokens.focusMode) {
      chips.push("Focus mode");
    }
    if (this.currentTokens.lowStimulusMode || this.currentTokens.motionReduction > 0.35) {
      chips.push("Low stimulation");
    }
    if (this.currentTokens.summaryDensity > 0.18) {
      chips.push("Summary-first");
    }
    if (this.currentTokens.contrastMode === "high") {
      chips.push("High contrast");
    }

    if (!chips.length) return;

    layer.innerHTML = `<div class="aw-chip-stack">${chips.map((text) => `<div class="aw-chip">${escapeHtml(text)}</div>`).join("")}</div>`;
  }
}

const fontFamilyForToken = (value: AccessibilityTokens["dyslexiaFontFamily"]): string => {
  if (value === "lexend") return `"Lexend", "Trebuchet MS", "Segoe UI", sans-serif`;
  if (value === "opendyslexic") return `"OpenDyslexic", "Comic Sans MS", "Trebuchet MS", sans-serif`;
  return "inherit";
};

const isSensitiveNode = (node: HTMLElement, severity: MutationSeverity): boolean => {
  const tag = node.tagName.toLowerCase();
  const combined = `${node.id} ${node.className} ${node.getAttribute("name") ?? ""} ${node.getAttribute("aria-label") ?? ""}`.toLowerCase();
  if (severity === "destructive") {
    return (
      node.closest("form") !== null ||
      hasSensitiveToken(combined) ||
      tag === "input" ||
      tag === "textarea" ||
      tag === "select"
    );
  }
  const isInteractive = tag === "input" || tag === "textarea" || tag === "select" || tag === "button";
  const typeAttr = (node.getAttribute("type") ?? "").toLowerCase();
  return (isInteractive && (typeAttr === "password" || typeAttr === "email")) || hasSensitiveToken(combined);
};

const buildSummaryBullets = (pageMap: PageMap, count: number, plainLanguage: boolean): string[] => {
  const headingBullets = pageMap.headingTrail.slice(0, count).map((heading) =>
    plainLanguage ? `Look here: ${heading}` : `Section: ${heading}`
  );
  const insightBullets = pageMap.insights.slice(0, count).map((insight) =>
    plainLanguage ? simplifyInsight(insight) : insight
  );
  return [...headingBullets, ...insightBullets].slice(0, count);
};

const simplifyInsight = (insight: string): string => {
  if (insight.includes("Primary content")) return "The main content area stands out.";
  if (insight.includes("Contrast")) return "Some text or controls may still have weak contrast.";
  if (insight.includes("Motion")) return "The page has moving or updating elements.";
  if (insight.includes("Forms")) return "This page has a lot of inputs or controls.";
  return insight;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const exhaustiveActionApply = (
  _action: never,
  _phase: ActionExecutionSkip["phase"],
  _engine: AdaptationEngine
): ApplyResult => ({
  ok: false,
  reason: "Unsupported action."
});

const isCommittedTokenOwnedAction = (action: ActionProposal): boolean =>
  action.type === "setTypography" ||
  action.type === "adjustSpacing" ||
  action.type === "setContrast" ||
  action.type === "setColorTheme" ||
  action.type === "reduceMotion" ||
  action.type === "setReadingGuide" ||
  action.type === "setLinkVisibility" ||
  action.type === "setTargetSize" ||
  action.type === "emphasizeHeadings";

const uniqueElements = <T extends Element>(elements: T[]): T[] => Array.from(new Set(elements));

const SENSITIVE_TOKEN_REGEX = new RegExp(`\\b(${SENSITIVE_SELECTOR_HINTS.join("|")})\\b`, "i");

const hasSensitiveToken = (value: string): boolean => SENSITIVE_TOKEN_REGEX.test(value);

const querySelectorAllAcrossOpenShadows = (selector: string): HTMLElement[] => {
  const roots: ParentNode[] = [document];
  const visited = new Set<ParentNode>();
  const matches: HTMLElement[] = [];

  while (roots.length) {
    const root = roots.shift();
    if (!root || visited.has(root)) continue;
    visited.add(root);
    matches.push(...Array.from(root.querySelectorAll<HTMLElement>(selector)));

    const hosts = root.querySelectorAll<HTMLElement>("*");
    hosts.forEach((host) => {
      if (host.shadowRoot?.mode === "open") {
        roots.push(host.shadowRoot);
      }
    });
  }

  return matches;
};

const inferSkipReasonCode = (
  reason: string
): ActionExecutionSkip["reasonCode"] => {
  const normalized = reason.toLowerCase();
  if (normalized.includes("risky")) return "SENSITIVE_SELECTOR_BLOCKED";
  if (normalized.includes("sensitive")) return "SENSITIVE_NODE_BLOCKED";
  if (normalized.includes("matched")) return "SELECTOR_NOT_FOUND";
  if (normalized.includes("unsupported")) return "UNSUPPORTED_ACTION";
  return "UNKNOWN";
};

const headingLetterSpacingEm = (baseLetterSpacing: number, emphasis: number): number =>
  Math.max(baseLetterSpacing + 0.004 + emphasis * 0.026, baseLetterSpacing);

const createSyntheticAction = (
  type: "dimPeripheralContent" | "focusMainContent" | "simplifyNavigation" | "progressiveDisclosure"
): ActionProposal => {
  const common = {
    id: `token-${type}`,
    rationale: "Token-driven behavior",
    confidence: 1,
    reversible: true,
    risk: "low" as const,
    affectedSelectors: [],
    regionIds: []
  };

  if (type === "focusMainContent") {
    return { ...common, type, params: {} };
  }
  return { ...common, type, params: {} };
};
