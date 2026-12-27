const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:5173';
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function takeScreenshot(page, name, options = {}) {
  await page.waitForTimeout(1000);
  const filename = `${name}.png`;
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage: true,
    ...options
  });
  console.log(`Saved: ${filename}`);
}

async function safeClick(page, selector, options = {}) {
  try {
    await page.waitForSelector(selector, { timeout: 5000, state: 'visible' });
    await page.click(selector, options);
    return true;
  } catch (e) {
    console.log(`  Click failed on ${selector}: ${e.message}`);
    return false;
  }
}

async function safeFill(page, selector, value, options = {}) {
  try {
    await page.waitForSelector(selector, { timeout: 5000, state: 'visible' });
    await page.fill(selector, value, options);
    return true;
  } catch (e) {
    console.log(`  Fill failed on ${selector}: ${e.message}`);
    return false;
  }
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 }
  });
  const page = await context.newPage();

  console.log('Taking screenshots of SubTrack application...');

  const screenshots = [
    { name: '01-login-page', url: BASE_URL + '/login' },
    { name: '02-register-page', url: BASE_URL + '/register' },
  ];

  for (const shot of screenshots) {
    try {
      await page.goto(shot.url, { waitUntil: 'networkidle', timeout: 30000 });
      await takeScreenshot(page, shot.name);
    } catch (e) {
      console.log(`Failed ${shot.name}: ${e.message}`);
    }
  }

  // 3. Register form filled
  try {
    await page.goto(BASE_URL + '/register', { waitUntil: 'networkidle', timeout: 30000 });
    await safeFill(page, 'input[type="email"]', 'test@example.com');
    await safeFill(page, 'input[type="password"]', 'password123');
    await safeFill(page, 'input[type="text"]', 'Test User');
    await takeScreenshot(page, '03-register-form-filled');
  } catch (e) {
    console.log(`Register form failed: ${e.message}`);
  }

  // 4. Login form filled
  try {
    await page.goto(BASE_URL + '/login', { waitUntil: 'networkidle', timeout: 30000 });
    await safeFill(page, 'input[type="email"]', 'test@example.com');
    await safeFill(page, 'input[type="password"]', 'password123');
    await takeScreenshot(page, '04-login-form-filled');
  } catch (e) {
    console.log(`Login form failed: ${e.message}`);
  }

  // Protected routes (will redirect to login)
  const protectedRoutes = [
    { name: '05-root-redirect', url: BASE_URL },
    { name: '06-member-dashboard', url: BASE_URL + '/member/home' },
    { name: '07-groups-page', url: BASE_URL + '/member/groups' },
    { name: '08-activity-page', url: BASE_URL + '/member/activity' },
    { name: '09-profile-page', url: BASE_URL + '/member/profile' },
    { name: '10-settlements-page', url: BASE_URL + '/member/settlements' },
    { name: '11-admin-dashboard', url: BASE_URL + '/admin/dashboard' },
    { name: '12-admin-users', url: BASE_URL + '/admin/users' },
    { name: '13-admin-groups', url: BASE_URL + '/admin/groups' },
    { name: '14-admin-expenses', url: BASE_URL + '/admin/expenses' },
    { name: '15-admin-settings', url: BASE_URL + '/admin/settings' },
  ];

  for (const shot of protectedRoutes) {
    try {
      await page.goto(shot.url, { waitUntil: 'networkidle', timeout: 30000 });
      await takeScreenshot(page, shot.name);
    } catch (e) {
      console.log(`Failed ${shot.name}: ${e.message}`);
    }
  }

  // Mobile viewport screenshots
  await page.setViewportSize({ width: 375, height: 667 });
  
  const mobileRoutes = [
    { name: '16-mobile-login', url: BASE_URL + '/login' },
    { name: '17-mobile-register', url: BASE_URL + '/register' },
    { name: '18-mobile-home', url: BASE_URL },
    { name: '19-mobile-dashboard', url: BASE_URL + '/member/home' },
  ];

  for (const shot of mobileRoutes) {
    try {
      await page.goto(shot.url, { waitUntil: 'networkidle', timeout: 30000 });
      await takeScreenshot(page, shot.name);
    } catch (e) {
      console.log(`Failed ${shot.name}: ${e.message}`);
    }
  }

  await browser.close();
  console.log('All screenshots saved to:', SCREENSHOT_DIR);
}

run().catch(console.error);