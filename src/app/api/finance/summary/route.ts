import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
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

    if (!monthStr || !yearStr || isNaN(parseInt(monthStr, 10)) || isNaN(parseInt(yearStr, 10))) {
      return NextResponse.json({ success: false, error: "Valid month and year are required" }, { status: 400 });
    }

    const month = parseInt(monthStr, 10);
    const year = parseInt(yearStr, 10);

    const summary: FinanceSummary = await getFinanceSummary(supabase, month, year);

    return NextResponse.json({ success: true, data: summary } as ApiResponse<FinanceSummary>);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
