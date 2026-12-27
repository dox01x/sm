import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import {
  getBangladeshLocalDateString,
  getMonthName,
  isMissingRpcError,
  isPaymentVoid,
  roundCurrency,
  withFinanceLock,
} from "@/lib/finance-utils";
import { writeFinanceAuditLog } from "@/lib/finance-audit";

export const dynamic = "force-dynamic";

const cancelSalarySchema = z.object({
  payment_id: z.string().uuid(),
  is_staff: z.boolean().default(false),
  reason: z.string().trim().min(3, "A cancellation reason (at least 3 characters) is required").max(500),
});

export async function POST(req: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

    const parsed = cancelSalarySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Payment ID and cancellation reason are required",
        },
        { status: 400 }
      );
    }

    const { payment_id, is_staff, reason } = parsed.data;

    return await withFinanceLock(`salary_cancel:${is_staff ? "staff" : "teacher"}:${payment_id}`, async () => {
      const { data, error } = await supabase.rpc("cancel_salary_payment_atomic" as never, {
        p_payment_id: payment_id,
        p_is_staff: is_staff,
        p_reason: reason,
      } as never);

      if (!error && data) {
        return NextResponse.json({ success: true, data });
      }

      if (error && !isMissingRpcError(error)) {
        const isLockedClosing =
          error.code === "22023" &&
          typeof error.message === "string" &&
          error.message.toLowerCase().includes("locked");

        const status =
          error.code === "42501"
            ? 403
            : error.code === "P0002"
              ? 404
              : isLockedClosing
                ? 409
                : error.code === "22023"
                  ? 400
                  : 500;

        const message = isLockedClosing
          ? "Daily cash register for today is locked. Unlock it from Daily Cash Closing before cancelling a salary voucher."
          : error.code === "P0002"
            ? "Salary voucher not found or already cancelled."
            : sanitizeApiError(error, "Failed to cancel salary voucher");

        return NextResponse.json({ success: false, error: message }, { status });
      }

      // Fallback non-RPC path (e.g., unit/E2E mock test harness)
      const table = is_staff ? "staff_salary_payments" : "salary_payments";
      const { data: row, error: fetchErr } = await supabase
        .from(table)
        .select("id, slip_number, staff_id, month, year, net_salary, payment_method, status, cancel_reason")
        .eq("id", payment_id)
        .maybeSingle();

      if (fetchErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(fetchErr, "Failed to look up salary voucher") },
          { status: 500 }
        );
      }

      if (!row || isPaymentVoid(row)) {
        return NextResponse.json(
          { success: false, error: "Salary voucher not found or already cancelled." },
          { status: 404 }
        );
      }

      const nowIso = new Date().toISOString();
      const bdDate = getBangladeshLocalDateString();
      const amount = roundCurrency(Number(row.net_salary ?? 0));
      const monthName = getMonthName(row.month) || String(row.month);
      const paymentMethod = row.payment_method || "cash";

      const { error: updateErr } = await supabase
        .from(table)
        .update({
          status: "cancelled",
          cancel_reason: reason,
          cancelled_by: user.id,
          cancelled_at: nowIso,
        })
        .eq("id", payment_id);

      if (updateErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(updateErr, "Failed to cancel salary voucher") },
          { status: 500 }
        );
      }

      const reversalPayload = {
        category: "Salary Reversal",
        amount,
        description: `Cancelled salary slip ${row.slip_number} (${monthName} ${row.year}). Reason: ${reason}`,
        received_from: "Payroll Reversal",
        payment_method: paymentMethod,
        received_by: user.id,
        income_date: bdDate,
        academic_year: String(row.year),
        month: row.month,
        year: row.year,
        reference_type: is_staff ? "staff_salary_reversal" : "salary_reversal",
        reference_id: payment_id,
      };

      const { error: revErr } = await supabase.from("income_entries").insert(reversalPayload);
      if (revErr) {
        const isLockedClosing =
          revErr.code === "22023" &&
          typeof revErr.message === "string" &&
          revErr.message.toLowerCase().includes("locked");
        return NextResponse.json(
          {
            success: false,
            error: isLockedClosing
              ? "Daily cash register for today is locked. Unlock it from Daily Cash Closing before cancelling a salary voucher."
              : sanitizeApiError(revErr, "Failed to record salary reversal entry"),
          },
          { status: isLockedClosing ? 409 : 500 }
        );
      }

      await writeFinanceAuditLog(
        supabase,
        {
          actor_id: user.id,
          actor_name: user.email || "Staff",
          action: is_staff ? "CANCEL_STAFF_SALARY" : "CANCEL_TEACHER_SALARY",
          target_table: table,
          target_id: payment_id,
          details: {
            slip_number: row.slip_number,
            reversed_amount: amount,
            month: row.month,
            year: row.year,
            reason,
          },
        },
        "salary/cancel"
      );

      return NextResponse.json({
        success: true,
        data: {
          slip_number: row.slip_number,
          reversed_amount: amount,
          status: "cancelled",
        },
      });
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
