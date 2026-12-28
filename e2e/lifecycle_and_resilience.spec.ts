import { test, expect, type Page } from '@playwright/test';

async function signInAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('sacha@subtrack.dev');
  await page.getByLabel('Password').fill('ChangeMe123!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/overview$/);
}

test.describe('Phase 9 Lifecycle, Group Switching & Resilience', () => {
  test('Group switching, three consecutive billing cycles, and offline/retry recovery', async ({
    page,
  }) => {
    test.setTimeout(90000);
    await signInAsAdmin(page);

    // 1. Offline / API error recovery on Admin Overview
    let failOverview = true;
    await page.route('**/groups/*/overview', async (route) => {
      if (failOverview) {
        await route.abort('failed');
      } else {
        await route.continue();
      }
    });

    await page.goto('/admin/dashboard');
    await expect(page.getByText('Could not load overview')).toBeVisible();
    failOverview = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByText('Collection progress')).toBeVisible();

    // 2. Create a second group via API and switch between groups on Overview
    const loginRes = await page.request.post('http://127.0.0.1:8000/auth/login', {
      data: { email: 'sacha@subtrack.dev', password: 'ChangeMe123!' },
    });
    const { access_token } = await loginRes.json();
    await page.request.post('http://127.0.0.1:8000/groups', {
      headers: { Authorization: `Bearer ${access_token}` },
      data: { name: 'Gym Buddies' },
    });

    await page.goto('/admin/dashboard');
    const groupSelect = page.getByLabel('Active group');
    await expect(groupSelect).toBeVisible();

    const gymOption = await groupSelect
      .locator('option', { hasText: 'Gym Buddies' })
      .first()
      .getAttribute('value');
    if (gymOption) {
      await groupSelect.selectOption(gymOption);
      await expect(groupSelect).toHaveValue(gymOption);
    }
    await expect(page.getByText(/across Gym Buddies/)).toBeVisible();

    // Switch back to Weekend Crew
    const weekendOption = await groupSelect
      .locator('option', { hasText: 'Weekend Crew' })
      .first()
      .getAttribute('value');
    if (weekendOption) {
      await groupSelect.selectOption(weekendOption);
      await expect(groupSelect).toHaveValue(weekendOption);
    }
    await expect(page.getByText(/across Weekend Crew/)).toBeVisible();

    // Switch back to Gym Buddies so 3-cycle test stays isolated from Weekend Crew / Neha
    if (gymOption) {
      await groupSelect.selectOption(gymOption);
      await expect(groupSelect).toHaveValue(gymOption);
    }
    await expect(page.getByText(/across Gym Buddies/)).toBeVisible();

    // 3. Three consecutive billing cycles on a new subscription in Gym Buddies
    const subName = `Cycle3 Test ${Date.now()}`;
    await page.goto('/admin/subscriptions');
    await page.getByRole('button', { name: 'Create subscription' }).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Subscription name').fill(subName);
    await dlg.getByLabel('Provider').fill('TestProvider');
    await dlg.getByLabel('Price amount').fill('300');
    await dlg.getByLabel('Next renewal date').fill('2026-10-05');
    await dlg.getByLabel('Contribution for Sacha').fill('150');
    await dlg.getByRole('button', { name: 'Create subscription' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText(subName).first()).toBeVisible();

    // Generate Cycle 1 (2026-10-05)
    await page.goto('/admin/billing');
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    const genDlg = page.getByRole('dialog');
    await genDlg.getByLabel('Active subscription').selectOption({ label: `${subName} (₹300)` });
    await genDlg.getByRole('button', { name: 'Generate cycle' }).click();
    await expect(genDlg).toBeHidden();

    // Advance renewal date to 2026-11-05 and generate Cycle 2
    await page.goto('/admin/subscriptions');
    const subCard = page.locator('section', { hasText: subName });
    await subCard.getByRole('button', { name: 'Edit' }).first().click();
    const editDlg = page.getByRole('dialog');
    await editDlg.getByLabel('Next renewal date').fill('2026-11-05');
    await editDlg.getByRole('button', { name: 'Save changes' }).click();
    await expect(editDlg).toBeHidden();

    await page.goto('/admin/billing');
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    await page.getByRole('dialog').getByLabel('Active subscription').selectOption({ label: `${subName} (₹300)` });
    await page.getByRole('dialog').getByRole('button', { name: 'Generate cycle' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Advance renewal date to 2026-12-05 and generate Cycle 3
    await page.goto('/admin/subscriptions');
    await subCard.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByRole('dialog').getByLabel('Next renewal date').fill('2026-12-05');
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    await page.goto('/admin/billing');
    await page.getByRole('button', { name: 'Generate billing cycle' }).first().click();
    await page.getByRole('dialog').getByLabel('Active subscription').selectOption({ label: `${subName} (₹300)` });
    await page.getByRole('dialog').getByRole('button', { name: 'Generate cycle' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Verify obligations from all 3 consecutive cycles exist in the ledger
    await expect(page.getByText(subName).nth(2)).toBeVisible();

    // Clean up Cycle3 Test obligations so subsequent specs see a clean member balance
    const groupsRes = await page.request.get('http://127.0.0.1:8000/groups', {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    const groupsList = (await groupsRes.json()) as Array<{ id: string; name: string }>;
    const wc = groupsList.find((g) => g.name === 'Weekend Crew');
    if (wc) {
      const obsRes = await page.request.get(
        `http://127.0.0.1:8000/groups/${wc.id}/billing-obligations`,
        { headers: { Authorization: `Bearer ${access_token}` } }
      );
      const obsList = (await obsRes.json()) as Array<{
        id: string;
        subscription_name_snapshot: string;
        status: string;
      }>;
      for (const ob of obsList) {
        if (ob.subscription_name_snapshot === subName && ob.status !== 'cancelled') {
          await page.request.post(
            `http://127.0.0.1:8000/groups/${wc.id}/billing-obligations/${ob.id}/cancel`,
            {
              headers: { Authorization: `Bearer ${access_token}` },
              data: { reason: 'E2E cleanup' },
            }
          );
        }
      }
    }
  });
});
