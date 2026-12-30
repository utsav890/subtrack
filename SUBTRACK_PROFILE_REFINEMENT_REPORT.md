# SubTrack — Profile Page Refinement Report

Date: 2026-12-30
Scope: Member Profile page (`/member/profile`) and the profile/account backend routes.
No commit, merge or deploy was done.

## 1. Files changed

Frontend:
- `src/features/member/MemberProfilePage.tsx` — refined Profile page with real avatar, account, payment, theme, notification, deletion and sign-out flows.
- `src/features/member/profile/avatarCrop.ts` — new image file validation and canvas crop helpers.
- `src/features/member/profile/AvatarCropDialog.tsx` — new crop dialog with drag, zoom and preview.
- `src/utils/theme.ts` — new theme resolve/apply helpers for Light, Dark and System.
- `src/types/domain.ts` — `ThemePreference` now includes `'system'`.
- `src/services/apiClient.ts` — upload progress (XHR), new notification preference and account deletion methods, System theme normalization, upload abort on logout.
- `src/services/mockClient.ts` — mock support for avatar upload, notification preferences and account deletion.
- `src/App.tsx` — applies the resolved theme and listens to OS theme changes for System mode.
- `src/components/layout/AppHeader.tsx` — theme toggle works correctly when the saved preference is System.

Backend:
- `backend/prisma/schema.prisma` — `SYSTEM` theme value and three notification preference fields on `User`.
- `backend/prisma/migrations/20261230000000_profile_preferences/migration.sql` — migration SQL for the new enum value and columns.
- `backend/src/routes/users.ts` — notification preference endpoints, account deletion endpoint, `SYSTEM` theme accepted.

Tests:
- `src/features/member/MemberProfilePage.test.tsx` — new (8 tests).
- `src/features/member/profile/avatarCrop.test.ts` — new (3 tests).
- `backend/src/routes/profile.test.ts` — new (6 tests).

## 2. Functionality implemented

### Profile and avatar management
- Preset avatars keep a clear selected state: ring, check badge and `aria-pressed`.
- A visible "Reset to initials" action appears when a photo or preset is set.
- Upload flow: file type and 5 MB validation, local image preview, square crop with drag and zoom before upload, upload progress bar, error messages and toast feedback.
- Existing avatar persistence is unchanged (preset via profile API, upload via avatar endpoint).

### Account settings
- Display name validation: required, trimmed, maximum 100 characters, inline error on blur or submit.
- Save Changes is disabled when nothing changed or the input is invalid.
- Unsaved changes hint is shown.
- Email stays read-only; no email-change workflow was added.
- Success and failure provide both an inline banner and a toast.

### Payment details
- UPI ID format validation on the device (spaces and format). The UI clearly says the UPI ID is not verified against a live service.
- Copy UPI ID button with clipboard support, error handling and "Copied" feedback.
- UPI save is disabled when unchanged or invalid.
- QR code: large preview, replace and remove actions, upload progress bar, PNG/JPG/WebP and 5 MB validation.
- Removing the QR code asks for confirmation first.
- Payment endpoints stay authenticated and private; only the signed-in owner can read or change their own payment profile.

### Appearance settings
- Light, Dark and System options with selected styling.
- Theme applies immediately, saves to the user profile and persists after refresh and login.
- System mode follows OS theme changes live.
- All pages use the existing CSS tokens, so they follow the resolved theme.

### Notification preferences
- Push notifications, weekly email summaries and settlement reminders load from and save to the backend.
- A row shows "Saving…" while the request is pending. "Notification preferences saved." appears only after the backend confirms.
- API failures keep the old value and show an error.
- Browser notification permission states are shown (Allowed, Not enabled yet, Blocked, Not supported). Turning push on asks for permission when needed and refuses with a message when blocked.

### Account security (Danger Zone)
- The permanent Super Admin account sees a protected note and no delete button.
- The backend also refuses Super Admin deletion with 403.
- Deletion needs the current password and typing `DELETE`.
- The dialog explains consequences and handles errors such as owned groups, outstanding settlements or group financial history.
- Deletion is refused on the server when the user owns groups, has open settlements, has group expense/settlement/payment history, or has records with restrictive foreign keys. Clean accounts are deleted.

### Sign out
- Sign out now uses a confirmation dialog.
- Logout aborts tracked requests (including active uploads), clears the auth state, and returns to the login page.
- In-flight profile loads ignore results after unmount.

### Mobile UX
- Reduced vertical spacing (`space-y-4` on mobile).
- Consistent card padding, wrapping long names and emails, full-width or compact buttons with `min-h-11` touch targets.
- Hidden file inputs paired with labelled tap targets.
- Content keeps the existing bottom padding for the fixed mobile navigation.

## 3. Backend changes
- `GET /users/me/notification-preferences` returns the three preferences.
- `PATCH /users/me/notification-preferences` validates booleans, saves them and writes an activity entry.
- `DELETE /users/me` requires authentication, password re-authentication and `confirmation: 'DELETE'`. It blocks Super Admin accounts and accounts with owned groups, open settlements or restrictive financial history, then deletes the account.
- `PATCH /users/me/profile` accepts `SYSTEM` in `themePreference`.
- Migration file adds the enum value and columns. Apply it with your normal Prisma migration deploy step before using notification preferences in production.

No financial calculation, settlement logic, FastAPI code or authorization rule was weakened.

## 4. Tests executed and results
- `npx vitest run src/features/member/MemberProfilePage.test.tsx src/features/member/profile/avatarCrop.test.ts src/services/apiClient.test.ts`
  - 3 files, 27 tests passed (8 Profile page, 3 crop helpers, 16 existing apiClient tests).
  - Covers avatar validation/crop/progress/reset, display name validation/save/failure, UPI validation/save/copy, QR validation/upload/remove confirmation, Light/Dark/System theme, notification save/failure/permission, account deletion safeguards and Super Admin UI protection, and sign-out confirmation.
- Backend `npx tsx --test src/routes/profile.test.ts`
  - 6 tests passed: Super Admin deletion block, DELETE text/password check, owned group/open settlement/history blocks, clean account delete, notification preference persistence and validation, `SYSTEM` theme update.
- `npm run build` — passed.
- Backend `npx tsc --noEmit` — passed.
- `npx prisma generate` — passed.

## 5. Security checks
- Super Admin deletion is blocked on the server (403) before any database checks, and hidden in the UI.
- Account deletion requires a valid session, the correct current password, the exact `DELETE` confirmation and no blocking financial records.
- Payment profile endpoints keep authentication; the public payment profile endpoint still requires a shared active group.
- Existing logout cancels in-flight requests and prevents stale auth state from returning; active uploads are cancelled too.
- No secrets were printed or stored in code.
- Validation exists on both the client and the server for preferences and deletion input.

## 6. Remaining issues
- Visual check in a real browser was not done (no working browser in the sandbox). Mobile narrow widths, desktop spacing, dark mode and System live switching were not viewed. Please check these in a browser.
- The migration `20261230000000_profile_preferences` must be applied to the deployed database before notification preferences or System theme work in production.
- Push and email preferences are stored only. Actual delivery of push notifications and weekly emails is not implemented in this task.
- UPI format validation is local. No UPI verification service is called, and QR content is not scanned or verified.
- Account deletion blocks any member with group financial history; such users must contact the owner. There is no self-service data export.
- Avatar cropping uses canvas; very old browsers without `canvas.toBlob` will show a clear error instead of uploading.
- The production build passed after the last source edits; only test files changed after that build.
