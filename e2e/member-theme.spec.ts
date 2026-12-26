import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('member routes use the dark theme and disable entrance motion for reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { detail: 'No active session' } })
  );
  await page.route('**/auth/login', (route) =>
    route.fulfill({
      status: 200,
      json: {
        user: {
          id: 'member-user',
          email: 'member@example.com',
          name: 'Test Member',
          role: 'member',
        },
        groups: [{ id: 'group-1', name: 'Flatmates', description: 'Shared household' }],
      },
    })
  );
  await page.route('**/groups*', (route) =>
    route.fulfill({
      status: 200,
      json: { groups: [{ id: 'group-1', name: 'Flatmates', description: 'Shared household' }] },
    })
  );

  await page.goto('/login');
  await page.getByLabel('Email').fill('member@example.com');
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/member\/home$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'member-dark');
  await expect(page.locator('html')).toHaveCSS('--color-surface', '#171923');
  await expect(page.locator('main > div.min-w-0')).toHaveCSS('transform', 'none');
  await expect(page.locator('main .block.group').first()).toHaveCSS('transform', 'none');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Member mobile navigation' })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  ).toBe(true);
  await page.keyboard.press('Tab');
  const focusOutline = await page.evaluate(() => {
    const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
    return { outlineStyle, outlineWidth: Number.parseFloat(outlineWidth) };
  });
  expect(focusOutline.outlineStyle).not.toBe('none');
  expect(focusOutline.outlineWidth).toBeGreaterThanOrEqual(2);
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(accessibility.violations.map(({ id }) => id)).toEqual([]);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();

  await page.route('**/auth/logout', (route) =>
    route.fulfill({ status: 200, json: { success: true } })
  );
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'member-dark');
});

test('admin routes do not inherit the member theme', async ({ page }) => {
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
          name: 'Test Admin',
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
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'member-dark');
});
