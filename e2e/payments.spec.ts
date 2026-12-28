import { expect, test } from '@playwright/test';

test.describe('Phase 6A Manual UPI Payment & Verification', () => {
  test('member pays via UPI, admin rejects then approves, receipt & overview totals update', async ({
    page,
  }) => {
    test.setTimeout(60000);
    const subName = `Apple One ${Date.now()}`;

    // 1. Admin logs in, verifies UPI settings, creates isolated subscription & generates cycle
    await page.goto('/login');
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/settings');
    await expect(page.getByLabel('UPI ID (VPA)')).toHaveValue('sacha@okicici');

    await page.goto('/admin/subscriptions');
    await page.getByRole('button', { name: 'Create subscription' }).first().click();
    const subDlg = page.getByRole('dialog');
    await subDlg.getByLabel('Subscription name').fill(subName);
    await subDlg.getByLabel('Provider').fill('Apple');
    await subDlg.getByLabel('Price amount').fill('365');
    await subDlg.getByLabel('Contribution for Neha').fill('195');
    await subDlg.getByRole('button', { name: 'Create subscription' }).click();
    await expect(subDlg).toBeHidden();

    await page.goto('/admin/billing');
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    const genDlg = page.getByRole('dialog');
    await genDlg
      .getByLabel('Active subscription')
      .selectOption({ label: `${subName} (₹365)` });
    await genDlg.getByRole('button', { name: 'Generate cycle' }).click();
    await expect(genDlg).toBeHidden();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 2. Member (Neha) opens Pay via UPI -> sees QR, UPI ID, submits UTR
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);

    await page.getByRole('button', { name: 'Pay via UPI' }).first().click();
    const upiDlg = page.getByRole('dialog');
    await expect(upiDlg).toBeVisible();
    // UPI ID is displayed in the recipient section
    await expect(upiDlg.getByText('sacha@okicici', { exact: true })).toBeVisible();
    await expect(upiDlg.locator('img[alt*="UPI QR code"]')).toBeVisible();
    await expect(upiDlg.locator('a[href^="upi://pay?pa=sacha@okicici"]')).toBeVisible();

    await upiDlg.getByLabel('UPI Reference / UTR (optional)').fill('UTR600112233');
    await upiDlg.getByLabel('Payment note (optional)').fill('Paid via GPay');
    await upiDlg.getByRole('button', { name: 'I have paid · Submit for verification' }).click();
    await expect(upiDlg).toBeHidden();

    // Obligation remains pending verification; not marked paid
    await expect(page.getByText('Payment pending verification').first()).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();

    // 3. Admin rejects first submission with reason
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/payments');
    await expect(page.getByText('UTR600112233').first()).toBeVisible();
    await page.getByRole('button', { name: 'Reject', exact: true }).first().click();
    const rejDlg = page.getByRole('dialog');
    await rejDlg.getByLabel('Rejection reason').fill('UTR mismatch in bank statement');
    await rejDlg.getByRole('button', { name: 'Confirm reject' }).click();
    await expect(rejDlg).toBeHidden();
    await expect(page.getByText('Rejected: UTR mismatch in bank statement').first()).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();

    // 4. Neha sees rejection reason and resubmits
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByText(/UTR mismatch in bank statement/).first()).toBeVisible();

    await page.getByRole('button', { name: 'Pay via UPI' }).first().click();
    const upiDlg2 = page.getByRole('dialog');
    await upiDlg2.getByLabel('UPI Reference / UTR (optional)').fill('UTR999888777');
    await upiDlg2.getByRole('button', { name: 'I have paid · Submit for verification' }).click();
    await expect(upiDlg2).toBeHidden();
    await page.getByRole('button', { name: 'Sign out' }).click();

    // 5. Admin approves resubmission -> receipt generated, Overview Collected = ₹195
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/payments');
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
    await expect(page.getByText(/Receipt: SUB-/).first()).toBeVisible();

    await page.goto('/admin/dashboard');
    await expect(page.getByText('₹195').first()).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();

    // 6. Neha sees "You’re all caught up" & receipt on /member/payments
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByText('You’re all caught up. Nothing to pay right now.')).toBeVisible();

    await page.goto('/member/payments');
    await expect(page.getByText(/Receipt: SUB-/).first()).toBeVisible();
  });
});
