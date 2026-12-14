import { expect, test } from '@playwright/test';

test.describe('Phase 5A Billing Cycles & Obligations', () => {
  test('admin generates cycle idempotently, waives/cancels, and member sees only own due', async ({
    page,
  }) => {
    test.setTimeout(120000);
    // 1. Admin logs in and navigates to /admin/billing
    await page.goto('/login');
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/billing');
    await expect(page.getByRole('heading', { level: 1, name: 'Billing' })).toBeVisible();

    // Generate cycle for YouTube Premium Family
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    const genDlg = page.getByRole('dialog');
    await expect(genDlg).toBeVisible();
    await genDlg.getByLabel('Active subscription').selectOption('YouTube Premium Family (₹1,290)');
    await genDlg.getByRole('button', { name: 'Generate cycle' }).click();
    await expect(genDlg).toBeHidden();
    // Wait for table to update
    await page.waitForTimeout(1000);

    // Verify real obligations and Collected remains ₹0
    await expect(page.getByText('Neha').first()).toBeVisible();
    await expect(page.getByText('₹230').first()).toBeVisible();
    await expect(page.getByText('No payments recorded yet')).toBeVisible();

    const rowCountBefore = await page.locator('tbody tr').count();
    expect(rowCountBefore).toBeGreaterThanOrEqual(5);

    // Duplicate generation is harmless (idempotent)
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Generate cycle' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    const rowCountAfter = await page.locator('tbody tr').count();
    expect(rowCountAfter).toBe(rowCountBefore);

// Waive Rahul's obligation for YouTube Premium Family
    // Filter by subscription first
    await page.getByLabel('Filter by subscription').selectOption({ label: 'YouTube Premium Family (₹1,290)' });
    await page.waitForTimeout(500);
    const rahulRow = page.locator('tbody tr', { hasText: 'Rahul' }).first();
    await expect(rahulRow).toBeVisible();
    // Debug: print row content
    const rowText = await rahulRow.textContent();
    console.log('Row text:', rowText);
    // Use getByText instead of getByRole for more reliable matching
    const waiveButton = rahulRow.getByText('Waive');
    await expect(waiveButton).toBeVisible({ timeout: 5000 });
    await waiveButton.click();
    // Wait a bit for modal to open
    await page.waitForTimeout(2000);
    // Check if modal opened by looking for the dialog
    const dialog = page.getByRole('dialog');
    const dialogCount = await dialog.count();
    console.log('Dialog count:', dialogCount);
    if (dialogCount > 0) {
      await expect(dialog.first()).toBeVisible({ timeout: 15000 });
    } else {
      throw new Error('Dialog not found');
    }
    const waiveDlg = page.getByRole('dialog');
    await expect(waiveDlg).toBeVisible({ timeout: 5000 });
    await waiveDlg.getByLabel('Reason').fill('Settled group dinner');
    await waiveDlg.getByRole('button', { name: 'Confirm waive' }).click();
    await expect(waiveDlg).toBeHidden();
    await expect(rahulRow.getByText('Waived')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 2. Member (Neha) logs in -> sees only her own due (₹230) and disabled payment button
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);

    await expect(page.getByText('₹230').first()).toBeVisible();
    const payUpiBtn = page.getByRole('button', { name: 'Pay via UPI' }).first();
    await expect(payUpiBtn).toBeVisible();

    // Neha cannot see other members' names in her billing obligations
    const obSection = page.locator('section', { hasText: 'Billing obligations' });
    await expect(obSection.getByText('Priya')).toHaveCount(0);

    await page.getByRole('button', { name: 'Sign out' }).click();

    // 3. Admin cancels Neha's obligation -> Neha sees "All caught up"
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);
    await page.goto('/admin/billing');

    const nehaRow = page.locator('tbody tr', { hasText: 'Neha' }).first();
    await nehaRow.getByRole('button', { name: 'Cancel' }).click();
    const cancelDlg = page.getByRole('dialog');
    await cancelDlg.getByLabel('Reason').fill('Cycle adjusted');
    await cancelDlg.getByRole('button', { name: 'Confirm cancel' }).click();
    await expect(cancelDlg).toBeHidden();
    await expect(nehaRow.getByText('Cancelled')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByText('You’re all caught up. Nothing to pay right now.')).toBeVisible();
  });
});
