import { PageMapSchema, type PageMap, type PageRegion } from "@/shared/schemas";
import { clamp, uid } from "@/shared/utils";

const MAX_REGION_SCAN = 600;
const MAX_SHADOW_ROOTS = 40;

export const analyzePage = (): PageMap => {
  const title = document.title || location.hostname;
  const regionGroups = collectRegionGroups();
  const regions = [
    ...regionGroups.main.slice(0, 3).map((el) => regionFromElement("main", el, 0.9)),
    ...regionGroups.article.slice(0, 3).map((el) => regionFromElement("article", el, 0.88)),
    ...regionGroups.nav.slice(0, 6).map((el) => regionFromElement("nav", el, 0.74)),
    ...regionGroups.sidebar.slice(0, 5).map((el) => regionFromElement("sidebar", el, 0.72)),
    ...regionGroups.banner.slice(0, 5).map((el) => regionFromElement("banner", el, 0.68, ["likely distraction"])),
    ...regionGroups.sticky.slice(0, 8).map((el) => regionFromElement("sticky", el, 0.66, ["persistent"])),
    ...regionGroups.media.slice(0, 10).map((el) => regionFromElement("media", el, 0.7)),
    ...regionGroups.form.slice(0, 8).map((el) => regionFromElement("form", el, 0.82)),
    ...regionGroups.modal.slice(0, 4).map((el) => regionFromElement("modal", el, 0.7, ["overlay"])),
    ...regionGroups.footer.slice(0, 2).map((el) => regionFromElement("footer", el, 0.78)),
    ...regionGroups.sections.slice(0, 10).map((el) => regionFromElement("section", el, 0.52))
  ];

  const headings = queryAllAcrossOpenShadows("h1, h2, h3, h4");
  const headingTrail = headings
    .slice(0, 10)
    .map((heading) => heading.textContent?.trim())
    .filter((text): text is string => Boolean(text));
  const paragraphCount = queryAllAcrossOpenShadows("p").length;
  const linkCount = queryAllAcrossOpenShadows("a").length;
  const mediaCount = regionGroups.media.length;
  const formControlCount = queryAllAcrossOpenShadows("input, select, textarea, button").length;
  const motionNodeCount = queryAllAcrossOpenShadows("marquee, [style*='animation'], [style*='transition'], video[autoplay], [aria-live]").length;
  const fixedCount = regions.filter((region) => region.isFixed).length;

  const headingHierarchyScore = computeHeadingHierarchyScore(headings);
  const paragraphDensity = clamp(paragraphCount / 120, 0, 1);
  const mediaDensity = clamp(mediaCount / 85, 0, 1);
  const motionSignals = clamp(motionNodeCount / 28, 0, 1);
  const formComplexityScore = clamp(formControlCount / 35, 0, 1);
  const landmarkCoverageScore = clamp(
    (Number(regionGroups.main.length > 0 || regionGroups.article.length > 0) +
      Number(regionGroups.nav.length > 0) +
      Number(regionGroups.footer.length > 0)) /
      3,
    0,
    1
  );
  const contrastRiskScore = estimateContrastRisk();
  const complexityScore = clamp(
    paragraphDensity * 0.12 +
      mediaDensity * 0.22 +
      motionSignals * 0.24 +
      clamp(linkCount / 260, 0, 1) * 0.22 +
      formComplexityScore * 0.12 +
      clamp(fixedCount / 6, 0, 1) * 0.08,
    0,
    1
  );
  const readabilityScore = clamp(
    headingHierarchyScore * 0.28 +
      paragraphDensity * 0.22 +
      (1 - contrastRiskScore) * 0.14 +
      landmarkCoverageScore * 0.16 +
      (1 - complexityScore) * 0.2,
    0,
    1
  );

  const discoveredPrimarySelectors = uniqueSelectors(
    regions.filter((region) => region.type === "main" || region.type === "article").flatMap((region) => region.selectors)
  );
  const discoveredDistractionSelectors = uniqueSelectors(
    regions
      .filter((region) => ["banner", "sticky", "sidebar", "media", "modal"].includes(region.type))
      .flatMap((region) => region.selectors)
  );
  const discoveredCautionSelectors = uniqueSelectors(
    regions.filter((region) => region.type === "nav" || region.type === "form").flatMap((region) => region.selectors)
  );

  const overrides = domainSelectorOverrides(location.hostname);
  const primaryContentSelectors = uniqueSelectors([...overrides.primary, ...discoveredPrimarySelectors]).slice(0, 12);
  const distractionSelectors = uniqueSelectors([...overrides.distraction, ...discoveredDistractionSelectors]).slice(0, 14);
  const cautionSelectors = uniqueSelectors([...overrides.caution, ...discoveredCautionSelectors]).slice(0, 12);

  const insights = [
    primaryContentSelectors.length ? "Primary content landmark detected." : "Primary content landmark is weak or missing.",
    distractionSelectors.length ? `${distractionSelectors.length} distracting region candidates found.` : "No strong distraction regions detected.",
    contrastRiskScore > 0.45 ? "Contrast may be weak in parts of the page." : "Contrast risk appears moderate or low.",
    motionSignals > 0.25 ? "Motion-heavy elements are present." : "Motion is relatively quiet.",
    formComplexityScore > 0.45 ? "Forms look dense or interaction-heavy." : "Forms do not dominate this page."
  ];

  const summary = [
    `${title}`,
    `readability ${readabilityScore.toFixed(2)}`,
    `complexity ${complexityScore.toFixed(2)}`,
    `${distractionSelectors.length} distraction candidate${distractionSelectors.length === 1 ? "" : "s"}`
  ].join(" | ");

  return PageMapSchema.parse({
    title,
    url: location.href,
    domain: location.hostname.replace(/^www\./, ""),
    generatedAt: Date.now(),
    regions,
    headingTrail,
    primaryContentSelectors,
    distractionSelectors,
    cautionSelectors,
    headingHierarchyScore,
    paragraphDensity,
    mediaDensity,
    motionSignals,
    contrastRiskScore,
    formComplexityScore,
    landmarkCoverageScore,
    complexityScore,
    likelyDistractions: distractionSelectors,
    insights,
    readabilityScore,
    summary
  });
};

const collectRegionGroups = () => {
  const coarseCandidates = queryAllAcrossOpenShadows("header, nav, aside, main, section, article, div, dialog").slice(0, MAX_REGION_SCAN);
  const sticky = coarseCandidates.filter((node) => {
    const style = window.getComputedStyle(node as HTMLElement);
    return style.position === "sticky" || style.position === "fixed";
  });

  return {
    main: queryAllAcrossOpenShadows("main, [role='main']"),
    article: queryAllAcrossOpenShadows("article, [itemprop='articleBody']"),
    nav: queryAllAcrossOpenShadows("nav, [role='navigation'], header nav, .breadcrumbs"),
    sidebar: queryAllAcrossOpenShadows("aside, [role='complementary'], [class*='sidebar'], [id*='sidebar'], [data-testid*='rail']"),
    banner: queryAllAcrossOpenShadows("[role='banner'], .banner, .popup, .cookie, .newsletter, [class*='promo']"),
    sticky,
    media: queryAllAcrossOpenShadows("video, audio, iframe, img, figure"),
    form: queryAllAcrossOpenShadows("form, [role='form'], .form, [data-testid*='form']"),
    modal: queryAllAcrossOpenShadows("dialog, [role='dialog'], [aria-modal='true'], .modal"),
    footer: queryAllAcrossOpenShadows("footer"),
    sections: queryAllAcrossOpenShadows("main section, article section, section").filter((node) => node.textContent?.trim())
  };
};

const regionFromElement = (
  type: PageRegion["type"],
  element: Element,
  confidence: number,
  notes: string[] = []
): PageRegion => {
  const selectors = inferSelectorCandidates(element);
  const text = element.textContent ?? "";
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const links = element.querySelectorAll("a").length;
  const interactive = element.querySelectorAll("button, a, input, select, textarea, [role='button']").length;
  const headings = element.querySelectorAll("h1, h2, h3, h4, h5, h6").length;
  const style = window.getComputedStyle(element as HTMLElement);
  const rect = (element as HTMLElement).getBoundingClientRect();
  const isFixed = style.position === "fixed" || style.position === "sticky";
  const isVisible = rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";

  return {
    id: uid("region"),
    type,
    selectors,
    textDensity: clamp(words / 450, 0, 1),
    linkDensity: words > 0 ? clamp(links / Math.max(words, 1), 0, 1) : 0,
    interactiveDensity: words > 0 ? clamp(interactive / Math.max(words, 1), 0, 1) : clamp(interactive / 10, 0, 1),
    wordCount: words,
    headingCount: headings,
    isFixed,
    isVisible,
    confidence,
    notes
  };
};

const inferStableSelector = (element: Element): string => {
  const id = element.id?.trim();
  if (id) return `#${CSS.escape(id)}`;

  const stableDataAttr = findStableDataAttr(element);
  if (stableDataAttr) return `${element.tagName.toLowerCase()}[${stableDataAttr.name}='${stableDataAttr.value}']`;

  const role = element.getAttribute("role");
  if (role) return `${element.tagName.toLowerCase()}[role='${CSS.escape(role)}']`;

  const classes = Array.from(element.classList)
    .filter((token) => token.length < 32)
    .slice(0, 2)
    .map((token) => `.${CSS.escape(token)}`)
    .join("");
  if (classes) {
    const scoped = buildScopedSelector(element, `${element.tagName.toLowerCase()}${classes}`);
    return scoped ?? `${element.tagName.toLowerCase()}${classes}`;
  }

  return element.tagName.toLowerCase();
};

const inferSelectorCandidates = (element: Element): string[] => {
  const primary = inferStableSelector(element);
  const role = element.getAttribute("role");
  const tag = element.tagName.toLowerCase();
  const candidates = [
    primary,
    role ? `${tag}[role='${CSS.escape(role)}']` : "",
    tag
  ]
    .map((value) => value.trim())
    .filter(Boolean);
  return Array.from(new Set(candidates)).slice(0, 3);
};

const findStableDataAttr = (element: Element): { name: string; value: string } | null => {
  const priority = ["data-testid", "data-test", "data-qa", "data-cy"] as const;
  for (const name of priority) {
    const value = element.getAttribute(name)?.trim();
    if (!value || value.length > 64) continue;
    if (/^[a-zA-Z0-9:_-]+$/.test(value)) {
      return { name, value: CSS.escape(value) };
    }
  }
  return null;
};

const buildScopedSelector = (element: Element, baseSelector: string): string | null => {
  const parentLandmark = element.closest("main, article, nav, aside, header, footer, section, [role='main'], [role='navigation']");
  if (!parentLandmark || parentLandmark === element) return null;
  const parentId = parentLandmark.id?.trim();
  if (parentId) return `#${CSS.escape(parentId)} ${baseSelector}`;
  const role = parentLandmark.getAttribute("role");
  if (role) return `${parentLandmark.tagName.toLowerCase()}[role='${CSS.escape(role)}'] ${baseSelector}`;
  return `${parentLandmark.tagName.toLowerCase()} ${baseSelector}`;
};

const computeHeadingHierarchyScore = (headings: Element[]): number => {
  if (!headings.length) return 0.36;
  let score = 0;
  let previous = 1;
  headings.slice(0, 20).forEach((heading, index) => {
    const current = Number(heading.tagName.slice(1));
    if (index === 0 && current === 1) score += 1;
    else if (Math.abs(current - previous) <= 1) score += 1;
    else if (current > previous) score += 0.6;
    else score += 0.75;
    previous = current;
  });
  return clamp(score / headings.slice(0, 20).length, 0, 1);
};

const estimateContrastRisk = (): number => {
  const style = window.getComputedStyle(document.body);
  const foreground = parseRgb(style.color);
  const background = parseRgb(style.backgroundColor || window.getComputedStyle(document.documentElement).backgroundColor);
  if (!foreground || !background) return 0.4;
  const luminanceA = relativeLuminance(foreground);
  const luminanceB = relativeLuminance(background);
  const ratio = contrastRatio(luminanceA, luminanceB);
  return clamp(1 - clamp((ratio - 1) / 6, 0, 1), 0, 1);
};

const parseRgb = (value: string): [number, number, number] | null => {
  const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

const relativeLuminance = ([r, g, b]: [number, number, number]): number => {
  const transform = (value: number) => {
    const scaled = value / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
  };
  const red = transform(r);
  const green = transform(g);
  const blue = transform(b);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrastRatio = (a: number, b: number): number => {
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
};

const uniqueSelectors = (selectors: string[]): string[] => Array.from(new Set(selectors.filter(Boolean)));

const domainSelectorOverrides = (
  hostname: string
): {
  primary: string[];
  distraction: string[];
  caution: string[];
} => {
  const domain = hostname.replace(/^www\./, "").toLowerCase();
  if (domain.endsWith("wikipedia.org")) {
    return {
      primary: ["#mw-content-text", "#content", "main", "article"],
      distraction: ["#vector-main-menu", "#mw-panel", "#p-lang", "#siteNotice", ".navbox"],
      caution: ["#searchform", "form#searchform", "nav", "#p-navigation"]
    };
  }
  if (domain.endsWith("umflint.edu")) {
    return {
      primary: ["main", "[role='main']", "#main-content", ".site-main", ".entry-content"],
      distraction: ["header", "footer", ".menu", ".nav", ".announcement", ".chatbot", ".cookie"],
      caution: ["nav", "form", ".search", "[role='navigation']"]
    };
  }
  if (domain.endsWith("google.com")) {
    return {
      primary: ["#search", "#rso", "main", "#center_col"],
      distraction: ["#rhs", "#top_nav", "#appbar", "header", "footer", "div[role='navigation']"],
      caution: ["form[role='search']", "textarea[name='q']", "input[name='q']"]
    };
  }
  return {
    primary: [],
    distraction: [],
    caution: []
  };
};

const queryAllAcrossOpenShadows = (selector: string): Element[] => {
  const results: Element[] = [];
  const roots: ParentNode[] = [document];
  const visited = new Set<ParentNode>();
  let discoveredShadowRoots = 0;

  while (roots.length) {
    const root = roots.shift();
    if (!root || visited.has(root)) continue;
    visited.add(root);
    results.push(...Array.from(root.querySelectorAll(selector)));

    if (discoveredShadowRoots >= MAX_SHADOW_ROOTS) continue;
    root.querySelectorAll<HTMLElement>("*").forEach((host) => {
      if (host.shadowRoot?.mode === "open" && !visited.has(host.shadowRoot)) {
        roots.push(host.shadowRoot);
        discoveredShadowRoots += 1;
      }
    });
  }

  return Array.from(new Set(results));
};
