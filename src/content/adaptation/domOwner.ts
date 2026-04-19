const ROOT_ID = "aw-extension-root";
const STYLE_ID = "aw-extension-style";
const ROOT_CLASS = "aw-root";
const TRANSIENT_ROOT_CLASSES = [
  "aw-reduce-motion",
  "aw-low-stimulus",
  "aw-focus-main",
  "aw-contrast-high",
  "aw-contrast-enhanced",
  "aw-contrast-calm"
] as const;

export const AW_ROOT_CLASS = ROOT_CLASS;

export class DomOwner {
  ensureRoot(): HTMLElement {
    let root = document.getElementById(ROOT_ID) as HTMLElement | null;
    if (!root) {
      root = document.createElement("div");
      root.id = ROOT_ID;
      root.setAttribute("aria-hidden", "true");
      root.style.all = "initial";
      root.style.position = "fixed";
      root.style.inset = "0";
      root.style.pointerEvents = "none";
      root.style.zIndex = "2147483000";
      document.documentElement.appendChild(root);
    }
    return root;
  }

  ensureStylesheet(cssText: string): void {
    let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = cssText;
  }

  ensureLayer(id: string, className?: string): HTMLElement {
    const root = this.ensureRoot();
    let layer = root.querySelector<HTMLElement>(`[data-aw-layer='${id}']`);
    if (!layer) {
      layer = document.createElement("div");
      layer.setAttribute("data-aw-layer", id);
      root.appendChild(layer);
    }
    layer.className = className ?? "";
    return layer;
  }

  clearLayers(): void {
    const root = document.getElementById(ROOT_ID);
    if (root) {
      root.innerHTML = "";
    }
  }

  removeAll(): void {
    document.documentElement.classList.remove(ROOT_CLASS, ...TRANSIENT_ROOT_CLASSES);
    document.getElementById(ROOT_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    document.documentElement.removeAttribute("data-aw-reading-guide");
    document.documentElement.removeAttribute("data-aw-preview");
  }
}

export const baseAdaptiveCss = `
html.${ROOT_CLASS} {
  --aw-font-scale: 1;
  --aw-line-height: 1.5;
  --aw-letter-spacing: 0.01em;
  --aw-word-spacing: 0.08em;
  --aw-max-line-width: 75ch;
  --aw-focus-intensity: 0.35;
  --aw-target-size-boost: 0.1;
  --aw-heading-emphasis: 0.3;
  --aw-link-visibility: 0.2;
  --aw-form-readability: 0;
  --aw-dim-intensity: 0;
  --aw-progressive-level: 0;
  --aw-reading-guide-y: 42vh;
  --aw-reading-guide-visible: 0;
  --aw-font-family: inherit;
}

html.${ROOT_CLASS} body {
  line-height: var(--aw-line-height);
  letter-spacing: var(--aw-letter-spacing);
  word-spacing: var(--aw-word-spacing);
  font-family: var(--aw-font-family), system-ui, sans-serif;
}

html.${ROOT_CLASS} p,
html.${ROOT_CLASS} li,
html.${ROOT_CLASS} article,
html.${ROOT_CLASS} section,
html.${ROOT_CLASS} blockquote {
  max-width: var(--aw-max-line-width);
}

html.${ROOT_CLASS} a {
  text-decoration-thickness: calc(1px + var(--aw-link-visibility) * 2px);
  text-underline-offset: 0.16em;
  text-decoration-skip-ink: auto;
}

html.${ROOT_CLASS} h1,
html.${ROOT_CLASS} h2,
html.${ROOT_CLASS} h3,
html.${ROOT_CLASS} h4,
html.${ROOT_CLASS} h5,
html.${ROOT_CLASS} h6,
html.${ROOT_CLASS} [role="heading"] {
  letter-spacing: calc(0.008em + var(--aw-heading-emphasis) * 0.03em);
  text-wrap: balance;
}

html.${ROOT_CLASS} button,
html.${ROOT_CLASS} [role="button"],
html.${ROOT_CLASS} input,
html.${ROOT_CLASS} select,
html.${ROOT_CLASS} textarea,
html.${ROOT_CLASS} a {
  min-height: calc(28px + var(--aw-target-size-boost) * 18px);
}

html.${ROOT_CLASS} input,
html.${ROOT_CLASS} textarea,
html.${ROOT_CLASS} select {
  padding: calc(0.24rem + var(--aw-form-readability) * 0.4rem);
}

html.${ROOT_CLASS}.aw-reduce-motion *,
html.${ROOT_CLASS}.aw-reduce-motion *::before,
html.${ROOT_CLASS}.aw-reduce-motion *::after {
  animation-duration: 0.01ms !important;
  animation-iteration-count: 1 !important;
  transition-duration: 0.01ms !important;
  scroll-behavior: auto !important;
}

html.${ROOT_CLASS}.aw-low-stimulus body {
  filter: saturate(0.86) contrast(0.96) brightness(0.98);
}

html.${ROOT_CLASS}.aw-contrast-calm body {
  filter: saturate(0.9) contrast(0.97) brightness(0.98);
}

html.${ROOT_CLASS}.aw-contrast-high body {
  filter: contrast(1.2) brightness(1.02);
}

html.${ROOT_CLASS}.aw-contrast-enhanced body {
  filter: contrast(1.08);
}

html.${ROOT_CLASS} [data-aw-dimmed="true"] {
  opacity: calc(1 - var(--aw-dim-intensity) * 0.58);
}

html.${ROOT_CLASS} [data-aw-progressive="collapsed"] {
  max-height: calc(4rem + var(--aw-progressive-level) * 2rem);
  overflow: hidden;
  position: relative;
}

html.${ROOT_CLASS}.aw-focus-main [data-aw-focus-main="peripheral"] {
  opacity: calc(1 - var(--aw-focus-intensity) * 0.58);
}

html.${ROOT_CLASS}[data-aw-reading-guide="true"] #${ROOT_ID} .aw-reading-guide {
  opacity: calc(0.18 + var(--aw-reading-guide-visible) * 0.62);
}

#${ROOT_ID} .aw-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

#${ROOT_ID} .aw-reading-guide {
  position: absolute;
  left: 4vw;
  right: 4vw;
  top: var(--aw-reading-guide-y);
  height: 2.4rem;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(59, 130, 246, 0), rgba(59, 130, 246, 0.14), rgba(59, 130, 246, 0));
  box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.18);
  opacity: 0;
  transform: translateY(-50%);
  transition: opacity 120ms ease;
}

#${ROOT_ID} .aw-chip-stack {
  position: fixed;
  top: 16px;
  right: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
}

#${ROOT_ID} .aw-chip {
  pointer-events: none;
  font-family: system-ui, sans-serif;
  font-size: 12px;
  line-height: 1.3;
  color: #e2e8f0;
  background: rgba(15, 23, 42, 0.82);
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 999px;
  padding: 6px 10px;
  box-shadow: 0 8px 24px rgba(2, 6, 23, 0.22);
}

#${ROOT_ID} .aw-summary-overlay {
  position: fixed;
  right: 16px;
  bottom: 16px;
  width: min(320px, calc(100vw - 32px));
  padding: 12px 14px;
  border-radius: 16px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.9);
  color: #e2e8f0;
  font-family: system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  box-shadow: 0 18px 40px rgba(2, 6, 23, 0.34);
}

#${ROOT_ID} .aw-summary-overlay h3 {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 700;
}

#${ROOT_ID} .aw-summary-overlay p {
  margin: 0 0 8px;
  color: rgba(226, 232, 240, 0.92);
}

#${ROOT_ID} .aw-summary-overlay ul {
  margin: 0;
  padding-left: 18px;
}

#${ROOT_ID} .aw-summary-overlay li {
  margin: 0 0 4px;
}
`;
