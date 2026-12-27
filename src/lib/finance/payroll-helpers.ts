import { roundCurrency } from "@/lib/finance-utils";

export interface PayrollComponentRow {
  id: string;
  name: string;
  amount: string;
}

export interface SalaryTotals {
  basic: number;
  totalAllowances: number;
  gross: number;
  totalDeductions: number;
  net: number;
}

export const PAYROLL_YEAR_MIN = 2000;
export const PAYROLL_YEAR_MAX = 2100;
export const MAX_PAYROLL_AMOUNT = 99_999_999.99;

export function isValidPayrollYear(year: number): boolean {
  return Number.isInteger(year) && year >= PAYROLL_YEAR_MIN && year <= PAYROLL_YEAR_MAX;
}

export function isValidPayrollMonth(month: number): boolean {
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

export function toNumericRecord(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const trimmed = key.trim();
    if (!trimmed) continue;
    const numeric = Number(value);
    result[trimmed] = Number.isFinite(numeric) ? roundCurrency(numeric) : 0;
  }
  return result;
}

export function sumNumericRecord(obj: Record<string, number> | null | undefined): number {
  if (!obj) return 0;
  return roundCurrency(
    Object.values(obj).reduce((sum, val) => {
      const n = Number(val);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0)
  );
}

export function computeSalaryTotals(
  basicInput: number | string,
  allowances: Record<string, number> | PayrollComponentRow[] | null | undefined,
  deductions: Record<string, number> | PayrollComponentRow[] | null | undefined
): SalaryTotals {
  const rawBasic = typeof basicInput === "number" ? basicInput : Number(basicInput);
  const basic = Number.isFinite(rawBasic) ? roundCurrency(rawBasic) : 0;

  const sumList = (input: Record<string, number> | PayrollComponentRow[] | null | undefined) => {
    if (!input) return 0;
    if (Array.isArray(input)) {
      return roundCurrency(
        input.reduce((sum, item) => {
          const n = Number(item.amount);
          return sum + (Number.isFinite(n) ? n : 0);
        }, 0)
      );
    }
    return sumNumericRecord(input);
  };

  const totalAllowances = sumList(allowances);
  const gross = roundCurrency(basic + totalAllowances);
  const totalDeductions = sumList(deductions);
  const net = roundCurrency(gross - totalDeductions);

  return {
    basic,
    totalAllowances,
    gross,
    totalDeductions,
    net,
  };
}

export type ValidateSalaryConfigResult =
  | {
      ok: true;
      basicSalary: number;
      allowances: Record<string, number>;
      deductions: Record<string, number>;
      totals: SalaryTotals;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Validates and normalizes a salary structure form before saving to Supabase.
 * Prevents negative values, unnamed items with amounts, duplicate component keys,
 * NaN inputs, and zero/negative net salary configurations.
 */
export function validateSalaryStructureInput(
  basicSalaryInput: string,
  allowances: PayrollComponentRow[],
  deductions: PayrollComponentRow[]
): ValidateSalaryConfigResult {
  const trimmedBasic = basicSalaryInput.trim();
  if (trimmedBasic === "") {
    return { ok: false, error: "Enter a basic salary amount" };
  }

  const parsedBasic = Number(trimmedBasic);
  if (!Number.isFinite(parsedBasic) || parsedBasic < 0) {
    return { ok: false, error: "Basic salary must be a valid amount of 0 or greater" };
  }
  if (parsedBasic > MAX_PAYROLL_AMOUNT) {
    return { ok: false, error: "Basic salary exceeds the maximum allowed limit" };
  }
  const basicSalary = roundCurrency(parsedBasic);

  const parseComponents = (
    rows: PayrollComponentRow[],
    kindLabel: "allowance" | "deduction"
  ): { ok: true; record: Record<string, number> } | { ok: false; error: string } => {
    const record: Record<string, number> = {};
    const seenLower = new Set<string>();

    for (const row of rows) {
      const name = row.name.trim();
      const rawAmount = row.amount.trim();

      // Skip completely blank rows
      if (!name && (!rawAmount || rawAmount === "0")) {
        continue;
      }

      if (!name) {
        return { ok: false, error: `Enter a name for every ${kindLabel} item` };
      }

      const lowerName = name.toLowerCase();
      if (seenLower.has(lowerName)) {
        return { ok: false, error: `Duplicate ${kindLabel} name: "${name}"` };
      }

      const numericAmount = Number(rawAmount === "" ? "0" : rawAmount);
      if (!Number.isFinite(numericAmount) || numericAmount < 0) {
        return {
          ok: false,
          error: `${name} amount must be a valid number of 0 or greater`,
        };
      }
      if (numericAmount > MAX_PAYROLL_AMOUNT) {
        return {
          ok: false,
          error: `${name} amount exceeds the maximum allowed limit`,
        };
      }

      seenLower.add(lowerName);
      record[name] = roundCurrency(numericAmount);
    }

    return { ok: true, record };
  };

  const allowParsed = parseComponents(allowances, "allowance");
  if (!allowParsed.ok) return allowParsed;

  const dedParsed = parseComponents(deductions, "deduction");
  if (!dedParsed.ok) return dedParsed;

  const totals = computeSalaryTotals(basicSalary, allowParsed.record, dedParsed.record);
  if (totals.gross > MAX_PAYROLL_AMOUNT) {
    return { ok: false, error: "Gross salary exceeds the maximum allowed limit" };
  }
  if (totals.net <= 0) {
    return { ok: false, error: "Net payable salary must be greater than zero" };
  }

  return {
    ok: true,
    basicSalary,
    allowances: allowParsed.record,
    deductions: dedParsed.record,
    totals,
  };
}
