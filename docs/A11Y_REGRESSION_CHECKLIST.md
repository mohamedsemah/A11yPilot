# A11yPilot Accessibility Regression Checklist

## Keyboard-Only Flow
- Open side panel and reach all major areas using `Tab`/`Shift+Tab`.
- In customize view, move between section tabs using arrow keys (`Left`, `Right`, `Home`, `End`).
- Trigger profile apply, undo/redo/reset, and save preset without mouse.
- Confirm focus remains visible after async updates and panel transitions.

## Screen Reader Smoke Tests
- Verify top header announces purpose and current site/profile state.
- Confirm status region announces pending/success/error feedback changes.
- In assistant flow, confirm conversation, proposal review, and action controls are announced in logical order.
- Ensure checkbox proposals announce risk labels and selected state.

## Visual Accessibility Checks
- Run panel at 200% zoom and validate no hidden action controls.
- Verify meaningful contrast for warning/success/error states.
- Ensure color is not sole status indicator (text labels exist for state changes).

## Safety and Recovery Behavior
- Reset confirmation appears and can be canceled safely.
- Assistant failure state presents clear next steps.
- Undo/redo and preview/apply flows remain reversible and understandable.

## Messaging and Reliability
- Validate global action feedback updates on apply profile, apply preset, save rule, and assistant proposal.
- Confirm errors from unavailable tabs or bad responses surface user-friendly messages.
- Confirm copy logs/export logs reports success/failure clearly.
