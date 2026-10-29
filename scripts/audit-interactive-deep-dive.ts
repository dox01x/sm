import puppeteer from 'puppeteer-core';
import path from 'path';

const SCREENSHOTS_DIR = 'C:\\Users\\Mahdi\\.gemini\\antigravity\\brain\\e686bcff-66db-4d4c-a677-f2ce1fb4ad47\\audit-screenshots';

async function deepDive() {
  console.log('--- Deep Dive Interactive Element Audit ---');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  // 1. Authenticate
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle2' });
  const emailInput = await page.$('#email');
  if (emailInput) {
    await page.type('#email', 'hasanms179@gmail.com');
    await page.type('#password', 'MahdiTanha20002009');
    await page.click('button[type="submit"]');
    await new Promise(r => setTimeout(r, 2000));
  }

  // 2. Test Student Profile Drawer on /students
  console.log('Testing /students interactive drawer...');
  await page.goto('http://localhost:3000/students', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));

  // Look for any table row or student card to click
  const studentRow = await page.$('table tbody tr, div[class*="cursor-pointer"]');
  if (studentRow) {
    await studentRow.click();
    await new Promise(r => setTimeout(r, 1200));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '02-students-profile-sheet.png'), fullPage: true });
    console.log('Captured student profile sheet screenshot.');
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 500));
  }

  // 3. Test Fee Collection on /finance/tuition/collect
  console.log('Testing /finance/tuition/collect student search & fee calculation...');
  await page.goto('http://localhost:3000/finance/tuition/collect', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  const searchInput = await page.$('input[placeholder*="Search" i], input[type="text"]');
  if (searchInput) {
    await searchInput.type('a');
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '15-fee-collect-search.png'), fullPage: true });
    console.log('Captured fee collect search interaction.');
  }

  // 4. Test Attendance tab toggles on /attendance
  console.log('Testing /attendance date picker & tabs...');
  await page.goto('http://localhost:3000/attendance', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  const attendanceTabs = await page.$$('button[role="tab"]');
  if (attendanceTabs.length > 1) {
    await attendanceTabs[1].click();
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '28-attendance-tab-toggle.png'), fullPage: true });
    console.log('Captured attendance tab toggle.');
  }

  // 5. Test Notice modal on /administration/notice
  console.log('Testing /administration/notice create or view modal...');
  await page.goto('http://localhost:3000/administration/notice', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  
  const noticeButtons = await page.$$('button');
  for (const b of noticeButtons) {
    const text = await page.evaluate(el => el.textContent || '', b);
    if (text.includes('Notice') || text.includes('Add') || text.includes('Create') || text.includes('Publish')) {
      await b.click();
      await new Promise(r => setTimeout(r, 800));
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '29-notice-modal.png'), fullPage: true });
      console.log('Captured notice modal.');
      await page.keyboard.press('Escape');
      break;
    }
  }

  // 6. Test User Management on /settings/users
  console.log('Testing /settings/users modal...');
  await page.goto('http://localhost:3000/settings/users', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  
  const userButtons = await page.$$('button');
  for (const b of userButtons) {
    const text = await page.evaluate(el => el.textContent || '', b);
    if (text.includes('User') || text.includes('Add') || text.includes('Create')) {
      await b.click();
      await new Promise(r => setTimeout(r, 800));
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '33-settings-add-user-modal.png'), fullPage: true });
      console.log('Captured add user modal.');
      await page.keyboard.press('Escape');
      break;
    }
  }

  await browser.close();
  console.log('✔ Deep dive interactive test complete!');
}

deepDive().catch(err => {
  console.error('Deep dive failed:', err);
  process.exit(1);
});
