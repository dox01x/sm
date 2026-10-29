import puppeteer from 'puppeteer-core';
import path from 'path';

const SCREENSHOTS_DIR = 'C:\\Users\\Mahdi\\.gemini\\antigravity\\brain\\e686bcff-66db-4d4c-a677-f2ce1fb4ad47\\audit-screenshots';

async function auditDashboard() {
  console.log('--- Phase 2: In-Depth Dashboard Micro-Audit ---');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const consoleErrors: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[CONSOLE ERROR] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err: any) => consoleErrors.push(`[PAGE ERROR] ${err.message}`));

  console.log('1. Loading Dashboard at http://localhost:3000/dashboard...');
  await page.goto('http://localhost:3000/dashboard', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-full.png'), fullPage: true });
  console.log('Captured full dashboard screenshot.');

  // Check English compliance & page title
  const title = await page.title();
  console.log('Page Title:', title);

  const bodyText = await page.evaluate(() => document.body.innerText);
  const bengaliRegex = /[\u0980-\u09FF]/;
  const hasBengali = bengaliRegex.test(bodyText);
  console.log('Contains Bengali Characters:', hasBengali);
  if (hasBengali) {
    const matches = bodyText.match(/[\u0980-\u09FF]+/g);
    console.warn('⚠️ Bengali text detected on Dashboard:', matches?.slice(0, 5));
  } else {
    console.log('✔ English localization check passed: 100% English.');
  }

  // 2. Test Hover on Sidebar & Quick Actions
  console.log('2. Testing hover effects...');
  const firstSidebarItem = await page.$('aside a, nav a');
  if (firstSidebarItem) {
    await firstSidebarItem.hover();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-hover-sidebar.png') });
    console.log('Captured hover on sidebar item.');
  }

  // Hover over Quick Actions buttons
  const quickActionBtn = await page.$('button a[href="/finance/tuition/collect"], a[href="/finance/tuition/collect"]');
  if (quickActionBtn) {
    await quickActionBtn.hover();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-hover-quick-action.png') });
    console.log('Captured hover on Quick Action button.');
  }

  // Hover over KPI Card
  const kpiCard = await page.$('.kpi-card, [data-kpi], div[class*="rounded"] div[class*="cursor-pointer"]');
  if (kpiCard) {
    await kpiCard.hover();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-hover-kpi-card.png') });
    console.log('Captured hover on KPI Card.');
  }

  // 3. Test Date Range Presets Selector
  console.log('3. Testing Date Range Selector buttons...');
  const rangeButtons = await page.$$('button');
  let clicked7d = false;
  for (const btn of rangeButtons) {
    const text = await page.evaluate(el => el.innerText.trim(), btn);
    if (text === '7D' || text === '7 Days' || text.includes('7D')) {
      console.log(`Clicking date range button: "${text}"...`);
      await btn.click();
      clicked7d = true;
      await new Promise(r => setTimeout(r, 2000));
      await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-range-7d.png'), fullPage: true });
      console.log('Captured 7D range screenshot.');
      break;
    }
  }

  // 4. Test Refresh Button
  console.log('4. Testing Refresh Button...');
  const refreshBtn = await page.$('button[aria-label*="refresh" i], button:has(svg.lucide-refresh-cw)');
  if (refreshBtn) {
    console.log('Clicking Refresh button...');
    await refreshBtn.click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-refreshed.png') });
    console.log('Captured post-refresh screenshot.');
  } else {
    console.log('Refresh button selector fallback search...');
    const allBtns = await page.$$('button');
    for (const b of allBtns) {
      const html = await page.evaluate(el => el.innerHTML, b);
      if (html.includes('Refresh') || html.includes('refresh-cw')) {
        await b.click();
        await new Promise(r => setTimeout(r, 1500));
        await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-refreshed.png') });
        console.log('Captured refresh via fallback.');
        break;
      }
    }
  }

  // 5. Test Drilldown Modal (Click KPI Card)
  console.log('5. Testing Drilldown Modal on KPI click...');
  // Find clickable KPI cards
  const clickableKpi = await page.$('[role="button"], div[class*="cursor-pointer"]');
  if (clickableKpi) {
    await clickableKpi.click();
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-drilldown-modal.png') });
    console.log('Captured drilldown modal screenshot.');
    
    // Press Escape to close modal
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 500));
  }

  // 6. Mobile Viewport Check (375x812)
  console.log('6. Checking Mobile Responsiveness (375x812)...');
  await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:3000/dashboard', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, '01-dashboard-mobile-view.png'), fullPage: true });
  console.log('Captured mobile dashboard screenshot.');

  // Summary
  console.log('--- Phase 2 Summary ---');
  console.log('Console Errors Encountered:', consoleErrors.length);
  if (consoleErrors.length > 0) {
    consoleErrors.forEach(err => console.error(err));
  }

  await browser.close();
}

auditDashboard().catch(err => {
  console.error('Dashboard audit failed:', err);
  process.exit(1);
});

