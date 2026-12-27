import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

const errors = [];
page.on('console', msg => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', err => errors.push(err.message));

try {
  console.log('=== Test: Super Admin Login ===');
  console.log('Navigating to http://localhost:5173/login...');
  await page.goto('http://localhost:5173/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
  
  await page.waitForTimeout(3000);
  
  console.log('Filling in super admin credentials...');
  await page.fill('input[type="email"]', 'admin@subtrack.dev');
  await page.fill('input[type="password"]', 'Admin123!');
  
  console.log('Clicking login...');
  await page.click('button[type="submit"]');
  
  await page.waitForTimeout(5000);
  
  const url = page.url();
  console.log('Final URL:', url);
  
  if (url.includes('/admin/dashboard')) {
    console.log('SUCCESS: Redirected to /admin/dashboard');
  } else if (url.includes('/member/home')) {
    console.log('Redirected to /member/home (not super admin)');
  } else {
    console.log('Unexpected URL:', url);
  }
  
  console.log('\nJS ERRORS:', errors.length > 0 ? errors.slice(0, 5) : 'None');
  
  const bodyText = await page.locator('body').textContent().catch(() => 'N/A');
  console.log('\nBody preview:', bodyText?.slice(0, 300));
  
} catch (err) {
  console.log('Test failed:', err.message);
} finally {
  await browser.close();
}
