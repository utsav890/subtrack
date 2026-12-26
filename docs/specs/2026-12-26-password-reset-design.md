# Password Reset Design

## Goal

Make the existing “Forgot password?” entry point provide a secure, working way for an account owner to set a new password through email.

## Scope

- Add public `/forgot-password` and `/reset-password` screens using the existing light `AuthLayout`.
- Implement the existing backend forgot/reset endpoints.
- Send one-time reset links through Resend's HTTP API with a bounded request timeout.
- Invalidate existing login sessions after a successful password reset.
- Do not add password display, default admin credentials, or an admin-set-password screen.

## User experience

### Requesting a reset

- The login page’s “Forgot password?” link opens `/forgot-password`.
- The request form accepts an email address and preserves input on recoverable errors.
- For a valid request, show the same confirmation whether or not the account exists.
- If reset delivery is unavailable, show an actionable generic service error without disclosing account existence.

### Choosing a new password

- The emailed link opens `/reset-password` with a one-time token.
- The page accepts a new password and confirmation, applies the existing minimum password length, and submits the token.
- On success, clear the token from the visible URL, show a success message, and link to Sign in.
- Invalid, expired, or already-used links show an explicit error and a way to request a new link.

## Security and data flow

- Generate reset tokens using a cryptographically secure random source; send the raw token only in the email.
- Store only a SHA-256 hash of each token in a dedicated `PasswordResetToken` table with user relation, creation time, expiry, and used state.
- Expire tokens after one hour. A new request invalidates earlier unused tokens for the same account. Consume a token and update the password atomically so it cannot be reused.
- Hash new passwords with the existing bcrypt implementation and work factor.
- Increment a user token version on successful reset; include it in newly issued JWTs and reject tokens with an older version.
- Use a reset-specific rate limit. Never log or return raw reset tokens or passwords.
- Keep account-existence responses indistinguishable. Mail transport failures must be surfaced as a generic service error and logged without exposing the recipient or token.
- Build links from the configured frontend URL rather than request headers. Avoid external assets on the reset screen and remove the token from browser history after the page reads it.

## Backend and deployment

- Add the Prisma reset-token model and user token-version field.
- Use `RESEND_API_KEY` and `EMAIL_FROM` in the deployed backend; do not commit provider credentials.
- Validate request bodies and reset tokens at the route boundary.
- Deploy the schema through the existing `prisma db push` startup process. No Resend credentials belong in source control.

## Verification

- Backend tests: generic response for known/unknown emails, token expiry and single use, invalid token rejection, password hash update, session-version invalidation, and Resend failure/timeout behavior.
- Frontend tests: public routes, form validation, request confirmation, invalid/expired token states, success-to-login flow, and input preservation.
- Use a mocked mailer in automated tests; never send real reset emails from tests.
- Run backend and frontend builds, linters, focused tests, and an accessibility scan of both screens.

## Out of scope

- Password recovery without access to the account email.
- Displaying or recovering an existing password.
- Admin-managed password changes.
- Changing password policy beyond the existing minimum.
