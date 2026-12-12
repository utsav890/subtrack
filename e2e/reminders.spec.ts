import { expect, test } from '@playwright/test';

test.describe('Phase 7A In-App Payment Reminders & Notifications', () => {
  test('admin configures schedule, retries safely with same key, resends with new key, and member marks read', async ({
    page,
  }) => {
    const subName = `iCloud+ ${Date.now()}`;

    // 1. Admin logs in, creates subscription + billing cycle
    await page.goto('/login');
    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    await page.goto('/admin/subscriptions');
    await page.getByRole('button', { name: 'Create subscription' }).first().click();
    const subDlg = page.getByRole('dialog');
    await subDlg.getByLabel('Subscription name').fill(subName);
    await subDlg.getByLabel('Provider').fill('Apple');
    await subDlg.getByLabel('Price amount').fill('75');
    await subDlg.getByLabel('Contribution for Arjun').fill('75');
    await subDlg.getByRole('button', { name: 'Create subscription' }).click();
    await expect(subDlg).toBeHidden();

    await page.goto('/admin/billing');
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    const genDlg = page.getByRole('dialog');
    await genDlg.getByLabel('Active subscription').selectOption({ label: `${subName} (₹75)` });
    await genDlg.getByRole('button', { name: 'Generate cycle' }).click();
    await expect(genDlg).toBeHidden();

    // 2. Admin configures reminder schedule
    await page.goto('/admin/reminders');
    await expect(page.getByRole('heading', { level: 1, name: 'Reminders' })).toBeVisible();
    await expect(page.getByText('Channel: In-app notification')).toBeVisible();

    await page.getByRole('button', { name: 'Save schedule' }).click();
    await expect(page.getByText('Reminder schedule saved')).toBeVisible();

    // 3. Simulate a transient 503 failure on first /reminders/send, then retry -> must reuse same idempotency_key
    const seenKeys: string[] = [];
    let failFirst = true;
    await page.route('**/reminders/send', async (route) => {
      const body = route.request().postDataJSON() as { idempotency_key?: string };
      if (body?.idempotency_key) {
        seenKeys.push(body.idempotency_key);
      }
      if (failFirst) {
        failFirst = false;
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ detail: 'Transient gateway timeout' }),
        });
        return;
      }
      await route.continue();
    });

    const arjunRow = page
      .locator('section', { hasText: 'Eligible obligations' })
      .locator('.divide-y > div', { hasText: `Arjun · ${subName}` })
      .first();
    const sendBtn = arjunRow.getByRole('button', { name: 'Send in-app' });

    // First click fails with 503
    await sendBtn.click();
    await expect(page.getByText('Send failed — retry is safe')).toBeVisible();

    // Retry click succeeds and reuses the EXACT same idempotency_key
    await sendBtn.click();
    await expect(page.getByText('Sent 1 in-app notification')).toBeVisible();
    expect(seenKeys.length).toBe(2);
    expect(seenKeys[0]).toBe(seenKeys[1]);

    // Deliberate later resend generates a NEW idempotency_key
    await sendBtn.click();
    await expect(page.getByText('Sent 1 in-app notification').first()).toBeVisible();
    expect(seenKeys.length).toBe(3);
    expect(seenKeys[2]).not.toBe(seenKeys[1]);

    await page.unroute('**/reminders/send');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 4. Arjun logs in -> sees 2 unread notifications -> marks read -> navigates to obligation
    await page.getByLabel('Email').fill('arjun@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);

    const badge = page.getByTestId('header-unread-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText('2');

    await page.goto('/member/notifications');
    await expect(page.getByText(`Upcoming share: ${subName}`).first()).toBeVisible();
    await expect(page.getByText('In-app notification').first()).toBeVisible();

    await page.getByRole('button', { name: 'Mark all read' }).click();
    await expect(badge).toHaveCount(0);

    await page.getByRole('link', { name: 'View obligation' }).first().click();
    await expect(page).toHaveURL(/\/member\/home\?obligation=/);
  });
});
