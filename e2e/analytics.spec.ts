import { test, expect, type Page } from '@playwright/test';

async function signInAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('sacha@subtrack.dev');
  await page.getByLabel('Password').fill('ChangeMe123!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/overview$/);
}

test.describe('Phase 8: Overview Analytics, Audit History, Permissions & Reports', () => {
  test('Admin overview, activity filters, settings permission matrix, and CSV report export', async ({
    page,
  }) => {
    test.setTimeout(60000);
    await signInAsAdmin(page);

    // 1. Overview real metrics and sections
    await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    await expect(page.getByText('Collection progress')).toBeVisible();
    await expect(page.getByText('Pending & overdue members')).toBeVisible();
    await expect(page.getByText('Recent approved payments')).toBeVisible();
    await expect(page.getByText('Recent group activity')).toBeVisible();

    // 2. Settings: Role & permission matrix + group members
    await page.goto('/admin/settings');
    await expect(page.getByText('Roles & permission matrix')).toBeVisible();
    await expect(page.getByText('Super Admin').first()).toBeVisible();
    await expect(page.getByText('Admin').first()).toBeVisible();
    await expect(page.getByText('Viewer').first()).toBeVisible();
    await expect(page.getByText('Group members & roles')).toBeVisible();

    // 3. Reports & CSV export
    await page.goto('/admin/reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Reports & Exports' })).toBeVisible();

    // Switch to Collection by Subscription tab (seeded YouTube Premium Family exists)
    await page.getByRole('button', { name: 'Collection by Subscription' }).click();
    await expect(page.getByText('YouTube Premium Family')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^subtrack-subscriptions-.*\.csv$/);

    // Switch to Member Balances tab
    await page.getByRole('button', { name: 'Member Balances' }).click();
    await expect(page.getByText('sacha@subtrack.dev')).toBeVisible();

    // 4. Activity & Audit Log: verify export event appears and filters work
    await page.goto('/admin/activity');
    await expect(page.getByRole('heading', { level: 1, name: 'Activity & Audit Log' })).toBeVisible();
    await page.getByLabel('Filter by category').selectOption('export');
    await expect(page.getByText('CSV report exported').first()).toBeVisible();
  });
});
