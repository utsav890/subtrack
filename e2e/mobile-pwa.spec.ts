import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function signInAsMember(page: Page) {
  const user = {
    id: 'member-user',
    email: 'member@example.com',
    name: 'Test Member',
    role: 'MEMBER',
    themePreference: 'LIGHT',
    createdAt: '2025-01-01T00:00:00.000Z',
  };
  const group = { id: 'group-1', name: 'Flatmates', description: 'Shared household' };
  const members = [{
    id: 'membership-1',
    groupId: group.id,
    userId: user.id,
    name: user.name,
    email: user.email,
    role: 'ADMIN',
    status: 'ACTIVE',
    joinedAt: user.createdAt,
  }];
  const expense = {
    id: 'expense-1',
    groupId: group.id,
    title: 'Groceries',
    amount: 1200,
    category: 'food',
    date: '2025-01-02T00:00:00.000Z',
    paidBy: members[0].id,
    participants: [members[0].id],
    splitMethod: 'equal',
    shares: [{ memberId: members[0].id, amount: 1200, paid: true }],
    createdBy: user.id,
    createdAt: user.createdAt,
    updatedAt: user.createdAt,
    paidByName: user.name,
    groupName: group.name,
  };
  let signedIn = false;
  const fulfillApi = async (route: import('@playwright/test').Route, json: unknown) => {
    if (route.request().isNavigationRequest()) {
      await route.continue();
      return;
    }
    await route.fulfill({ status: 200, json });
  };

  await page.route('**/auth/refresh', (route) =>
    signedIn
      ? route.fulfill({ status: 200, json: { user, groups: [group] } })
      : route.fulfill({ status: 401, json: { detail: 'No active session' } })
  );
  await page.route('**/auth/login', async (route) => {
    signedIn = true;
    await route.fulfill({
      status: 200,
      json: { user, groups: [group] },
    });
  });
  await page.route('**/groups', (route) => fulfillApi(route, { groups: [group] }));
  await page.route('**/groups/group-1', (route) =>
    fulfillApi(route, {
        group,
        balances: [{ memberId: members[0].id, netBalance: 0 }],
        recentExpenses: [expense],
      })
  );
  await page.route('**/groups/group-1/members', (route) =>
    fulfillApi(route, { members })
  );
  await page.route('**/expenses?groupId=group-1', (route) =>
    fulfillApi(route, { expenses: [expense] })
  );
  await page.route('**/expenses/expense-1', (route) =>
    fulfillApi(route, expense)
  );
  await page.route('**/settlements?groupId=group-1', (route) =>
    fulfillApi(route, { settlements: [] })
  );
  await page.route('**/notifications*', (route) =>
    route.fulfill({ status: 200, json: { notifications: [], unread_count: 0 } })
  );

  await page.goto('/login');
  await page.getByLabel('Email').fill('member@example.com');
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/member\/home$/);
}

async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test('member navigation, profile install entry, and PWA assets fit mobile viewports', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsMember(page);
  await page.getByRole('link', { name: 'Profile', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await expect(page.getByText('Install is not available in this browser.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Install SubTrack' })).toHaveCount(0);
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(accessibility.violations.map(({ id, nodes }) => ({
    id,
    html: nodes.map(({ html }) => html),
  }))).toEqual([]);

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
    if (width < 1024) {
      await expect(page.getByRole('navigation', { name: 'Member mobile navigation' })).toBeVisible();
    } else {
      await expect(page.getByRole('navigation', { name: 'Member mobile navigation' })).toBeHidden();
    }
  }

  for (const iconPath of ['/pwa-192.png', '/pwa-512.png', '/apple-touch-icon.png']) {
    const iconResponse = await page.request.get(`http://localhost:5173${iconPath}`);
    expect(iconResponse.ok()).toBe(true);
  }
});

test('offers the browser install prompt when installable and reflects acceptance', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('load', () => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      Object.defineProperties(event, {
        prompt: {
          value: async () => {
            Reflect.set(window, 'installPromptCalls', Number(Reflect.get(window, 'installPromptCalls') || 0) + 1);
          },
        },
        userChoice: {
          value: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
        },
      });
      window.dispatchEvent(event);
    }, { once: true });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsMember(page);
  await page.getByRole('link', { name: 'Profile', exact: true }).click();

  await page.getByRole('button', { name: 'Install SubTrack' }).click();
  await expect(page.getByText('SubTrack is installed on this device.')).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, 'installPromptCalls'))).toBe(1);
});

test('shows Add to Home Screen guidance on iOS without an install button', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAsMember(page);
  await page.getByRole('link', { name: 'Profile', exact: true }).click();

  await expect(page.getByText('In Safari, tap Share, then choose Add to Home Screen.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Install SubTrack' })).toHaveCount(0);
});

test('replaces member account content with a connection-required state when offline', async ({ page }) => {
  await signInAsMember(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

  await page.context().setOffline(true);

  await expect(page.getByRole('heading', { level: 1, name: 'Connection required' })).toBeVisible();
  await expect(page.getByText('Outstanding balance')).toHaveCount(0);
  await expect(page.getByText('Test Member')).toHaveCount(0);
});

test('all member routes fit at phone, tablet, and desktop widths', async ({ page }) => {
  test.setTimeout(120_000);
  await signInAsMember(page);
  const routes = [
    '/member/home',
    '/member/groups',
    '/member/groups/group-1',
    '/member/groups/group-1/members/add',
    '/member/groups/group-1/add-expense',
    '/member/expenses/expense-1',
    '/member/settlements',
    '/member/activity',
    '/member/profile',
  ];

  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(route);
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
        `Expected a page heading at ${width}px on ${route}`
      ).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  }
});
