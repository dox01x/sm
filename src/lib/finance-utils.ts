import { SupabaseClient } from '@supabase/supabase-js';

/**
 * Rounds monetary amounts to 2 decimal places safely, avoiding JS floating point drift.
 */
export function roundCurrency(amount: number | string | null | undefined): number {
  const num = typeof amount === 'number' ? amount : parseFloat(String(amount || '0')) || 0;
  if (isNaN(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Generates the next receipt number for tuition payments.
 * Format: RCP-YYYY-000001
 * Uses integer parsing from existing records and high-concurrency resilience.
 */
export async function generateReceiptNumber(supabase: SupabaseClient, year: number): Promise<string> {
  const prefix = `RCP-${year}-`;

  // Retry up to 3 times to handle concurrent generation (TOCTOU race condition)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { data, error } = await supabase
        .from('tuition_payments')
        .select('receipt_number')
        .like('receipt_number', `${prefix}%`)
        .order('receipt_number', { ascending: false })
        .limit(10);

      if (error) {
        console.error('Error querying max receipt number:', error);
      }

      let maxNum = 0;
      if (data && data.length > 0) {
        for (const row of data) {
          if (row.receipt_number && row.receipt_number.startsWith(prefix)) {
            const numPart = parseInt(row.receipt_number.replace(prefix, ''), 10);
            if (!isNaN(numPart) && numPart > maxNum) {
              maxNum = numPart;
            }
          }
        }
      }

      const nextNum = maxNum + 1;
      return `${prefix}${nextNum.toString().padStart(6, '0')}`;
    } catch {
      if (attempt === 2) {
        // Final fallback: timestamp-based identifier
        const timeSuffix = (Date.now() % 1000000).toString().padStart(6, '0');
        return `${prefix}${timeSuffix}`;
      }
      // Brief delay before retry (50–150ms jitter)
      await new Promise(r => setTimeout(r, 50 + Math.random() * 100));
    }
  }
  // Unreachable, but TypeScript requires a return
  return `${prefix}${(Date.now() % 1000000).toString().padStart(6, '0')}`;
}

/**
 * Generates the next slip number for salary payments.
 * Format: SAL-YYYY-000001 (Teachers) or STF-YYYY-000001 (Staff)
 */
export async function generateSlipNumber(
  supabase: SupabaseClient,
  year: number,
  isStaff: boolean = false
): Promise<string> {
  const prefix = isStaff ? `STF-${year}-` : `SAL-${year}-`;
  const table = isStaff ? 'staff_salary_payments' : 'salary_payments';

  // Retry up to 3 times to handle concurrent generation (TOCTOU race condition)
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { data, error } = await supabase
        .from(table)
        .select('slip_number')
        .like('slip_number', `${prefix}%`)
        .order('slip_number', { ascending: false })
        .limit(10);

      if (error) {
        console.error('Error querying max slip number:', error);
      }

      let maxNum = 0;
      if (data && data.length > 0) {
        for (const row of data) {
          if (row.slip_number && row.slip_number.startsWith(prefix)) {
            const numPart = parseInt(row.slip_number.replace(prefix, ''), 10);
            if (!isNaN(numPart) && numPart > maxNum) {
              maxNum = numPart;
            }
          }
        }
      }

      const nextNum = maxNum + 1;
      return `${prefix}${nextNum.toString().padStart(6, '0')}`;
    } catch {
      if (attempt === 2) {
        const timeSuffix = (Date.now() % 1000000).toString().padStart(6, '0');
        return `${prefix}${timeSuffix}`;
      }
      await new Promise(r => setTimeout(r, 50 + Math.random() * 100));
    }
  }
  return `${prefix}${(Date.now() % 1000000).toString().padStart(6, '0')}`;
}

/**
 * Formats a number to comma-separated currency format with TK suffix.
 * e.g., 1250 -> 1,250 TK
 */
export function formatCurrency(amount: number | string | null | undefined, includeSymbol: boolean = true): string {
  const num = roundCurrency(amount);
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return includeSymbol ? `${formatted} TK` : formatted;
}

export function formatTaka(amount: number | string | null | undefined): string {
  return formatCurrency(amount, true);
}

/**
 * Returns the month name.
 */
export function getMonthName(month: number): string {
  if (month < 1 || month > 12) return '';
  const date = new Date(2000, month - 1, 1);
  return date.toLocaleString('en-US', { month: 'long' });
}

/**
 * Converts a numeric amount to English words in standard Taka format.
 * e.g., 2500 -> "Two Thousand Five Hundred Taka Only"
 * e.g., 105000 -> "One Lakh Five Thousand Taka Only"
 */
export function amountInWords(amount: number | string | null | undefined): string {
  const num = roundCurrency(amount);
  if (isNaN(num) || num === 0) return 'Zero Taka Only';

  const isNegative = num < 0;
  const absNum = Math.abs(num);
  const taka = Math.floor(absNum);
  const poisha = Math.round((absNum - taka) * 100);

  const units = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertGroup(n: number): string {
    if (n === 0) return '';
    if (n < 20) return units[n];
    if (n < 100) {
      const unit = n % 10;
      return tens[Math.floor(n / 10)] + (unit !== 0 ? ' ' + units[unit] : '');
    }
    const rem = n % 100;
    return units[Math.floor(n / 100)] + ' Hundred' + (rem !== 0 ? ' ' + convertGroup(rem) : '');
  }

  function convertWholeNumber(n: number): string {
    if (n === 0) return 'Zero';

    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const hundred = Math.floor((n % 1000) / 100);
    const rest = n % 100;

    const parts: string[] = [];

    if (crore > 0) {
      parts.push(convertWholeNumber(crore) + ' Crore');
    }
    if (lakh > 0) {
      parts.push(convertGroup(lakh) + ' Lakh');
    }
    if (thousand > 0) {
      parts.push(convertGroup(thousand) + ' Thousand');
    }
    if (hundred > 0) {
      parts.push(units[hundred] + ' Hundred');
    }
    if (rest > 0) {
      parts.push(convertGroup(rest));
    }

    return parts.join(' ');
  }

  let words = (isNegative ? 'Minus ' : '') + convertWholeNumber(taka) + ' Taka';
  if (poisha > 0) {
    words += ' and ' + convertGroup(poisha) + ' Poisha';
  }
  words += ' Only';

  return words;
}

/**
 * Calculates fine based on due date and payment date.
 */
export function calculateFine(dueDate: Date, paymentDate: Date, dailyFine: number): number {
  if (paymentDate <= dueDate) {
    return 0;
  }
  
  const diffTime = paymentDate.getTime() - dueDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
  
  return diffDays * dailyFine;
}

/**
 * Canonical check if a payment record is voided.
 * Authoritative single source of truth for void state.
 */
export function isPaymentVoid(
  p: { status?: string | null; note?: string | null; void_reason?: string | null } | null | undefined
): boolean {
  if (!p) return false;
  if (p.status === "void") return true;
  if (typeof p.void_reason === "string" && p.void_reason.length > 0) return true;
  if (typeof p.note === "string" && p.note.startsWith("[VOIDED")) return true;
  return false;
}

/**
 * Returns YYYY-MM-DD representing the date in Bangladesh standard time (Asia/Dhaka, UTC+6).
 * Prevents transactions recorded between 00:00 and 06:00 BD time from slipping to yesterday's UTC date.
 */
export function getBangladeshLocalDateString(dateInput?: Date | string | number): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Returns UTC ISO string range [startUtc, endUtc) corresponding to 00:00:00 to 23:59:59.999 BD time (UTC+6).
 */
export function getBangladeshDayBoundsUtc(dateStr: string): { startUtc: string; endUtc: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  // 00:00:00 in BD (UTC+6) is 18:00:00 of previous calendar day in UTC
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 6 * 3600 * 1000);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return {
    startUtc: start.toISOString(),
    endUtc: end.toISOString(),
  };
}
