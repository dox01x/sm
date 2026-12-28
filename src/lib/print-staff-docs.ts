import { getCachedAccountantName, getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { getMonthName, isPaymentVoid } from "@/lib/finance-utils";
import { printHtml } from "@/lib/print-utils";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import type { StaffIdCardData } from "@/lib/print/templates/academic-docs";
import type { SalarySlipData } from "@/types/finance";

export interface StaffSalaryPaymentLike {
  id: string;
  slip_number: string;
  month: number;
  year: number;
  basic_salary?: number | null;
  allowances?: unknown;
  deductions?: unknown;
  gross_salary?: number | null;
  net_salary?: number | null;
  payment_method?: string | null;
  payment_date?: string | null;
  note?: string | null;
  status?: string | null;
  cancel_reason?: string | null;
}

function toSalaryLineItems(raw: unknown): { label: string; amount: number }[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([label, amount]) => ({
    label,
    amount: Number(amount || 0),
  }));
}

/**
 * Loads institutional metadata lazily and prints a CR80 Front + Back Staff/Faculty ID card.
 */
export async function printStaffIdCardDocument(
  person: Omit<StaffIdCardData, "academicYear">,
  academicYear?: string
): Promise<void> {
  const [schoolInfo, { generateStaffIdCardHtml }] = await Promise.all([
    getCachedSchoolInfo(),
    import("@/lib/print"),
  ]);

  const resolvedYear =
    academicYear ||
    schoolInfo?.current_academic_year ||
    String(new Date().getFullYear());

  const html = generateStaffIdCardHtml(
    {
      ...person,
      academicYear: resolvedYear,
    },
    schoolInfo
  );
  printHtml(html, {
    title: `${person.roleType === "staff" ? "Staff" : "Faculty"} ID Card (CR80) — ${person.name}`,
  });
}

/**
 * Reprints a historical salary payslip via POST /api/finance/salary/slip (marking is_printed)
 * with graceful fallback to local row data when offline or non-finance roles view the profile.
 */
export async function reprintSalarySlipDocument(
  payment: StaffSalaryPaymentLike,
  staff: { name: string; designation?: string | null; phone?: string | null }
): Promise<void> {
  let slipData: SalarySlipData | null = null;

  try {
    const res = await fetch("/api/finance/salary/slip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ salary_id: payment.id }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        success?: boolean;
        data?: SalarySlipData;
      };
      if (json.success && json.data) {
        slipData = json.data;
      }
    }
  } catch {
    // Non-blocking fallback below ensures profile reprints remain reliable.
  }

  const [schoolInfo, accountantName, { generateSalarySlipHtml }] = await Promise.all([
    getCachedSchoolInfo(),
    getCachedAccountantName(),
    import("@/lib/print"),
  ]);
  const schoolWithSignatories = schoolInfo
    ? { ...schoolInfo, accountant_name: accountantName || undefined }
    : null;

  if (!slipData) {
    const allowances = toSalaryLineItems(payment.allowances);
    const deductions = toSalaryLineItems(payment.deductions);
    const basicSalary = Number(payment.basic_salary ?? payment.net_salary ?? 0);
    const grossSalary = Number(
      payment.gross_salary ??
        basicSalary + allowances.reduce((sum, item) => sum + item.amount, 0)
    );
    const netSalary = Number(payment.net_salary ?? 0);

    slipData = {
      school: {
        name: schoolInfo?.name || INSTITUTION_DEFAULTS.name,
        address: schoolInfo?.address || INSTITUTION_DEFAULTS.address,
        phone: sanitizeInstitutionalPhone(schoolInfo?.phone),
        logo_url: schoolInfo?.logo_url || undefined,
        email: schoolInfo?.email || undefined,
        established_year: schoolInfo?.established_year || undefined,
        website: schoolInfo?.website || undefined,
        principal_name: schoolInfo?.principal_name || undefined,
        accountant_name: accountantName || undefined,
      },
      slip_number: payment.slip_number,
      staff: {
        name: staff.name,
        designation: staff.designation || "Staff",
        phone: staff.phone || "",
      },
      month_name: getMonthName(payment.month) || String(payment.month),
      year: payment.year,
      basic_salary: basicSalary,
      allowances,
      deductions,
      gross_salary: grossSalary,
      net_salary: netSalary,
      payment_method: payment.payment_method || "cash",
      payment_date: payment.payment_date || "",
      note: payment.note || null,
      status: isPaymentVoid(payment) ? "cancelled" : "paid",
      cancel_reason: payment.cancel_reason || null,
      is_computer_generated: true,
    };
  } else if (schoolInfo) {
    slipData = {
      ...slipData,
      school: {
        ...slipData.school,
        name: schoolInfo.name || slipData.school.name || INSTITUTION_DEFAULTS.name,
        address: schoolInfo.address || slipData.school.address || INSTITUTION_DEFAULTS.address,
        phone: sanitizeInstitutionalPhone(schoolInfo.phone || slipData.school.phone),
        logo_url: schoolInfo.logo_url || slipData.school.logo_url,
        email: schoolInfo.email || slipData.school.email,
        established_year: schoolInfo.established_year || slipData.school.established_year,
        website: schoolInfo.website || slipData.school.website,
        principal_name: schoolInfo.principal_name || slipData.school.principal_name,
        accountant_name: accountantName || slipData.school.accountant_name,
      },
    };
  }

  const html = generateSalarySlipHtml(slipData, { school: schoolWithSignatories ?? undefined });
  printHtml(html, {
    title: `Salary Payslip — ${staff.name}`,
  });
}
