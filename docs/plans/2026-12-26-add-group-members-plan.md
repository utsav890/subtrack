# Implementation Plan: Add Existing Group Members

Implement the approved design in `docs/specs/2026-12-26-add-group-members-design.md`. Scope is existing-account membership only; do not build account invitations or user search.

## 1. Secure the group-member endpoint

- Update `POST /groups/:groupId/members` to accept a validated email address only.
- Require authentication and active group membership with local `ADMIN` role before account lookup; do not rely on the client to hide the action.
- Normalize the email and find an existing account case-insensitively. Return not-found for an unknown account and conflict for an already-active member.
- Create an active membership or reactivate an inactive one. Record group activity and notify the added account; handle concurrent duplicate additions as a conflict.
- Add focused backend tests for authorization, normalization, missing/duplicate accounts, reactivation, and notification behavior.

## 2. Add the dedicated member flow

- Add the `/member/groups/:groupId/members/add` page using the approved warm-editorial direction and existing form/button primitives.
- Wire the Members-tab action to this page and show it only to the current group admin/owner.
- Submit `{ email }` through `apiClient.addGroupMember`; provide loading feedback and specific recoverable errors while preserving the email.
- On success, show a confirmation and return to the group with the Members tab selected.
- Cover unauthorized direct access with a clear message and a return link.

## 3. Keep mock and API behavior aligned

- Change the API client method from caller-supplied user ID/name/email to `{ email }`.
- Update mock mode to resolve existing accounts by email, reject unknown/active duplicates, and reactivate inactive memberships.
- Add focused browser tests for visibility, success navigation, error preservation, and retry behavior.

## 4. Validate

- Run backend unit tests, backend build, and backend lint.
- Run frontend build and the focused member-group browser tests.
- Run `git diff --check`; do not change unrelated untracked files.
