import { expect, test } from '@playwright/test';

test.describe('Phase 3A Authentication, Route Protection & Invitations', () => {
  test('normalizes production uppercase admin roles before routing', async ({ page }) => {
    await page.route('**/auth/refresh', (route) =>
      route.fulfill({ status: 401, json: { detail: 'No active session' } })
    );
    await page.route('**/auth/login', (route) =>
      route.fulfill({
        status: 200,
        json: {
          user: {
            id: 'admin-user',
            email: 'admin@example.com',
            name: 'Admin User',
            role: 'SUPER_ADMIN',
          },
          groups: [],
        },
      })
    );
    await page.route('**/groups', (route) => route.fulfill({ status: 200, json: { groups: [] } }));

    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@example.com');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/admin\/dashboard$/);
  });

  test('unauthenticated users are redirected to /login from protected routes', async ({ page }) => {
    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();

    await page.goto('/member/home');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('admin and member login routes to role-appropriate home screens', async ({ page }) => {
    // Seeded member logs in -> lands on /member/home
    await page.goto('/login');
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByRole('heading', { level: 1, name: /Good morning, Neha/ })).toBeVisible();

    // Sign out returns to /login
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Seeded admin logs in -> lands on /admin/dashboard
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/admin\/overview$/);
    await expect(page.getByLabel('Active group')).toContainText('Weekend Crew');
  });

  test('admin creates invitation and new user accepts it', async ({ page }) => {
    const uniqueEmail = `invitee.${Date.now()}@example.com`;

    // 1. Admin logs in and creates an invitation on /admin/members
    await page.goto('/login');
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/members');
    await page.getByRole('button', { name: 'Invite member' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Invitee email').fill(uniqueEmail);
    await dialog.getByRole('button', { name: 'Create invitation' }).click();

    const inviteInput = dialog.locator('input[readonly]');
    await expect(inviteInput).toBeVisible();
    const inviteUrl = await inviteInput.inputValue();
    expect(inviteUrl).toContain('/invitations/accept?token=');

    await dialog.getByRole('button', { name: 'Close' }).first().click();
    await page.getByRole('button', { name: 'Sign out' }).click();

    // 2. Open invite URL while unauthenticated -> sign in / register flow -> accept
    const invitePath = new URL(inviteUrl).pathname + new URL(inviteUrl).search;
    await page.goto(invitePath);
    await expect(page.getByText('Sign in required')).toBeVisible();
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/register$/);
    await page.getByLabel('Display name').fill('Invitee Friend');
    await page.getByLabel('Email').fill(uniqueEmail);
    await page.getByLabel('Password').first().fill('StrongPass123!');
    await page.getByLabel('Confirm password').fill('StrongPass123!');
    await page.getByRole('button', { name: 'Create account' }).click();

    // Returned to invitation acceptance page
    await expect(page).toHaveURL(/\/invitations\/accept\?token=/);
    await page.getByRole('button', { name: 'Accept invitation' }).click();

    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByLabel('Active group')).toContainText('Weekend Crew');
  });
});
