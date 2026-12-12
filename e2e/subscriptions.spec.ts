import { expect, test } from '@playwright/test';

test.describe('Phase 4A Subscriptions & Assignments', () => {
  test('admin creates, edits, updates assignment, archives, and restores subscription', async ({
    page,
  }) => {
    const subName = `Spotify Family ${Date.now()}`;

    await page.goto('/login');
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/subscriptions');
    await expect(page.getByRole('heading', { level: 1, name: 'Subscriptions' })).toBeVisible();
    await expect(page.getByText('YouTube Premium Family').first()).toBeVisible();
    await expect(page.getByText('₹1,290').first()).toBeVisible();

    // Create a new subscription
    await page.getByRole('button', { name: 'Create subscription' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Subscription name').fill(subName);
    await dialog.getByLabel('Provider').fill('Spotify');
    await dialog.getByLabel('Price amount').fill('649');
    await dialog.getByLabel('Contribution for Neha').fill('199');
    await dialog.getByRole('button', { name: 'Create subscription' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText(subName).first()).toBeVisible();

    // Reload to verify DB persistence
    await page.reload();
    await expect(page.getByText(subName).first()).toBeVisible();

    // Edit subscription
    const section = page.locator('section', { hasText: subName });
    await section.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('dialog').getByLabel('Price amount').fill('699');
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(section.getByText('₹699')).toBeVisible();

    // Update assignment contribution
    await section.getByRole('button', { name: 'Assignments' }).click();
    const assignDlg = page.getByRole('dialog');
    await assignDlg.getByLabel('Contribution for Neha').fill('225');
    await assignDlg
      .getByLabel('Contribution for Neha')
      .locator('..')
      .getByRole('button', { name: 'Save' })
      .click();
    await assignDlg.getByRole('button', { name: 'Done' }).click();
    await expect(section.getByText('₹225')).toBeVisible();

    // Archive & Restore
    await section.getByRole('button', { name: 'Archive' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive subscription' }).click();
    await expect(page.getByText(subName)).toHaveCount(0);

    await page.getByLabel('Show archived subscriptions').click();
    await expect(page.getByText(subName).first()).toBeVisible();

    const archivedSection = page.locator('section', { hasText: subName });
    await archivedSection.getByRole('button', { name: 'Restore' }).click();
    await page.getByLabel('Show archived subscriptions').click();
    await expect(page.getByText(subName).first()).toBeVisible();

    // Delete unused subscription
    const restoredSection = page.locator('section', { hasText: subName });
    await restoredSection.getByRole('button', { name: `Delete ${subName}` }).click();
    const deleteDlg = page.getByRole('dialog');
    await expect(deleteDlg.getByRole('heading', { name: `Delete ${subName}?` })).toBeVisible();
    await deleteDlg.getByRole('button', { name: 'Delete subscription' }).click();
    await expect(deleteDlg).toBeHidden();
    await expect(page.getByText(subName)).toHaveCount(0);
  });

  test('member sees only assigned subscriptions and no admin mutation controls', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);

    await page.goto('/member/subscriptions');
    await expect(page.getByRole('heading', { level: 1, name: 'My Subscriptions' })).toBeVisible();
    await expect(page.getByText('YouTube Premium Family').first()).toBeVisible();
    await expect(page.getByText('₹230').first()).toBeVisible();

    // Member must not see admin mutation controls
    await expect(page.getByRole('button', { name: 'Create subscription' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Archive' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Assignments' })).toHaveCount(0);

    // If member visits /admin/subscriptions directly, AdminRoute redirects them back to /member/home
    await page.goto('/admin/subscriptions');
    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByRole('button', { name: 'Create subscription' })).toHaveCount(0);
  });
});
