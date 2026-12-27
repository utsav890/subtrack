import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

const errors = [];
const failedRequests = [];

page.on('console', msg => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', err => errors.push(err.message));
page.on('requestfailed', req => failedRequests.push({ url: req.url(), failure: req.failure()?.errorText }));
page.on('response', res => {
  if (res.status() >= 400) {
    failedRequests.push({ url: res.url(), status: res.status() });
  }
});

try {
  console.log('Navigating to http://localhost:5173/login...');
  await page.goto('http://localhost:5173/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
  
  await page.waitForTimeout(3000);
  
  console.log('Filling in credentials...');
  await page.fill('input[type="email"]', 'sacha@subtrack.dev');
  await page.fill('input[type="password"]', 'ChangeMe123!');
  
  console.log('Clicking login...');
  await page.click('button[type="submit"]');
  
  await page.waitForTimeout(5000);
  
  const url = page.url();
  console.log('Final URL:', url);
  
  console.log('\n--- Failed requests ---');
  for (const fr of failedRequests) {
    console.log(fr.status ? `${fr.status} ${fr.url}` : `FAILED ${fr.url} - ${fr.failure}`);
  }
  
  console.log('\n--- JS errors ---');
  if (errors.length > 0) {
    console.log(errors.slice(0, 5));
  } else {
    console.log('None');
  }
  
  const bodyText = await page.locator('body').textContent().catch(() => 'N/A');
  console.log('\n--- Body preview ---');
  console.log(bodyText?.slice(0, 300));
  
} catch (err) {
  console.log('Test failed:', err.message);
} finally {
  await browser.close();
}
