# A11yPilot

A11yPilot is a Chrome Manifest V3 research prototype for mixed-initiative accessibility personalization on arbitrary web pages. It combines profile-first adaptation, direct controls, site-specific persistence, and a preview-first assistant flow while keeping every page mutation deterministic, typed, reversible, and auditable.

## What is implemented

- Five distinct accessibility profiles: Dyslexia, ADHD, Impaired Vision, Sensory Sensitivity, and Cognitive Overload.
- Canonical background-owned tab state with committed actions, preview actions, patch history, undo, redo, reset, and same-domain reload continuity.
- Auto-applying site rules and reusable saved presets.
- Heuristic page analysis that produces a structured page map for landmarks, distractions, forms, motion, readability, and caution regions.
- Deterministic adaptation engine with extension-owned overlays, summary-first support, reading guide, safer selector handling, and SPA mutation replay.
- Two assistant routes:
  - `deterministic` keeps assistant planning disabled while preserving profiles, direct controls, persistence, and instrumentation.
  - `cloud` enables structured assistant planning with validation, preview, and explicit apply or reject.
- Trust-oriented assistant UI with request summary, safety notes, proposal review, per-action selection, preview, apply, reject, and recent patch history.
- Instrumentation export for research sessions, including preview, provider, manual-tweak-after-AI, and satisfactory-session markers.
- Structured runtime logging across background, content, AI orchestration, and sidepanel state, exported alongside study instrumentation.

## Stack

- Chrome Extension MV3
- TypeScript
- React + Vite
- Zustand
- Tailwind CSS
- Zod
- Framer Motion

## Project layout

```text
project-root/
  public/
    manifest.json
  src/
    ai/
      agents/
      prompts/
      providers/
      safety/
    background/
    content/
      adaptation/
      analysis/
    instrumentation/
    shared/
    sidepanel/
      components/
      state/
  README.md
  ARCHITECTURE.md
  RESEARCH_DEMO_SCENARIOS.md
  package.json
  tsconfig.json
  vite.config.ts
```

## Setup

1. Install dependencies:
   - `npm install`
2. Type-check:
   - `npm run typecheck`
3. Build the extension:
   - `npm run build`
4. Load into Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked**
   - Select `dist`
5. Pin the extension and open any regular `http(s)` page.
6. Click the extension action to open the side panel.

## Assistant routes

A11yPilot exposes two assistant routes:

- `deterministic`
  - No assistant calls are made.
  - Profiles, direct controls, site rules, presets, undo, redo, reset, and instrumentation remain available.
- `cloud`
  - Uses a direct structured-output provider call.
  - Requires build-time environment variables.
  - The provider only receives the structured page summary, current tokens, recent assistant turns, and latest request.

### Cloud mode environment variables

Set these before building if you want the direct cloud route:

- `VITE_AI_ENDPOINT`
- `VITE_AI_API_KEY`
- `VITE_AI_MODEL=gpt-5`
- `VITE_ENABLE_UNSAFE_DIRECT_CLOUD=true`

Direct cloud mode is intentionally opt-in because embedding API keys in an extension bundle is not production-safe. For real deployments, route model access through a secure backend.

## Core behaviors

### Deterministic route

- Apply one of the five profiles.
- Refine through direct controls across text, layout, color, motion, and focus or reading tools.
- Save the current state as a preset.
- Save the current state as a site rule and auto-apply it on future visits.
- Undo, redo, reset, and reload without losing the current same-domain session.

### Assistant route

- Uses the current profile, current tokens, page map, and recent conversation context.
- Produces typed `ActionProposal[]` only.
- Runs validation before preview.
- Lets the user preview selected actions and then apply or reject them.
- Tracks assistant-applied patches separately from manual direct-control tweaks.

## Safety boundaries

- No arbitrary model-authored JavaScript execution.
- No remote script injection.
- No click, submit, purchase, or authentication automation.
- Sensitive login, account, payment, billing, and security selectors are blocked.
- Main content cannot be broadly hidden or collapsed by default.
- Validation narrows or rejects over-broad selector targeting.
- Undo and reset are always available.
- Assistant confidence, validation status, and safety notes are surfaced in the UI.

## Instrumentation export

Use **Copy Logs** in the side panel header. The exported JSON now includes both study instrumentation and structured runtime logs.

Research-oriented events include:

- session start and satisfactory markers
- profile selected and applied
- direct customization changes
- assistant prompt submission
- proposal count returned
- preview shown, applied, or rejected
- actions applied, undone, redone, or reset
- provider mode changes
- site rule saved or auto-applied
- preset applied
- manual tweaks after AI
- validation revisions or rejections

Runtime logs include:

- background message routing and tab hydration
- provider resolution and assistant request lifecycle
- state-manager patch, preview, undo, redo, and reset transitions
- content session sync, mutation replay, and action skips
- sidepanel request dispatch and export activity

## Key entrypoints

- Background supervisor: `src/background/index.ts`
- Tab state manager: `src/background/stateManager.ts`
- Content runtime: `src/content/index.ts`
- Page analyzer: `src/content/analysis/pageAnalyzer.ts`
- Adaptation engine: `src/content/adaptation/engine.ts`
- Side panel app: `src/sidepanel/App.tsx`
- Shared contracts: `src/shared/schemas.ts`

## Known limitations

- Page understanding is heuristic and intentionally conservative.
- Preview is action-level and text-summary-based, not a visual side-by-side page diff.
- Direct cloud integration uses a generic request and response contract and should be adapted to your production model API.
- The summary overlay is heuristic rather than a full semantic summarizer.
- A11yPilot does not claim WCAG compliance for third-party pages.
