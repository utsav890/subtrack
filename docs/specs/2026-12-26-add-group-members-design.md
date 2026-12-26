# Add Existing Group Members Design

## Goal

Let a signed-in group admin add an existing SubTrack account to their group without requiring a platform Super Admin.

## Decisions

- Only an active group admin/owner can add members. Group owners are represented by an `ADMIN` membership.
- Add existing accounts by email; do not create new accounts or send invitations.
- Add the matched account immediately and send an in-app notification.
- Use a dedicated add-member page with a warm editorial visual direction.
- Submit the email directly; the server resolves the account and adds it in one request.
- Show specific inline errors, preserve the entered email, and allow retry.
- Return to the group’s Members tab with a success confirmation.
- Reactivate an inactive membership when the same account is added again.

## User flow

1. A group admin opens the Members tab and selects **Add member**.
2. The dedicated page identifies the group, explains that only existing accounts can be added immediately, and accepts an email address.
3. On submission, the server resolves the account case-insensitively and adds or reactivates the membership.
4. The added account receives an in-app notification. The admin returns to the Members tab and sees a success confirmation.

## Interface and states

- Use the dedicated route `/member/groups/:groupId/members/add` and retain the standard authenticated app shell.
- The page uses a distinct warm editorial treatment—paper-like neutrals, a human headline, and the existing lime accent—without changing the global design system.
- Use a labeled `type="email"` field with email autocomplete. The helper copy states that an existing account is required and access starts immediately.
- Initial state: empty email field, clear helper copy, and an enabled submit action.
- Submitting: show progress and prevent duplicate submissions.
- Unknown account: show a clear inline message; preserve the email for correction or retry.
- Already-active member: show a specific inline error and preserve the email.
- Temporary server/network failure: show an inline retry message and preserve the email.
- Unauthorized direct access: explain that only group admins can add people and provide a return link.
- Success: show a confirmation toast and return to the Members tab with the new member visible.

## Backend and authorization

- Change `POST /groups/:groupId/members` to accept `{ email }`, not client-provided `userId`, name, or role.
- Authenticate the caller and require an active local group membership with role `ADMIN` before looking up the submitted email. The group owner is represented by that role.
- Trim and normalize the email, then perform a case-insensitive exact account lookup. Do not add a user-search or directory endpoint.
- If no account exists, return a not-found response. If the account is already active in the group, return a conflict. If an inactive membership exists, reactivate it; otherwise create an active `MEMBER` membership.
- Record the group activity and create an in-app notification for the added account. Handle uniqueness races as an already-member conflict.
- Keep authorization enforcement on the backend; hiding the action in the UI is not an authorization boundary.

## Testing

- Backend: authorization before account lookup, email normalization, unknown account, duplicate active membership, reactivation, and notification behavior.
- Frontend: admin-only entry point, page loading and submission states, preserved email on errors, and success navigation back to Members with confirmation.
- Run backend/frontend builds and focused tests. Do not send real invitations or external email in tests.

## Out of scope

- Inviting people who do not yet have a SubTrack account or adding an invitation-acceptance flow.
- Searching or listing all users.
- Changing membership removal or role-management behavior.
