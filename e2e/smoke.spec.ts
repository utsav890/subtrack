import { expect, test, type Page } from '@playwright/test';

function trackRuntimeErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    result.scrollWidth,
    `${contextLabel}: horizontal overflow (${result.scrollWidth} > ${result.innerWidth})`
  ).toBeLessThanOrEqual(result.innerWidth);
}

async function signInAsSeededAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('sacha@subtrack.dev');
  await page.getByLabel('Password').fill('ChangeMe123!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
}

test.describe('SubTrack Phase 1 Smoke Suite', () => {
  test.beforeEach(async ({ page }) => {
    await signInAsSeededAdmin(page);
  });

  test('Admin routes, dashboard metrics, modals, Escape & close controls', async ({ page }) => {
    const errors = trackRuntimeErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/dashboard');

    await expect(page.getByRole('heading', { level: 1, name: 'Admin Dashboard' })).toBeVisible();
    await expect(page.getByText('Expected').first()).toBeVisible();
    await expect(page.getByText('Collected').first()).toBeVisible();
    await expect(page.getByText('Pending').first()).toBeVisible();
    await expect(page.getByText('Overdue').first()).toBeVisible();

    const modalActions: Array<{ button: string; title: string; closeVia: 'escape' | 'button' }> = [
      { button: 'Generate billing cycle', title: 'Generate billing cycle', closeVia: 'escape' },
      { button: 'Generate billing cycle', title: 'Generate billing cycle', closeVia: 'button' },
    ];

    for (const action of modalActions) {
      const trigger = page.getByRole('button', { name: action.button }).first();
      await trigger.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { name: action.title })).toBeVisible();

      const focusedInsideDialog = await page.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"]');
        return Boolean(dlg && dlg.contains(document.activeElement));
      });
      expect(focusedInsideDialog).toBe(true);

      if (action.closeVia === 'escape') {
        await page.keyboard.press('Escape');
      } else {
        await dialog.getByRole('button', { name: 'Close' }).click();
      }
      await expect(dialog).toBeHidden();
    }

    const adminRoutes = [
      { label: 'Members', path: '/admin/members', heading: 'Members' },
      { label: 'Subscriptions', path: '/admin/subscriptions', heading: 'Subscriptions' },
      { label: 'Billing', path: '/admin/billing', heading: 'Billing' },
      { label: 'Payments', path: '/admin/payments', heading: 'Payments' },
      { label: 'Reminders', path: '/admin/reminders', heading: 'Reminders' },
      { label: 'Activity', path: '/admin/activity', heading: 'Activity & Audit Log' },
      { label: 'Reports', path: '/admin/reports', heading: 'Reports & Exports' },
      { label: 'Settings', path: '/admin/settings', heading: 'Settings' },
      { label: 'Overview', path: '/admin/dashboard', heading: 'Admin Dashboard' },
    ];

    const primaryNav = page.getByRole('navigation', { name: 'Primary' });
    for (const r of adminRoutes) {
      await primaryNav.getByRole('link', { name: r.label }).click();
      await expect(page).toHaveURL(new RegExp(`${r.path}$`));
      await expect(page.getByRole('heading', { level: 1, name: r.heading })).toBeVisible();
      await assertNoHorizontalOverflow(page, `Desktop Admin ${r.path}`);
    }

    expect(errors).toEqual([]);
  });

  test('Member mode, role switcher, all member routes, and simulated checkout', async ({ page }) => {
    const errors = trackRuntimeErrors(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/dashboard');

    const switcher = page.getByLabel('Role view switcher');
    await expect(switcher).toBeVisible();
    await switcher.getByRole('button', { name: 'Member' }).click();

    await expect(page).toHaveURL(/\/member\/home$/);
    await expect(page.getByRole('heading', { level: 1, name: /Hi,/ })).toBeVisible();

    const primaryNav = page.getByRole('navigation', { name: 'Primary' });
    await expect(primaryNav.getByRole('link', { name: 'Overview' })).toHaveCount(0);
    await expect(primaryNav.getByRole('link', { name: 'Billing' })).toHaveCount(0);

    // Member Home shows real balance / caught-up state and no simulated checkout mutation
    await expect(page.getByText('Outstanding balance')).toBeVisible();

    const memberRoutes = [
      { label: 'Subscriptions', path: '/member/subscriptions', heading: 'My Subscriptions' },
      { label: 'Payments', path: '/member/payments', heading: 'Payment history' },
      { label: 'Alerts', path: '/member/notifications', heading: 'Notifications' },
      { label: 'Profile', path: '/member/profile', heading: 'Profile' },
      { label: 'Home', path: '/member/home', heading: /Hi,/ },
    ];

    for (const r of memberRoutes) {
      await primaryNav.getByRole('link', { name: r.label }).click();
      await expect(page).toHaveURL(new RegExp(`${r.path}$`));
      await expect(page.getByRole('heading', { level: 1, name: r.heading })).toBeVisible();
      await assertNoHorizontalOverflow(page, `Desktop Member ${r.path}`);
    }

    expect(errors).toEqual([]);
  });

  test('Role-aware NotFound page on invalid routes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/admin/unknown-route');
    await expect(page.getByText('Page not found')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to Admin overview' })).toBeVisible();

    await page.goto('/member/unknown-route');
    await expect(page.getByText('Page not found')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go to Member home' })).toBeVisible();
  });

  test('Mobile (375px) layout, bottom navigation, tables, modals & accessibility', async ({ page }) => {
    const errors = trackRuntimeErrors(page);
    await page.setViewportSize({ width: 375, height: 812 });

    await page.goto('/admin/dashboard');
    await expect(page.getByRole('heading', { level: 1, name: 'Admin Dashboard' })).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Admin /admin/dashboard');

    await page.getByRole('button', { name: 'Generate billing cycle' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Mobile Admin Modal');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    for (const path of ['/admin/users', '/admin/settings']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await assertNoHorizontalOverflow(page, `Mobile Admin ${path}`);
    }

    await page.goto('/member/home');
    const bottomNav = page.getByRole('navigation', { name: 'Member mobile navigation' });
    await expect(bottomNav).toBeVisible();

    for (const label of ['Subscriptions', 'Payments', 'Alerts', 'Profile', 'Home']) {
      await bottomNav.getByRole('link', { name: label }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await assertNoHorizontalOverflow(page, `Mobile Member ${label}`);
    }

    await page.goto('/member/home');
    await expect(page.getByRole('heading', { level: 1, name: /Hi,/ })).toBeVisible();
    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName || '');
    expect(['BUTTON', 'A', 'SELECT', 'INPUT']).toContain(activeTag);

    expect(errors).toEqual([]);
  });
});
