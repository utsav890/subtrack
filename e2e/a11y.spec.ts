import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function expectNoA11yViolations(page: import('@playwright/test').Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const summary = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    description: v.description,
    nodes: v.nodes.slice(0, 3).map((n) => n.html),
  }));
  expect(summary, `Accessibility violations on ${label}`).toEqual([]);
}

test.describe('Phase 9 Accessibility Audit (axe-core WCAG 2.1 A/AA)', () => {
  test('Public login page and Admin routes pass axe-core checks', async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoA11yViolations(page, '/login');

    await page.getByLabel('Email').fill('sacha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/overview$/);

    const adminRoutes = [
      '/admin/overview',
      '/admin/members',
      '/admin/subscriptions',
      '/admin/billing',
      '/admin/payments',
      '/admin/reminders',
      '/admin/activity',
      '/admin/reports',
      '/admin/settings',
    ];

    for (const route of adminRoutes) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
      await expectNoA11yViolations(page, `Desktop ${route}`);
    }
  });

  test('Mobile Member routes (375px) pass axe-core checks', async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 375, height: 812 });

    await page.goto('/login');
    await page.getByLabel('Email').fill('neha@subtrack.dev');
    await page.getByLabel('Password').fill('ChangeMe123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/member\/home$/);

    const memberRoutes = [
      '/member/home',
      '/member/subscriptions',
      '/member/payments',
      '/member/notifications',
      '/member/profile',
    ];

    for (const route of memberRoutes) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoA11yViolations(page, `Mobile ${route}`);
    }
  });
});
