import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { FEE_STRUCTURE_COLUMNS } from "@/lib/supabase/select-columns";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { ApiResponse, FeeStructure } from "@/types/finance";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { roundCurrency } from "@/lib/finance-utils";
import {
    feeStructureCreateSchema,
    feeStructureUpdateSchema,
    formatZodError,
} from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";

export async function GET(request: Request) {
    try {
        const auth = await requireRole(["super_admin", "admin", "accountant"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const className = searchParams.get("class_name");
        const academicYear = searchParams.get("academic_year");

        const { data, error } = await fetchAllPages<FeeStructure>((from, to) => {
            let query = supabase
                .from("fee_structure")
                .select(FEE_STRUCTURE_COLUMNS)
                .eq("is_active", true);

            if (className && className !== "all") query = query.eq("class_name", className);
            if (academicYear) query = query.eq("academic_year", academicYear);

            return query.order("class_name").order("fee_type").range(from, to) as unknown as PromiseLike<{
                data: FeeStructure[] | null;
                error: PostgrestError | null;
            }>;
        });
        if (error) throw error;

        return NextResponse.json({ success: true, data: data || [] } as ApiResponse<FeeStructure[]>);
    } catch (error: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(error, "Failed to load fee structures") },
            { status: 500 }
        );
    }
}

export async function POST(request: Request) {
    try {
        const auth = await requireRole(["super_admin", "admin", "accountant"]);
        if (auth instanceof NextResponse) return auth;
        const { user, supabase } = auth;

        let rawBody: unknown;
        try {
            rawBody = await request.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = feeStructureCreateSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { class_name, fee_type, amount, description, academic_year } = parsed.data;
        const parsedAmount = roundCurrency(amount);
        const normalizedFeeType = fee_type.toLowerCase().trim();

        const { data: existing } = await supabase
            .from("fee_structure")
            .select("id")
            .match({ class_name, fee_type: normalizedFeeType, academic_year })
            .maybeSingle();

        if (existing) {
            return NextResponse.json(
                {
                    success: false,
                    error:
                        "Fee structure for this class and fee type already exists for academic year " +
                        academic_year,
                },
                { status: 409 }
            );
        }

        const { data, error } = await supabase
            .from("fee_structure")
            .insert({
                class_name,
                fee_type: normalizedFeeType,
                amount: parsedAmount,
                description: description ? description.trim() : null,
                academic_year,
            })
            .select(FEE_STRUCTURE_COLUMNS)
            .single();

        if (error) throw error;

        try {
            await supabase.from("finance_audit_logs").insert({
                actor_id: user.id,
                actor_name: user.email || "Staff",
                action: "CREATE_FEE_STRUCTURE",
                target_table: "fee_structure",
                target_id: data.id,
                details: { class_name, fee_type: normalizedFeeType, amount: parsedAmount, academic_year },
            });
        } catch (err: unknown) {
            console.warn("[fee-structure] audit log warning:", err);
        }

        return NextResponse.json({ success: true, data } as ApiResponse<FeeStructure>);
    } catch (error: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(error, "Failed to create fee structure") },
            { status: 500 }
        );
    }
}

export async function PUT(request: Request) {
    try {
        const auth = await requireRole(["super_admin", "admin", "accountant"]);
        if (auth instanceof NextResponse) return auth;
        const { user, supabase } = auth;

        let rawBody: unknown;
        try {
            rawBody = await request.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = feeStructureUpdateSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { id, amount, description } = parsed.data;
        const parsedAmount = roundCurrency(amount);

        const { data: oldData, error: fetchError } = await supabase
            .from("fee_structure")
            .select("*")
            .eq("id", id)
            .maybeSingle();

        if (fetchError) throw fetchError;
        if (!oldData) {
            return NextResponse.json(
                { success: false, error: "Fee structure not found" },
                { status: 404 }
            );
        }

        const { data, error } = await supabase
            .from("fee_structure")
            .update({
                amount: parsedAmount,
                description: description !== undefined ? description?.trim() : undefined,
            })
            .eq("id", id)
            .select(FEE_STRUCTURE_COLUMNS)
            .single();

        if (error) throw error;

        try {
            await supabase.from("finance_audit_logs").insert({
                actor_id: user.id,
                actor_name: user.email || "Staff",
                action: "UPDATE_FEE_STRUCTURE",
                target_table: "fee_structure",
                target_id: id,
                details: {
                    old_amount: oldData?.amount,
                    new_amount: parsedAmount,
                    class_name: oldData?.class_name,
                    fee_type: oldData?.fee_type,
                },
            });
        } catch (err: unknown) {
            console.warn("[fee-structure] update audit warning:", err);
        }

        return NextResponse.json({ success: true, data } as ApiResponse<FeeStructure>);
    } catch (error: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(error, "Failed to update fee structure") },
            { status: 500 }
        );
    }
}

export async function DELETE(request: Request) {
    try {
        const auth = await requireRole(["super_admin", "admin", "accountant"]);
        if (auth instanceof NextResponse) return auth;
        const { user, supabase } = auth;

        const { searchParams } = new URL(request.url);
        const id = searchParams.get("id");

        if (!id || !isUuid(id)) {
            return NextResponse.json(
                { success: false, error: "Valid ID is required" },
                { status: 400 }
            );
        }

        const { data: oldData, error: fetchError } = await supabase
            .from("fee_structure")
            .select("*")
            .eq("id", id)
            .maybeSingle();

        if (fetchError) throw fetchError;
        if (!oldData) {
            return NextResponse.json(
                { success: false, error: "Fee structure not found" },
                { status: 404 }
            );
        }

        const { error } = await supabase.from("fee_structure").delete().eq("id", id);
        if (error) throw error;

        try {
            await supabase.from("finance_audit_logs").insert({
                actor_id: user.id,
                actor_name: user.email || "Staff",
                action: "DELETE_FEE_STRUCTURE",
                target_table: "fee_structure",
                target_id: id,
                details: {
                    class_name: oldData?.class_name,
                    fee_type: oldData?.fee_type,
                    amount: oldData?.amount,
                },
            });
        } catch (err: unknown) {
            console.warn("[fee-structure] delete audit warning:", err);
        }

        return NextResponse.json({
            success: true,
            message: "Fee structure deleted successfully",
        });
    } catch (error: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(error, "Failed to delete fee structure") },
            { status: 500 }
        );
    }
}
