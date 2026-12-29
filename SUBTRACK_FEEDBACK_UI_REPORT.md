# SubTrack — Feedback Page UI/UX Refinement Report

Date: 2026-12-29

## Backend and data model inspection

Inspected before making changes:

- `backend/prisma/schema.prisma` — `Feedback` model fields: `type`, `title`, `description`, `status` (default `open`), `priority`, `adminNotes`, `adminId`, `resolvedAt`, `createdAt`, `updatedAt`.
- `backend/src/routes/feedback.ts` — `GET /feedback` returns the signed-in user's own rows (all scalar fields, including `adminNotes`, `resolvedAt`, `updatedAt`). `POST /feedback` accepts only `type` (`bug | feature | praise | general`), `title` (max 200) and `description` (max 2000).
- `backend/src/routes/admin.ts` — `PATCH /admin/feedback/:id` lets an admin set `status` (`open | in-progress | resolved | declined`), `priority` and `adminNotes`. When status becomes `resolved`, `resolvedAt` and `adminId` are set.
- `src/services/apiClient.ts` — existing `listMyFeedback` and `submitFeedback` methods were reused unchanged.

No backend files were modified.

## Implementation details

### 1. Feedback submission form

- Preserved the existing fields: type, title and description.
- Replaced the type dropdown with a 2x2 grid of selectable option cards. Each option has an icon, label and (on larger screens) a short hint. Native radio inputs are used for keyboard and screen-reader support, with a spring check indicator and tap feedback.
- Added live character counters for title (`x / 200`) and description (`x / 2000`), matching the backend limits.
- Added inline validation messages for empty and too-long title/description. The existing error toast is still shown for invalid submits. Validation clears as the user types.
- Added clear focus rings and error borders on the title and description inputs.
- The submit button uses the existing `Button` loading state and press feedback.
- Submission still calls `apiClient.submitFeedback` with trimmed `{ type, title, description }`, resets the form, shows the same success toast and reloads history.
- Attachments were **not** added. The backend `POST /feedback` schema accepts text fields only and has no upload route for feedback, so adding attachments would need a backend change.

### 2. Feedback history

- Added interactive filter tabs: All, Bug, Feature, Praise and General, each with a count. Tabs are scrollable inside their container on narrow screens.
- Feedback cards now show the type icon, title, two-line description preview, type label, status badge, relative date and a "Team replied" marker when an admin response exists.
- Added a detail modal for each submission. It shows the type, status, full description, submitted timestamp, admin response (when present) and an update timestamp.
- Added category-specific empty states, for example "No praise feedback yet". All-empty still shows "No feedback yet".
- Added a load-error banner with a Retry action; history reloads without a full-page skeleton flash after submit.

### 3. Status tracking

Mapping used in the UI:

- `open` → **Submitted** — neutral surface badge with clock icon.
- `under-review` → **Under Review** — lime accent tint badge. Display support only; the current backend/admin schema cannot set this status, so it is not offered anywhere and no record is changed.
- `in-progress` → **In Progress** — warning container badge.
- `resolved` → **Resolved** — success container badge with check icon.
- `declined` → **Declined** — danger container badge with cross icon.

Statuses come only from the backend record. No status is created or changed on the client, and existing records are untouched.

### 4. Admin responses

- Admin replies are shown from the existing `adminNotes` field in the detail view, under "Response from the SubTrack team", with a distinct success-tinted block, icon and "SubTrack team" label so it is visually separate from the user's message.
- The timestamp shown is the record's `updatedAt` (falling back to `resolvedAt`), which changes when an admin updates the feedback.
- The member GET response does not include the admin user's name, so no admin name is shown or invented.
- When `adminNotes` is empty, the detail view says "No team response yet. Status updates will appear here." No fake replies are rendered.

### 5. Motion animations

Uses the existing `framer-motion` dependency only:

- Staggered entrance for feedback cards when the list loads or a filter changes.
- Animated check and spring scale for type selection.
- Fade/slide reveal for the form card and the success confirmation card.
- Animated check-mark draw in the success confirmation.
- Button press feedback through the existing `Button` component and tap scaling on option cards and feedback rows.
- Smooth filter transitions with `AnimatePresence` and layout position animation.
- `useReducedMotion` disables entrance, layout and count animations when the user prefers reduced motion.

### 6. Responsive design

- All containers use `min-w-0` and text uses `break-words` or `line-clamp-2` to prevent horizontal overflow.
- Filter tabs scroll inside their own strip instead of widening the page.
- Type options use a compact 2-column grid; hints hide on narrow screens. Inputs and buttons keep at least 44px touch height on mobile.
- The page keeps the existing `AppShell` bottom navigation and safe-area padding; no layout or navigation code was changed.
- The detail view uses the existing `Modal`, which becomes a bottom sheet on mobile.

## Files changed / created

- `src/features/member/FeedbackPage.tsx` — redesigned member Feedback page.
- `src/features/member/FeedbackPage.test.tsx` (new) — component tests for filters, status labels, detail view, admin response display, empty state, validation and submission.
- `SUBTRACK_FEEDBACK_UI_REPORT.md` (new) — this report.

No other modules, APIs, authentication or settlement/finance code were changed. No new dependencies were added.

## Test results

- `npm run build` (`tsc -b && vite build`): passed.
- `npx vitest run src/features/member/FeedbackPage.test.tsx`: 4 tests passed:
  - Status labels for Submitted, In Progress, Resolved and Declined; type filtering; detail view with and without an admin response; update timestamp shown.
  - Category empty state for a filter with no submissions.
  - Inline validation errors, error toast and no submit call for invalid input; character counters update.
  - Trimmed submission payload with selected type, success confirmation animation content, success toast, history reload and new item shown.

## Remaining issues

- The page was not visually checked in a browser in this environment. Check `/member/feedback` on a narrow Android screen and on desktop, in light and dark mode.
- "Under Review" cannot be set because the backend status enum is `open | in-progress | resolved | declined`. The UI labels `open` as "Submitted". Adding a real Under Review state would need a backend change and was not done.
- Attachments were not added because the feedback API does not support them.
- The existing unrelated `SettlementPage.test.tsx` unhandled timer error was not changed.
- Changes are uncommitted, as required.
