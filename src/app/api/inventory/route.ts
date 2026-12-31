import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getDhakaDateString } from "@/lib/date-utils";

export const dynamic = "force-dynamic";

const itemSchema = z.object({
  entity: z.literal("item"),
  sku: z.string().trim().max(50).optional().nullable(),
  name: z.string().trim().min(1).max(160),
  category: z.enum(["books", "uniforms", "stationery", "furniture", "electronics", "other"]).default("books"),
  unit: z.string().trim().max(30).default("pcs"),
  quantity_in_stock: z.number().int().min(0).default(0),
  reorder_level: z.number().int().min(0).default(5),
  unit_price: z.number().min(0).default(0),
  location: z.string().trim().max(100).optional().default(""),
});

const txSchema = z.object({
  entity: z.literal("transaction"),
  item_id: z.string().uuid(),
  transaction_type: z.enum(["stock_in", "stock_out", "adjustment"]),
  quantity: z.number().int().min(1).max(100000),
  unit_price: z.number().min(0).default(0),
  recipient_name: z.string().trim().max(150).optional().default(""),
  reference_note: z.string().trim().max(300).optional().default(""),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET() {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;

    const db = auth.supabase as unknown as DynamicDb;
    const [itemsRes, txRes] = await Promise.all([
      db.from("inventory_items").select("*").order("category").order("name"),
      db
        .from("inventory_transactions")
        .select("*, inventory_items(name, unit, category)")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    const firstErr = itemsRes.error || txRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to load inventory") },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      items: itemsRes.data ?? [],
      transactions: txRes.data ?? [],
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load inventory") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;

    const raw = await request.json().catch(() => null);
    const db = auth.supabase as unknown as DynamicDb;

    if (raw?.entity === "item") {
      const parsed = itemSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid item details" },
          { status: 400 }
        );
      }
      const { entity: _e, ...fields } = parsed.data;
      void _e;
      const { data, error } = await db
        .from("inventory_items")
        .insert({ ...fields, sku: fields.sku || null })
        .select("*")
        .single();
      if (error) {
        const msg =
          error.code === "23505"
            ? "An item with this SKU already exists"
            : sanitizeApiError(error, "Failed to add inventory item");
        return NextResponse.json({ success: false, error: msg }, { status: error.code === "23505" ? 409 : 500 });
      }
      return NextResponse.json({ success: true, item: data }, { status: 201 });
    }

    if (raw?.entity === "transaction") {
      const parsed = txSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid stock transaction" },
          { status: 400 }
        );
      }
      const d = parsed.data;
      const { data: item } = await db
        .from("inventory_items")
        .select("id, quantity_in_stock, name")
        .eq("id", d.item_id)
        .maybeSingle();

      if (!item) {
        return NextResponse.json({ success: false, error: "Inventory item not found" }, { status: 404 });
      }

      const currentQty = Number(item.quantity_in_stock || 0);
      if (d.transaction_type === "stock_out" && d.quantity > currentQty) {
        return NextResponse.json(
          { success: false, error: `Insufficient stock for ${item.name}. Available: ${currentQty}` },
          { status: 400 }
        );
      }

      const nextQty =
        d.transaction_type === "stock_in"
          ? currentQty + d.quantity
          : d.transaction_type === "stock_out"
            ? currentQty - d.quantity
            : d.quantity;

      const { data: tx, error: txErr } = await db
        .from("inventory_transactions")
        .insert({
          item_id: d.item_id,
          transaction_type: d.transaction_type,
          quantity: d.quantity,
          unit_price: d.unit_price,
          recipient_name: d.recipient_name,
          reference_note: d.reference_note,
          transaction_date: getDhakaDateString(),
          recorded_by: auth.synthetic ? null : auth.user.id,
        })
        .select("*")
        .single();

      if (txErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(txErr, "Failed to record transaction") },
          { status: 500 }
        );
      }

      await db
        .from("inventory_items")
        .update({ quantity_in_stock: nextQty, updated_at: new Date().toISOString() })
        .eq("id", d.item_id);

      return NextResponse.json({ success: true, transaction: tx, new_stock: nextQty }, { status: 201 });
    }

    return NextResponse.json({ success: false, error: "Unsupported entity" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Inventory operation failed") },
      { status: 500 }
    );
  }
}
