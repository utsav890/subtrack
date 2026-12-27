# Account-Wide Theme Switch Implementation Plan

## Goal

Implement the approved light/dark theme preference on the account, with a header toggle and a Profile appearance setting.

## 1. Persist the preference in the backend

- Add a Prisma `ThemePreference` enum with `LIGHT` and `DARK`.
- Add `themePreference` to `User`, defaulting to `LIGHT` for both existing and new accounts.
- Extend the authenticated profile GET/PATCH endpoint and its validation to read and update the preference.
- Include the preference in register, login, refresh, and current-user responses.
- Regenerate Prisma Client and verify backend TypeScript/build behavior. Confirm deployment continues to apply the schema through `prisma db push`.

## 2. Carry preference through frontend auth state

- Add the typed preference to the shared `User`/`ApiUser` model.
- Add the profile update API call and a typed AuthContext operation for changing the current user's preference.
- Ensure successful updates replace the current user state; failed updates surface an error and do not leave a local-only preference.
- Keep authentication initialization behavior so protected content is not rendered before the user preference is available.

## 3. Apply themes globally

- Replace route-derived `member-dark` behavior with authenticated-user preference at the document root.
- Keep signed-out login/register pages light.
- Preserve the current light tokens and generalize the Night Ledger dark tokens for member, admin, and authenticated shared layouts.
- Check shared states and any hard-coded surfaces for readability in both themes.

## 4. Add synchronized theme controls

- Add an accessible sun/moon toggle to the global header on member and admin routes.
- Add Light/Dark choices in a Profile Appearance section.
- Route both controls through the same preference update operation.
- Apply changes immediately, then roll back and show an error if persistence fails.

## 5. Add focused regression coverage

- Backend: verify default value, authenticated preference update/read, and preference in login/session responses.
- Frontend: verify initial theme hydration, header/Profile synchronization, immediate changes, rollback on save failure, and light signed-out auth pages.
- Browser: cover member/admin routes at mobile and desktop widths and run automated accessibility checks in both themes.

## 6. Validate

- Run Prisma generation and backend build/tests.
- Run the focused frontend Playwright suite, production build, and lint.
- Inspect representative member/admin pages in both themes for overflow, contrast, and focus visibility.

## Dependencies and constraints

- Backend schema/API work precedes frontend preference hydration and controls.
- No new dependency is required.
- Do not add a system theme, more palettes, a separate preferences table, or real-time cross-session synchronization.
