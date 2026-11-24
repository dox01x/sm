import { NextResponse } from 'next/server';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { ApiResponse, FinanceSummary } from '@/types/finance';
import { getFinanceSummary } from '@/features/finance/queries';

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const monthStr = searchParams.get('month');
    const yearStr = searchParams.get('year');

    const month = monthStr ? parseInt(monthStr, 10) : NaN;
    const year = yearStr ? parseInt(yearStr, 10) : NaN;

    if (isNaN(month) || month < 1 || month > 12 || isNaN(year) || year < 2000 || year > 2100) {
      return NextResponse.json({ success: false, error: "Valid month (1-12) and year are required" }, { status: 400 });
    }

    const summary: FinanceSummary = await getFinanceSummary(supabase, month, year);

    return NextResponse.json({ success: true, data: summary } as ApiResponse<FinanceSummary>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Internal server error") },
      { status: 500 }
    );
  }
}
