import puppeteer from 'puppeteer-core';
import path from 'path';
import fs from 'fs';

interface NavTarget {
  index: number;
  group: string;
  title: string;
  href: string;
}

const NAV_TARGETS: NavTarget[] = [
  // 1. MAIN
  { index: 1, group: 'Main', title: 'Dashboard', href: '/dashboard' },

  // 2. ACADEMIC
  { index: 2, group: 'Academic', title: 'Students', href: '/students' },
  { index: 3, group: 'Academic', title: 'Classes & Sections', href: '/classes' },
  { index: 4, group: 'Academic', title: 'Subjects', href: '/subjects' },
  { index: 5, group: 'Academic', title: 'Faculty & Teachers', href: '/administration/teachers-rooms' },
  { index: 6, group: 'Academic', title: 'Administrative Staff', href: '/administration/staff' },
  { index: 7, group: 'Academic', title: 'Class Routine', href: '/administration/routine' },

  // 3. EXAMINATION
  { index: 8, group: 'Examination', title: 'Examinations', href: '/exams' },
  { index: 9, group: 'Examination', title: 'Marks Tabulation', href: '/marks' },
  { index: 10, group: 'Examination', title: 'Results & Marksheets', href: '/results' },
  { index: 11, group: 'Examination', title: 'Publish Results', href: '/results/publish' },
  { index: 12, group: 'Examination', title: 'Exam Schedule', href: '/administration/exam-schedule' },

  // 4. FINANCE
  { index: 13, group: 'Finance', title: 'Finance Overview', href: '/finance' },
  { index: 14, group: 'Finance', title: 'Fee Structures', href: '/finance/fee-structure' },
  { index: 15, group: 'Finance', title: 'Fee Collection', href: '/finance/tuition/collect' },
  { index: 16, group: 'Finance', title: 'Payments & Ledger', href: '/finance/payments' },
  { index: 17, group: 'Finance', title: 'Outstanding Dues', href: '/finance/tuition/overdue' },
  { index: 18, group: 'Finance', title: 'Teacher Payroll', href: '/finance/salary' },
  { index: 19, group: 'Finance', title: 'Staff Payroll', href: '/finance/staff-salary' },
  { index: 20, group: 'Finance', title: 'Expense Tracker', href: '/finance/expense' },
  { index: 21, group: 'Finance', title: 'Income Records', href: '/finance/income' },
  { index: 22, group: 'Finance', title: 'Daily Cash Closing', href: '/finance/daily-closing' },
  { index: 23, group: 'Finance', title: 'Financial Reports', href: '/finance/report' },

  // 5. REPORTS & ANALYTICS
  { index: 24, group: 'Reports', title: 'All Reports', href: '/reports' },
  { index: 25, group: 'Reports', title: 'Result Analytics', href: '/reports/results' },
  { index: 26, group: 'Reports', title: 'Student Reports', href: '/reports/students' },

  // 6. ADMINISTRATION
  { index: 27, group: 'Administration', title: 'Administration Hub', href: '/administration' },
  { index: 28, group: 'Administration', title: 'Daily Attendance', href: '/attendance' },
  { index: 29, group: 'Administration', title: 'Notice Board', href: '/administration/notice' },
  { index: 30, group: 'Administration', title: 'Teacher Shifts & Duty', href: '/administration/teacher-shift' },
  { index: 31, group: 'Administration', title: 'Student Promotion', href: '/promotion' },

  // 7. SETTINGS
  { index: 32, group: 'Settings', title: 'Settings Hub', href: '/settings' },
  { index: 33, group: 'Settings', title: 'User Management', href: '/settings/users' },
  { index: 34, group: 'Settings', title: 'Permissions Matrix', href: '/settings/permissions' },
];

const SCREENSHOTS_DIR = 'C:\\Users\\Mahdi\\.gemini\\antigravity\\brain\\e686bcff-66db-4d4c-a677-f2ce1fb4ad47\\audit-screenshots';

interface PageAuditResult {
  index: number;
  group: string;
  title: string;
  href: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  statusCode: number;
  durationMs: number;
  buttonCount: number;
  tableCount: number;
  inputCount: number;
  hasBengali: boolean;
  bengaliSnippets: string[];
  consoleErrors: string[];
  screenshotPath: string;
}

async function runAudit() {
  console.log('==============================================================================');
  console.log('🚀 INITIATING AUTOMATED 34-PAGE AUDIT AS SUPER ADMIN');
  console.log('==============================================================================\n');

  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1440,900']
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  // 1. Initial Login to guarantee active Super Admin session
  console.log('Authenticating Super Admin session...');
  await page.goto('http://localhost:3000/login', { waitUntil: 'networkidle2' });
  const emailInput = await page.$('#email');
  if (emailInput) {
    await page.type('#email', 'hasanms179@gmail.com');
    await page.type('#password', 'MahdiTanha20002009');
    await page.click('button[type="submit"]');
    await new Promise(r => setTimeout(r, 2500));
  }

  const results: PageAuditResult[] = [];

  for (const target of NAV_TARGETS) {
    const slug = target.href.replace(/^\//, '').replace(/\//g, '-');
    const filename = `${String(target.index).padStart(2, '0')}-${slug || 'dashboard'}.png`;
    const screenshotPath = path.join(SCREENSHOTS_DIR, filename);

    const consoleErrors: string[] = [];
    const onConsole = (msg: any) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore benign favicon or React DevTools extension notice
        if (!text.includes('favicon.ico') && !text.includes('react-devtools')) {
          consoleErrors.push(text);
        }
      }
    };
    const onPageError = (err: any) => {
      consoleErrors.push(`[UNCAUGHT] ${err.message}`);
    };

    page.on('console', onConsole);
    page.on('pageerror', onPageError);

    console.log(`[${target.index}/34] Auditing [${target.group}] ${target.title} (${target.href})...`);
    const startTime = Date.now();
    let statusCode = 0;

    try {
      const response = await page.goto(`http://localhost:3000${target.href}`, {
        waitUntil: 'networkidle2',
        timeout: 25000,
      });
      statusCode = response?.status() || 200;

      // Small pause to allow animations to settle
      await new Promise(r => setTimeout(r, 600));

      // Test hover effect on first interactive button or table row
      const firstBtn = await page.$('main button, main a.btn, main a[href]');
      if (firstBtn) {
        try {
          await firstBtn.hover();
          await new Promise(r => setTimeout(r, 100));
        } catch {
          // Ignore hover errors on hidden elements
        }
      }

      // Capture high-res screenshot
      await page.screenshot({ path: screenshotPath, fullPage: true });

      // Check DOM metrics
      const domMetrics = await page.evaluate(() => {
        const bodyText = document.body.innerText || '';
        const bengaliMatches = bodyText.match(/[\u0980-\u09FF]+/g) || [];
        const buttons = document.querySelectorAll('button').length;
        const tables = document.querySelectorAll('table, [role="table"]').length;
        const inputs = document.querySelectorAll('input, select, textarea').length;

        return {
          hasBengali: bengaliMatches.length > 0,
          bengaliSnippets: bengaliMatches.slice(0, 5),
          buttons,
          tables,
          inputs,
        };
      });

      const durationMs = Date.now() - startTime;
      const isPass = statusCode < 400 && consoleErrors.length === 0 && !domMetrics.hasBengali;

      results.push({
        index: target.index,
        group: target.group,
        title: target.title,
        href: target.href,
        status: isPass ? 'PASS' : (consoleErrors.length > 0 ? 'FAIL' : 'WARN'),
        statusCode,
        durationMs,
        buttonCount: domMetrics.buttons,
        tableCount: domMetrics.tables,
        inputCount: domMetrics.inputs,
        hasBengali: domMetrics.hasBengali,
        bengaliSnippets: domMetrics.bengaliSnippets,
        consoleErrors,
        screenshotPath,
      });

      console.log(`  ↳ Status: ${statusCode} | ${durationMs}ms | Buttons: ${domMetrics.buttons} | Tables: ${domMetrics.tables} | Bengali: ${domMetrics.hasBengali ? 'YES ❌' : 'None ✔'} | Console Errors: ${consoleErrors.length}`);

    } catch (err: any) {
      const durationMs = Date.now() - startTime;
      consoleErrors.push(`[NAV ERROR] ${err.message}`);
      console.error(`  ↳ ❌ FAILED NAVIGATION: ${err.message}`);

      results.push({
        index: target.index,
        group: target.group,
        title: target.title,
        href: target.href,
        status: 'FAIL',
        statusCode: 500,
        durationMs,
        buttonCount: 0,
        tableCount: 0,
        inputCount: 0,
        hasBengali: false,
        bengaliSnippets: [],
        consoleErrors,
        screenshotPath,
      });
    } finally {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
    }
  }

  await browser.close();

  // Save audit report to json
  const reportPath = 'C:\\Users\\Mahdi\\.gemini\\antigravity\\brain\\e686bcff-66db-4d4c-a677-f2ce1fb4ad47\\audit-results.json';
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));
  console.log(`\nAudit results saved to: ${reportPath}`);

  // Summary
  const passCount = results.filter(r => r.status === 'PASS').length;
  const warnCount = results.filter(r => r.status === 'WARN').length;
  const failCount = results.filter(r => r.status === 'FAIL').length;

  console.log('==============================================================================');
  console.log(`📊 34-PAGE AUDIT SUMMARY:`);
  console.log(`✔ PASS: ${passCount} / 34`);
  console.log(`⚠️ WARN: ${warnCount} / 34`);
  console.log(`❌ FAIL: ${failCount} / 34`);
  console.log('==============================================================================');
}

runAudit().catch(err => {
  console.error('Master audit execution failed:', err);
  process.exit(1);
});

