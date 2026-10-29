import puppeteer from 'puppeteer-core';
import path from 'path';

const SCREENSHOTS_DIR = 'C:\\Users\\Mahdi\\.gemini\\antigravity\\brain\\e686bcff-66db-4d4c-a677-f2ce1fb4ad47\\audit-screenshots';

async function auditLogin() {
  console.log('--- Phase 1: Authentication & Login Flow Audit ---');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const consoleLogs: string[] = [];
  page.on('console', msg => consoleLogs.push(`[${msg.type()}] ${msg.text()}`));
  page.on('pageerror', (err: any) => consoleLogs.push(`[PAGEERROR] ${err.message}`));

  console.log('Navigating to http://localhost:3000/login...');
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle2' });

  // Take screenshot of login page
  const loginScreenshot = path.join(SCREENSHOTS_DIR, '00-login-page.png');
  await page.screenshot({ path: loginScreenshot, fullPage: true });
  console.log('Saved login page screenshot:', loginScreenshot);

  // Check login form elements
  const emailInput = await page.$('#email');
  const passwordInput = await page.$('#password');
  const submitBtn = await page.$('button[type="submit"]');

  console.log('Email input exists:', !!emailInput);
  console.log('Password input exists:', !!passwordInput);
  console.log('Submit button exists:', !!submitBtn);

  // Enter credentials
  console.log('Entering Super Admin credentials...');
  await page.type('#email', 'hasanms179@gmail.com');
  await page.type('#password', 'MahdiTanha20002009');

  // Screenshot with credentials filled
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '00-login-filled.png') });

  // Submit form
  console.log('Clicking Submit button...');
  await submitBtn?.click();

  // Wait for navigation or toast
  await new Promise(r => setTimeout(r, 3000));

  const currentUrl = page.url();
  console.log('Current URL after submit:', currentUrl);

  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '00-after-login.png'), fullPage: true });

  console.log('Console logs captured:', consoleLogs.slice(-10));
  await browser.close();
}

auditLogin().catch(err => {
  console.error('Login audit failed:', err);
  process.exit(1);
});

