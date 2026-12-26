# Account-Wide Theme Switch Design

## Goal

Let signed-in users choose light or dark appearance and keep that preference with their account across devices and sessions.

## Scope and defaults

- The selected theme applies to all authenticated member and admin routes.
- Signed-out login and registration pages remain light.
- Light is the default for new and existing accounts.
- The dark option reuses the approved Night Ledger charcoal-and-lime palette. Light retains the current light palette.
- No system-following option or additional palettes are included.

## Preference storage and data flow

Add a `themePreference` field to the existing Prisma `User` model, using `LIGHT` and `DARK` values and defaulting to `LIGHT`. The deployment already applies schema changes with `prisma db push`.

The authenticated profile API reads and updates the preference. Login, session refresh, and current-user responses include it so the client can apply the account setting as soon as authentication is restored. The client stores the preference in its existing authenticated user state; no browser-only preference is authoritative.

Apply the selected theme at the document root, independently of the current route. The existing member-dark tokens become the shared dark palette, while the current root tokens remain the light palette. The existing auth initialization loader remains in place until the preference is known.

## Controls and interaction

- Add an accessible sun/moon toggle to the global header. It is available on member and admin routes.
- Add an Appearance section with Light and Dark choices to the member Profile page.
- Both controls use the same account preference and remain synchronized.
- Apply a requested change immediately and persist it through the authenticated API.
- If saving fails, restore the previous theme and show an explicit error.
- Admin users can change the preference through the header; a separate admin profile page is not introduced.

## States and accessibility

- Existing accounts receive the Light default when the schema is applied.
- During authentication initialization, retain the existing loading state rather than rendering protected content with a temporary theme.
- Signed-out auth screens stay light because no account preference is available.
- Theme controls have accessible names and keyboard-operable controls; selection is not communicated by color alone.
- Save failures are announced through the existing notification/error pattern and do not silently persist a local-only choice.

## Verification

- Verify light and dark rendering on member and admin routes, including route changes and browser reload.
- Verify the preference survives logout/login and is returned by session refresh.
- Verify header and Profile controls remain synchronized and a failed save restores the previous selection with an error.
- Verify signed-out auth pages remain light and new/existing accounts default to light.
- Run the production build, backend checks, and focused UI/API tests.
- Check responsive layouts and accessibility in both themes, including keyboard navigation and automated accessibility scans.

## Out of scope

- System-preference detection.
- More than the Light and Dark palettes.
- Real-time theme synchronization between already-open sessions.
- An admin profile/settings page.
