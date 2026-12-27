# Password Reset Implementation Plan

## Goal

Implement a secure email-based password recovery flow using the existing SMTP configuration.

## 1. Add persistence and session revocation

- Add a `PasswordResetToken` Prisma model related to `User`, with a unique token hash, creation/expiry timestamps, and consumed state.
- Add `tokenVersion Int @default(0)` to `User`.
- Generate Prisma Client and verify the schema applies through the existing `prisma db push` deploy path.

## 2. Implement token and mail services

- Add a mailer using the existing SMTP environment variables and configured sender.
- Add focused helpers for cryptographically random token generation and SHA-256 hashing.
- Build reset links from the configured frontend URL; never log or return raw tokens.
- Ensure a new reset request invalidates earlier unused tokens for the account.
- Apply a reset-specific rate limit and surface SMTP failures as a generic service error.

## 3. Implement backend endpoints

- Validate email input for `POST /auth/forgot-password`; return an indistinguishable response for known and unknown accounts.
- Validate token and password input for `POST /auth/reset-password`.
- In a database transaction, validate and consume the unexpired token, bcrypt-hash the new password, and increment the user's token version.
- Include token version in newly issued JWTs and reject tokens issued against an older version.
- Keep error responses generic and never expose account existence, password values, or reset tokens.

## 4. Add public frontend screens

- Add typed API methods for requesting and completing a reset.
- Implement `/forgot-password` and `/reset-password` pages using the existing `AuthLayout`.
- Register both routes outside `ProtectedRoute`.
- Add validation, pending, generic confirmation, delivery failure, invalid/expired token, and success states.
- Remove the token from the visible URL after reading it and direct successful users back to Sign in.

## 5. Add focused tests

- Backend: token entropy/hash behavior, expiry, one-time consumption, old-token invalidation, password hashing, token-version revocation, generic account responses, and mail failures.
- Frontend: both public routes, form validation, submission states, expired/invalid token recovery, and success navigation.
- Mock mail delivery in automated tests; never send real email during tests.

## 6. Validate and deploy

- Run backend Prisma generation, build, and focused tests.
- Run frontend build, lint, focused Playwright tests, and an accessibility scan.
- Verify production SMTP configuration is present without displaying or committing credentials.
- Confirm production schema deployment creates the token table and user token-version field.
