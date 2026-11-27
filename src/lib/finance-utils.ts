import type { SupabaseClient } from '@supabase/supabase-js';

type RpcCapableClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
};

/**
 * Rounds monetary amounts to 2 decimal places safely, avoiding JS floating point drift.
 */
export function roundCurrency(amount: number | string | null | undefined): number {
  const num = typeof amount === 'number' ? amount : parseFloat(String(amount || '0')) || 0;
  if (isNaN(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Generates an atomic document number via Postgres `next_document_number` RPC when available.
 */
async function tryNextDocumentNumberRpc(
  supabase: SupabaseClient,
  prefix: string,
  year: number,
  pad: number = 6
): Promise<string | null> {
  try {
    const { data, error } = await (supabase as unknown as RpcCapableClient).rpc(
      'next_document_number',
      {
        p_prefix: prefix,
        p_year: year,
        p_pad: pad,
      }
    );
    if (!error && typeof data === 'string' && data.trim().length > 0) {
      return data.trim();
    }
  } catch {
    // RPC may not be deployed yet — fall back safely below.
  }
  return null;
}

function generateRandomSerialToken(): string {
  const raw =
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '')
      : `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  return raw.slice(0, 8).toUpperCase();
}

/**
 * Generates an alphanumeric non-colliding fallback suffix that will never be
 * parsed as a sequential integer watermark.
 */
function buildNonWatermarkFallback(prefixWithYear: string): string {
  return `${prefixWithYear}R${generateRandomSerialToken()}`;
}

/**
 * Generates the next receipt number for tuition payments.
 * Format: RCP-YYYY-000001
 * Uses the atomic `next_document_number` RPC first, with a safe retry fallback.
 */
export async function generateReceiptNumber(supabase: SupabaseClient, year: number): Promise<string> {
  const rpcResult = await tryNextDocumentNumberRpc(supabase, 'RCP', year, 6);
  if (rpcResult) return rpcResult;

  const prefix = `RCP-${year}-`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { data, error } = await supabase
        .from('tuition_payments')
        .select('receipt_number')
        .like('receipt_number', `${prefix}%`)
        .order('receipt_number', { ascending: false })
        .limit(20);

      if (error) {
        console.error('Error querying max receipt number:', error.message);
      }

      let maxNum = 0;
      const rows = (data || []) as Array<{ receipt_number?: string | null }>;
      for (const row of rows) {
        if (row.receipt_number && row.receipt_number.startsWith(prefix)) {
          const suffix = row.receipt_number.slice(prefix.length);
          if (/^\d+$/.test(suffix)) {
            const numPart = parseInt(suffix, 10);
            if (!isNaN(numPart) && numPart > maxNum) {
              maxNum = numPart;
            }
          }
        }
      }

      const nextNum = maxNum + 1;
      return `${prefix}${nextNum.toString().padStart(6, '0')}-${generateRandomSerialToken()}`;
    } catch {
      if (attempt === 2) {
        return buildNonWatermarkFallback(prefix);
      }
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
    }
  }

  return buildNonWatermarkFallback(prefix);
}

/**
 * Generates the next slip number for salary payments.
 * Format: SAL-YYYY-000001 (Teachers) or STF-YYYY-000001 (Staff)
 * Uses the atomic `next_document_number` RPC first, with a safe retry fallback.
 */
export async function generateSlipNumber(
  supabase: SupabaseClient,
  year: number,
  isStaff: boolean = false
): Promise<string> {
  const docPrefix = isStaff ? 'STF' : 'SAL';
  const rpcResult = await tryNextDocumentNumberRpc(supabase, docPrefix, year, 6);
  if (rpcResult) return rpcResult;

  const prefix = `${docPrefix}-${year}-`;
  const table = isStaff ? 'staff_salary_payments' : 'salary_payments';

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { data, error } = await supabase
        .from(table)
        .select('slip_number')
        .like('slip_number', `${prefix}%`)
        .order('slip_number', { ascending: false })
        .limit(20);

      if (error) {
        console.error('Error querying max slip number:', error.message);
      }

      let maxNum = 0;
      const rows = (data || []) as Array<{ slip_number?: string | null }>;
      for (const row of rows) {
        if (row.slip_number && row.slip_number.startsWith(prefix)) {
          const suffix = row.slip_number.slice(prefix.length);
          if (/^\d+$/.test(suffix)) {
            const numPart = parseInt(suffix, 10);
            if (!isNaN(numPart) && numPart > maxNum) {
              maxNum = numPart;
            }
          }
        }
      }

      const nextNum = maxNum + 1;
      return `${prefix}${nextNum.toString().padStart(6, '0')}-${generateRandomSerialToken()}`;
    } catch {
      if (attempt === 2) {
        return buildNonWatermarkFallback(prefix);
      }
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
    }
  }

  return buildNonWatermarkFallback(prefix);
}

/**
 * Formats a number to comma-separated currency format with BDT prefix.
 * e.g., 1250 -> BDT 1,250
 */
export function formatCurrency(amount: number | string | null | undefined, includeSymbol: boolean = true): string {
  const num = roundCurrency(amount);
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return includeSymbol ? `BDT ${formatted}` : formatted;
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
 * Canonical check if a payment record is fully voided or refunded.
 * Partial refunds remain active (not void) and are tracked separately in payment_refunds/notes.
 */
export function isPaymentVoid(
  p: { status?: string | null; note?: string | null; void_reason?: string | null } | null | undefined
): boolean {
  if (!p) return false;
  const status = (p.status || '').toLowerCase().trim();
  if (status === 'partially_refunded') return false;
  if (status === 'void' || status === 'voided' || status === 'refunded') return true;
  if (typeof p.note === 'string' && p.note.startsWith('[VOIDED')) return true;
  if (typeof p.void_reason === 'string' && p.void_reason.trim().length > 0) return true;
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

/**
 * Checks whether a Supabase RPC error indicates that the RPC function is not deployed
 * or not registered in a mock test environment.
 */
export function isMissingRpcError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist') ||
    msg.includes('unknown rpc')
  );
}

const activeKeyLocks = new Map<string, Promise<unknown>>();

/**
 * Serializes concurrent in-process execution on a given key (e.g. student_id or payment_id).
 * Works alongside database row locks (`FOR UPDATE`) to prevent single-instance race conditions.
 */
export async function withFinanceLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = activeKeyLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current, () => current);
  activeKeyLocks.set(key, chained);

  await previous.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (activeKeyLocks.get(key) === chained) {
      activeKeyLocks.delete(key);
    }
  }
}

const FEE_TYPE_LABELS: Record<string, string> = {
  tuition: 'Tuition Fee',
  session: 'Session Fee',
  mct_exam: 'MCT Exam Fee',
  semester_exam: 'Semester Exam Fee',
  hostel: 'Hostel Fee',
  transport: 'Transport Fee',
  boarding: 'Boarding Fee',
  exam: 'Exam Fee',
  sports: 'Sports Fee',
  admission: 'Admission Fee',
  id_card: 'ID Card Fee',
  library: 'Library Fee',
  lab: 'Lab Fee',
};

/**
 * Formats a fee type (and optional custom description for `other`) into a clean display label
 * without duplicating the word "Fee".
 */
export function formatFeeLabel(feeType: string, description?: string | null): string {
  const normalized = (feeType || '').toLowerCase().trim();
  const custom = (description || '').trim();
  if (normalized === 'other' && custom) {
    return /\bfee$/i.test(custom) ? custom : `${custom} Fee`;
  }
  if (FEE_TYPE_LABELS[normalized]) {
    return FEE_TYPE_LABELS[normalized];
  }
  const base = normalized.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim() || 'Other';
  return /\bfee$/i.test(base) ? base : `${base} Fee`;
}
