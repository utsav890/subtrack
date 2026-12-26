# Member Night Ledger UI Design

## Goal

Improve the member experience with a charcoal-and-lime visual theme and subtle, consistent motion. Preserve existing behavior and use the project's installed Framer Motion rather than adding animation dependencies.

## Scope

Apply the design to all member routes:

- Dashboard and groups list
- Group details and add-expense flow
- Expense details and settlements
- Activity and profile

Login, registration, and admin pages remain unchanged. No MCP-server integration is added to the product; browser and design tools are used only during implementation and verification.

## Visual direction

**Night Ledger** — a low-light shared-expense ledger with charcoal surfaces, lime focal accents, and the existing typography and information hierarchy. Retain the current page structure and content; this is a scoped theme and motion pass, not a feature redesign.

Use the selected charcoal/lime palette across member navigation, content, shared UI components, and member-facing feedback. Keep success, warning, and error states distinguishable and readable.

## Motion behavior

Extend the existing shared Framer Motion variants and route wrapper:

- Route and content entrances use opacity and small translations, typically 140–200ms.
- Lists reveal gently with a short stagger; interactive cards may use restrained hover/tap feedback.
- Avoid bounce, looping effects, large travel, and animated balance counting.
- Motion must not delay interaction, change focus, or cause layout shifts.
- Respect `prefers-reduced-motion`: remove travel and stagger and make state changes immediate.

## UI states

Keep the current loading skeletons, empty states, errors, retry actions, and success/error feedback. Apply only restrained entrances to these states; do not hide errors, remove recovery actions, or animate placeholder data as real data.

## Implementation boundaries

Use the current shared theme variables and motion helpers, scoped to the member experience. Keep existing routes, data flow, labels, and business behavior intact. Do not add a dependency or alter admin/auth styling.

## Verification and acceptance

- Production build and existing lint checks pass.
- Verify representative member routes in a browser at desktop and mobile widths.
- Check reduced-motion behavior and confirm no horizontal overflow or obscured content.
- Confirm member loading, empty, error, and populated states remain understandable and actionable.
- Confirm admin and auth pages retain their current appearance and behavior.
