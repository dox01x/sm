/**
 * SMS Gateway Utility
 * 
 * Supports multiple Bangladeshi SMS gateways.
 * Configure via environment variables:
 *   SMS_GATEWAY=bulksmsbd|sslwireless|greenweb|none
 *   SMS_API_KEY=your_api_key
 *   SMS_SENDER_ID=your_sender_id (optional)
 * 
 * Set SMS_GATEWAY=none (or leave unset) to disable SMS.
 */

import { getValidatedEnv } from '@/lib/env';

export type SmsResult = {
  success: boolean;
  message: string;
  gateway?: string;
};

const SMS_TIMEOUT_MS = 10_000;

function maskPhoneForLog(phone: string): string {
  const trimmed = (phone || '').trim();
  if (trimmed.length <= 4) return '****';
  return `***${trimmed.slice(-4)}`;
}

/**
 * Send an SMS message.
 * Returns silently on failure — SMS should never block a payment from completing.
 */
export async function sendSms(phone: string, text: string): Promise<SmsResult> {
  const env = getValidatedEnv();
  const gateway = (process.env.SMS_GATEWAY || env.SMS_GATEWAY || 'none').toLowerCase().trim();
  const apiKey = env.SMS_API_KEY || '';
  const senderId = env.SMS_SENDER_ID || 'BMM';

  if (gateway === 'none' || !apiKey) {
    // Only allow console mock in explicit development/test mode — never when NODE_ENV is unset
    if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
      const masked = maskPhoneForLog(phone);
      console.info(`[SMS MOCK GATEWAY] Simulated dispatch to ${masked} (${text.length} chars)`);
      return { success: true, message: `Simulated SMS to ${masked} (Mock Mode)`, gateway: 'mock' };
    }
    return { success: false, message: 'SMS gateway not configured', gateway };
  }

  // Normalize BD phone number: ensure starts with 88
  const cleanPhone = normalizeBDPhone(phone);
  if (!cleanPhone) {
    return { success: false, message: 'Invalid phone number', gateway };
  }

  try {
    let result: SmsResult;

    switch (gateway) {
      case 'bulksmsbd':
        result = await sendViaBulkSmsBD(apiKey, senderId, cleanPhone, text);
        break;
      case 'sslwireless':
        result = await sendViaSslWireless(apiKey, senderId, cleanPhone, text);
        break;
      case 'greenweb':
        result = await sendViaGreenWeb(apiKey, cleanPhone, text);
        break;
      default:
        result = { success: false, message: `Unknown gateway: ${gateway}`, gateway };
    }

    return result;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown SMS gateway error';
    console.error('[SMS Gateway Error]', message);
    return { success: false, message, gateway };
  }
}

/**
 * Send tuition payment confirmation SMS.
 */
export async function sendPaymentConfirmationSms(params: {
  phone: string;
  studentName: string;
  amount: number;
  receiptNumber: string;
  schoolName?: string;
}): Promise<SmsResult> {
  const { phone, studentName, amount, receiptNumber, schoolName } = params;
  
  if (!phone || phone.trim().length < 8) {
    return { success: false, message: 'No phone number provided' };
  }

  const amountStr = amount.toLocaleString('en-IN');
  const school = schoolName || 'School';
  const text = `${school}: Received BDT ${amountStr} from ${studentName}. Receipt: ${receiptNumber}. Thank you.`;

  return sendSms(phone, text);
}

/**
 * Send salary payment confirmation SMS.
 */
export async function sendSalaryConfirmationSms(params: {
  phone: string;
  staffName: string;
  netSalary: number;
  month: string;
  year: number;
  slipNumber: string;
  schoolName?: string;
}): Promise<SmsResult> {
  const { phone, staffName, netSalary, month, year, slipNumber, schoolName } = params;
  
  if (!phone || phone.trim().length < 8) {
    return { success: false, message: 'No phone number provided' };
  }

  const amountStr = netSalary.toLocaleString('en-IN');
  const school = schoolName || 'School';
  const text = `${school}: Salary BDT ${amountStr} for ${month} ${year} credited to ${staffName}. Slip: ${slipNumber}.`;

  return sendSms(phone, text);
}

/**
 * Send overdue reminder SMS.
 */
export async function sendOverdueReminderSms(params: {
  phone: string;
  studentName: string;
  outstanding: number;
  monthName: string;
  schoolName?: string;
}): Promise<SmsResult> {
  const { phone, studentName, outstanding, monthName, schoolName } = params;
  
  if (!phone || phone.trim().length < 8) {
    return { success: false, message: 'No phone number provided' };
  }

  const amountStr = outstanding.toLocaleString('en-IN');
  const school = schoolName || 'School';
  const text = `${school}: Dear guardian, ${studentName}'s ${monthName} tuition fee of BDT ${amountStr} is overdue. Please pay at your earliest convenience.`;

  return sendSms(phone, text);
}

/**
 * Send absence notification SMS.
 */
export async function sendAbsenceAlertSms(params: {
  phone: string;
  studentName: string;
  date: string;
  schoolName?: string;
}): Promise<SmsResult> {
  const { phone, studentName, date, schoolName } = params;
  
  if (!phone || phone.trim().length < 8) {
    return { success: false, message: 'No phone number provided' };
  }

  const school = schoolName || 'School';
  const text = `${school}: Dear Guardian, ${studentName} was marked ABSENT today, ${date}. Please contact the school office if you have any questions.`;

  return sendSms(phone, text);
}

// ─── Helper Functions ────────────────────────────────────────────

function normalizeBDPhone(phone: string): string | null {
  // Remove all non-digit characters
  let digits = phone.replace(/\D/g, '');

  // Handle various BD number formats
  if (digits.startsWith('880')) {
    // Already has full country code 880
  } else if (digits.startsWith('0')) {
    digits = '88' + digits; // 01711... -> 8801711... (13 digits)
  } else if (digits.length === 10) {
    digits = '880' + digits;
  }

  // BD mobile numbers should be 13 digits: 8801[3-9]XXXXXXXX
  if (digits.length !== 13 || !/^8801[3-9]\d{8}$/.test(digits)) {
    return null;
  }

  return digits;
}

// ─── Gateway Implementations ────────────────────────────────────

async function sendViaBulkSmsBD(apiKey: string, senderId: string, phone: string, text: string): Promise<SmsResult> {
  const url = `https://bulksmsbd.net/api/smsapi`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      senderid: senderId,
      number: phone,
      message: text,
      type: 'text'
    }),
    signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
  });
  if (!res.ok) {
    return {
      success: false,
      message: `BulkSMSBD HTTP ${res.status}`,
      gateway: 'bulksmsbd',
    };
  }
  const data = (await res.json()) as {
    response_code?: number;
    success?: boolean;
    success_message?: string;
    error_message?: string;
  };
  return {
    success: data.response_code === 202 || data.success === true,
    message: data.success_message || data.error_message || (data.success ? 'SMS sent' : 'BulkSMSBD dispatch failed'),
    gateway: 'bulksmsbd'
  };
}

async function sendViaSslWireless(apiKey: string, senderId: string, phone: string, text: string): Promise<SmsResult> {
  const url = `https://smsplus.sslwireless.com/api/v3/send-sms`;
  const csmsId = `SMS_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_token: apiKey,
      sid: senderId,
      msisdn: phone,
      sms: text,
      csms_id: csmsId
    }),
    signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
  });
  if (!res.ok) {
    return {
      success: false,
      message: `SSLWireless HTTP ${res.status}`,
      gateway: 'sslwireless',
    };
  }
  const data = (await res.json()) as { status?: string; status_message?: string };
  return {
    success: data.status === 'SUCCESS',
    message: data.status_message || (data.status === 'SUCCESS' ? 'SMS sent' : 'SSLWireless dispatch failed'),
    gateway: 'sslwireless'
  };
}

async function sendViaGreenWeb(apiKey: string, phone: string, text: string): Promise<SmsResult> {
  const url = `https://api.greenweb.com.bd/api.php`;
  const body = new URLSearchParams({
    token: apiKey,
    to: phone,
    message: text,
  });
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
  });
  if (!res.ok) {
    return {
      success: false,
      message: `GreenWeb HTTP ${res.status}`,
      gateway: 'greenweb',
    };
  }
  const responseText = (await res.text()).trim();
  const success = /^ok\b/i.test(responseText);
  return {
    success,
    message: responseText.slice(0, 200),
    gateway: 'greenweb'
  };
}
