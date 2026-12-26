import { expect, test, type Page } from '@playwright/test';

const group = { id: 'group-1', name: 'Flatmates', description: 'Shared household' };

function makeMember(id: string, userId: string, name: string, email: string, role: 'ADMIN' | 'MEMBER') {
  return {
    id,
    groupId: group.id,
    userId,
    name,
    email,
    role,
    status: 'ACTIVE',
    joinedAt: '2025-01-01T00:00:00.000Z',
  };
}

async function setupGroupAdmin(page: Page) {
  const members = [makeMember('membership-admin', 'group-admin', 'Group Admin', 'admin@example.com', 'ADMIN')];
  const submittedEmails: string[] = [];
  let postStatus = 201;

  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { detail: 'No active session' } })
  );
  await page.route('**/auth/login', (route) =>
    route.fulfill({
      status: 200,
      json: {
        user: {
          id: 'group-admin',
          email: 'admin@example.com',
          name: 'Group Admin',
          role: 'MEMBER',
          themePreference: 'LIGHT',
          createdAt: '2025-01-01T00:00:00.000Z',
        },
        groups: [group],
      },
    })
  );
  await page.route('**/groups', (route) => route.fulfill({ status: 200, json: { groups: [group] } }));
  await page.route('**/groups/group-1', (route) =>
    route.fulfill({
      status: 200,
      json: {
        group,
        members,
        balances: [{ memberId: 'membership-admin', netBalance: 0 }],
        currentMember: { id: 'membership-admin' },
        recentExpenses: [],
      },
    })
  );
  await page.route('**/groups/group-1/members', async (route) => {
    if (route.request().method() === 'POST') {
      const { email } = route.request().postDataJSON() as { email: string };
      submittedEmails.push(email);
      if (postStatus !== 201) {
        await route.fulfill({ status: postStatus, json: { message: 'Request could not be completed' } });
        return;
      }

      const member = makeMember('membership-new', 'new-user', 'New Member', email, 'MEMBER');
      members.push(member);
      await route.fulfill({ status: 201, json: { member } });
      return;
    }

    await route.fulfill({ status: 200, json: { members } });
  });
  await page.route('**/expenses?groupId=group-1', (route) =>
    route.fulfill({ status: 200, json: { expenses: [] } })
  );
  await page.route('**/settlements?groupId=group-1', (route) =>
    route.fulfill({ status: 200, json: { settlements: [] } })
  );
  await page.route('**/notifications*', (route) =>
    route.fulfill({ status: 200, json: { notifications: [], unread_count: 0 } })
  );

  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@example.com');
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/member\/home$/);

  return {
    submittedEmails,
    setPostStatus(status: number) {
      postStatus = status;
    },
  };
}

async function openAddMemberForm(page: Page) {
  await page.getByRole('link', { name: /Flatmates/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Flatmates' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Group tabs' }).getByRole('link', { name: 'Members' }).click();
  await page.getByRole('link', { name: 'Add member' }).click();
  await expect(page.getByRole('heading', { name: 'Good groups start with the right people.' })).toBeVisible();
}

test('group admin adds an existing account by email and returns to the members tab', async ({ page }) => {
  const { submittedEmails } = await setupGroupAdmin(page);
  await openAddMemberForm(page);
  await page.getByLabel('SubTrack account email').fill('new@example.com');
  await page.getByRole('button', { name: 'Add member to group' }).click();

  await expect(page.getByText('Member added', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/member\/groups\/group-1\?tab=members$/);
  await expect(page.getByText('New Member', { exact: true })).toBeVisible();
  expect(submittedEmails).toEqual(['new@example.com']);
});

test('unknown and duplicate accounts keep the email and show field-specific errors', async ({ page }) => {
  const { submittedEmails, setPostStatus } = await setupGroupAdmin(page);
  await openAddMemberForm(page);

  for (const [status, message] of [
    [404, 'No SubTrack account uses this email. Check it and try again.'],
    [409, 'This account is already a member of the group.'],
  ] as const) {
    setPostStatus(status);
    const email = status === 404 ? 'missing@example.com' : 'already-added@example.com';
    const input = page.getByLabel('SubTrack account email');
    await input.fill(email);
    await page.getByRole('button', { name: 'Add member to group' }).click();
    await expect(input).toHaveValue(email);
    await expect(page.getByText(message)).toBeVisible();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
  }

  expect(submittedEmails).toEqual(['missing@example.com', 'already-added@example.com']);
});
