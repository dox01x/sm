/**
 * Unified English Words & Currency Conversion
 * Handles standard Bangladeshi Taka (BDT) and date strings in full words for official certificates.
 */

import { amountInWords as baseAmountInWords } from "@/lib/finance-utils";
import { escapeHtml } from "@/lib/utils";

export const amountInWords = baseAmountInWords;
export const formatCurrencyToWords = baseAmountInWords;

/**
 * Converts a date string (YYYY-MM-DD or ISO) into English words
 * e.g., "2012-03-05" -> "Fifth of March, Two Thousand Twelve"
 */
export function dateInWords(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return escapeHtml(dateStr);
    const day = d.getDate();
    const year = d.getFullYear();
    const months = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    const month = months[d.getMonth()];

    const ordinals: Record<number, string> = {
      1: "First", 2: "Second", 3: "Third", 4: "Fourth", 5: "Fifth",
      6: "Sixth", 7: "Seventh", 8: "Eighth", 9: "Ninth", 10: "Tenth",
      11: "Eleventh", 12: "Twelfth", 13: "Thirteenth", 14: "Fourteenth", 15: "Fifteenth",
      16: "Sixteenth", 17: "Seventeenth", 18: "Eighteenth", 19: "Nineteenth", 20: "Twentieth",
      21: "Twenty-First", 22: "Twenty-Second", 23: "Twenty-Third", 24: "Twenty-Fourth", 25: "Twenty-Fifth",
      26: "Twenty-Sixth", 27: "Twenty-Seventh", 28: "Twenty-Eighth", 29: "Twenty-Ninth", 30: "Thirtieth",
      31: "Thirty-First"
    };

    const dayWord = ordinals[day] || `${day}th`;

    function numberToWords(n: number): string {
      const units = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
        "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
      const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
      if (n === 0) return "Zero";
      if (n < 20) return units[n];
      if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? "-" + units[n % 10] : "");
      if (n < 1000) return units[Math.floor(n / 100)] + " Hundred" + (n % 100 !== 0 ? " " + numberToWords(n % 100) : "");
      if (n < 1000000) return numberToWords(Math.floor(n / 1000)) + " Thousand" + (n % 1000 !== 0 ? " " + numberToWords(n % 1000) : "");
      return String(n);
    }

    const yearWord = numberToWords(year);
    return `${dayWord} of ${month}, ${yearWord}`;
  } catch {
    return escapeHtml(dateStr);
  }
}
