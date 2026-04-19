# A11yPilot Architecture

## Research objective

A11yPilot operationalizes a mixed-initiative model for accessibility personalization on arbitrary websites. It combines preset profiles, direct manipulation, and conversational refinement while keeping all page mutation deterministic, reversible, auditable, and safe.

## Runtime layers

### `src/sidepanel`

- React side-panel UI for profile selection, direct controls, assistant review, recent changes, presets, and site rules.
- Zustand store that mirrors the active tab's canonical session state from background.
- Trust-oriented assistant presentation: request summary, safety notes, selectable preview actions, and patch history.

### `src/background`

- Canonical tab session owner.
- Coordinates reload continuity, same-domain session hydration, site-rule auto-apply, preview state, patch history, undo, redo, reset, provider mode, and instrumentation.
- Fetches structured page maps from content and routes assistant requests through the AI orchestration layer.

### `src/content`

- Generates structured page maps from the live DOM.
- Owns deterministic adaptation execution, extension-scoped overlays, selector safety, and mutation-based re-rendering.
- Replays committed and preview actions after SPA changes or reload rehydration.

### `src/shared`

- Zod schemas for profiles, tokens, page maps, typed action proposals, validation results, patches, site rules, presets, provider modes, and tab session state.
- Shared messaging contracts between side panel, background, and content runtime.
- Profile baselines and profile-to-action helpers.

### `src/ai`

- Provider abstraction with a structured cloud route.
- Multi-agent flow:
  - Profile Agent
  - Page Analysis Agent
  - Transformation Agent
  - Validation Agent
  - Supervisor Agent
- Prompt templates and safety policy for schema-valid, reversible action proposals.

### `src/instrumentation`

- Typed study-event logger plus structured runtime logger for end-to-end observability and export.

## Canonical session model

The background process stores a per-tab `ExtensionTabState` that includes:

- active profile, active preset id, resolved site rule id
- current accessibility tokens
- committed actions
- preview actions
- structured page map
- patch history plus current history index
- provider mode and provider availability status
- conversation history
- session timing fields and manual-tweak counters

This state is the source of truth. Content does not decide what should be active; it only renders the synchronized session state.

## Patch lifecycle

A11yPilot uses explicit committed patches rather than token snapshots alone.

Each patch stores:

- source (`profile`, `manual`, `ai`, `preset`, `siteRule`, `system`)
- user-facing label and explanation
- before and after tokens
- before and after committed actions
- profile, preset, and rule provenance
- effective actions and skipped actions after content execution

Undo and redo move across this patch history and then resynchronize the entire session to content.

## Data flow

```mermaid
flowchart LR
  panel["SidePanel UI"] --> store["Zustand Store"]
  store --> background["Background Supervisor"]
  background --> state["Canonical Tab State"]
  background --> content["Content Runtime"]
  content --> pageMap["Structured Page Map"]
  pageMap --> background

  background --> ai["AI Orchestrator"]
  ai --> provider["Cloud Provider"]
  provider --> supervisor["Supervisor Agent"]
  supervisor --> profile["Profile Agent"]
  supervisor --> page["Page Analysis Agent"]
  supervisor --> transform["Transformation Agent"]
  supervisor --> validate["Validation Agent"]
  validate --> background

  background --> logs["Instrumentation Logger"]
  background --> storage["chrome.storage sync/local"]
```

## Assistant protocol

1. Side panel sends the latest user request.
2. Background refreshes the current page map from content.
3. Supervisor collects:
   - selected profile intent
   - current tokens
   - structured page analysis
   - recent conversation turns
   - latest user request
4. Transformation generates schema-valid `ActionProposal[]`.
5. Validation rejects or revises unsafe or unsupported proposals.
6. Side panel receives a plan with request summary, safety notes, confidence, and comparison summary.
7. The user previews selected actions and either applies or rejects them.
8. Previewed actions live in `previewActions` until committed or cleared.

## Safety model

Defense in depth:

1. Prompt-level allowlist constrains action types and params.
2. Zod parsing rejects malformed proposals.
3. Validation rejects or revises:
   - global selectors
   - account, auth, payment, billing, and security selectors
   - malformed selectors
   - broad hide or collapse coverage
   - hiding or collapsing primary content
   - selector targeting outside the distraction model
4. Content runtime refuses risky selectors and sensitive nodes.
5. Full reset, undo, redo, and preview rejection are always available.

## Reload and SPA continuity

- Same-domain reloads preserve the current tab session state.
- New-domain navigation creates a fresh session and auto-applies a matching saved site rule when enabled.
- Content observes DOM mutations and re-renders the current committed and preview state after debounce.
- Background proactively re-syncs the session on tab update completion.

## Provider strategy

- `deterministic`
  - Assistant disabled.
  - All deterministic features remain available.
- `cloud`
  - Direct structured-output model provider when environment variables are configured.
  - Structured page summaries are sent instead of raw full-page HTML.

## Instrumentation coverage

Tracked events include:

- session start and satisfaction
- provider mode changes
- profile selection and apply
- direct customization changes
- assistant prompt and proposal return
- preview shown, applied, or rejected
- actions applied, undone, redone, or reset
- site rule save and auto-apply
- preset apply
- manual tweaks after AI
- validation revised or rejected

## Runtime logging coverage

Structured runtime logs now capture:

- background message receipt, routing, sync, and failure paths
- tab hydration, provider-status refresh, and patch creation
- assistant orchestration start, provider resolution, success, and failure
- content session sync, mutation replay, reset, and action skips
- sidepanel request dispatch, initialization, preview, apply, and export actions
