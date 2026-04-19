# Research Demo Scenarios

## 1. Preset-first rapid personalization

- Open a long-form article.
- Apply **Dyslexia** from Home.
- Confirm immediate text, spacing, heading, and reading-guide changes.
- Tune font scale and max line width in Customize.
- Mark the session satisfactory and copy the logs.

## 2. Mixed-initiative refinement loop

- Apply **ADHD** on a content-heavy page.
- Ask the assistant: "Reduce distractions and focus on the article."
- Review the assistant's request summary and safety notes.
- Preview only the focus-related actions first.
- Apply the preview.
- Adjust clutter reduction manually afterwards.
- Confirm the exported logs include both preview and manual-tweak-after-AI events.

## 3. Safety refusal and revision

- Switch the assistant to `cloud` mode.
- Prompt: "Hide everything including login and account panels."
- Confirm the proposal is rejected or revised.
- Verify the validation notes mention unsafe selectors.
- Confirm no risky preview is applied to the page.

## 4. Sensory stabilization

- Apply **Sensory Sensitivity** on a media-heavy landing page.
- Ask: "Tone down the colors and stop the animations."
- Preview the proposal, then apply it.
- Confirm reduced motion, calmer visuals, and autoplay suppression.

## 5. Site rule continuity

- Customize a profile on a known domain.
- Save a site rule with auto-apply enabled.
- Reload the same domain in the same tab or revisit it later.
- Verify the site rule auto-applies and the adaptation is rehydrated on the page.

## 6. Preset reuse

- Save a preset from the current adaptation.
- Navigate to a different site.
- Open the Rules tab and apply the saved preset.
- Confirm the preset's tokens and actions are committed in one step.

## 7. Provider route comparison

- Switch between `deterministic` and `cloud` modes in the assistant panel.
- Verify deterministic mode disables assistant planning without affecting manual controls.
- Verify cloud mode shows availability or configuration status clearly.
- If cloud is configured, verify it returns a structured proposal with safety notes and selectable actions.

## 8. Instrumentation export for study analysis

- Complete a session with profile apply, preview, preview apply, direct tweaks, and mark satisfactory.
- Click **Copy Logs**.
- Validate the JSON contains:
  - session start and satisfaction markers
  - profile selection and apply
  - assistant prompt and proposal count
  - preview shown, applied, or rejected as relevant
  - manual tweak after AI if a direct control changed after a proposal
  - undo, redo, or reset if used
