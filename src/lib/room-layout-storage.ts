import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  resolveRoomColumns,
  resolveRoomRows,
  type DoorPosition,
  type RoomCapacity,
} from "@/lib/exam-seat-utils";

const ROOM_LAYOUT_STORAGE_KEY = "room_layout_prefs_v1";

export interface RoomLayoutPref {
  columns_count?: number;
  rows_count?: number;
  door_position?: DoorPosition;
}

export interface RoomWithLayout extends RoomCapacity {
  tables_count: number;
  seats_per_table: number;
  columns_count: number;
  rows_count: number;
  door_position: DoorPosition;
}

type BrowserSupabase = SupabaseClient<Database>;

const VALID_DOORS: DoorPosition[] = [
  "front_left",
  "front_right",
  "back_left",
  "back_right",
];

function sanitizeDoorPosition(val: unknown): DoorPosition {
  return VALID_DOORS.includes(val as DoorPosition)
    ? (val as DoorPosition)
    : "front_left";
}

function sanitizeColumnsCount(val: unknown, tablesCount: number): number {
  const num = Number(val);
  if (Number.isFinite(num) && num >= 1 && num <= 12) {
    return Math.floor(num);
  }
  return resolveRoomColumns({ tables_count: tablesCount });
}

function sanitizeRowsCount(
  val: unknown,
  tablesCount: number,
  columnsCount: number
): number {
  const minRows = resolveRoomRows(tablesCount, columnsCount);
  const num = Number(val);
  if (Number.isFinite(num) && num >= minRows && num <= 50) {
    return Math.floor(num);
  }
  return minRows;
}

export function readCachedRoomLayouts(): Record<string, RoomLayoutPref> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(ROOM_LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, RoomLayoutPref>;
  } catch {
    return {};
  }
}

export function writeCachedRoomLayout(
  roomId: string,
  layout: RoomLayoutPref
): void {
  if (typeof window === "undefined" || !roomId) return;
  try {
    const existing = readCachedRoomLayouts();
    const prev = existing[roomId] || {};
    existing[roomId] = {
      columns_count:
        layout.columns_count !== undefined
          ? layout.columns_count
          : prev.columns_count,
      rows_count:
        layout.rows_count !== undefined ? layout.rows_count : prev.rows_count,
      door_position:
        layout.door_position !== undefined
          ? layout.door_position
          : prev.door_position,
    };
    window.localStorage.setItem(ROOM_LAYOUT_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore localStorage quota/privacy errors
  }
}

export function isMissingLayoutColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const errObj = error as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
  const code = String(errObj.code ?? "");
  const combined = `${String(errObj.message ?? "")} ${String(errObj.details ?? "")} ${String(errObj.hint ?? "")}`.toLowerCase();
  if (code === "42703" || code === "PGRST204") {
    return combined.includes("columns_count") || combined.includes("door_position") || code === "PGRST204";
  }
  return (
    (combined.includes("columns_count") || combined.includes("door_position")) &&
    (combined.includes("does not exist") ||
      combined.includes("schema cache") ||
      combined.includes("could not find"))
  );
}

let dbLayoutColumnsSupported: boolean | null = null;

/**
 * Fetches rooms ordered by `order_index`, reading `columns_count` and `door_position`
 * from DB when present and merging `localStorage` fallback preferences.
 * Uses `select("*")` on the small `rooms` lookup table so pre-migration databases
 * without `columns_count`/`door_position` never emit PostgREST HTTP 400 errors.
 */
export async function fetchRoomsWithLayout(
  supabase: BrowserSupabase
): Promise<RoomWithLayout[]> {
  const cached = readCachedRoomLayouts();

  const res = await supabase
    .from("rooms")
    .select("*")
    .order("order_index", { ascending: true });

  if (res.error) throw res.error;

  const rows = (res.data || []) as Array<{
    id: string;
    name: string;
    capacity: number;
    tables_count: number | null;
    seats_per_table: number | null;
    columns_count?: number | null;
    door_position?: string | null;
    order_index: number | null;
  }>;

  if (rows.length > 0) {
    dbLayoutColumnsSupported =
      Object.prototype.hasOwnProperty.call(rows[0], "columns_count") &&
      Object.prototype.hasOwnProperty.call(rows[0], "door_position");
  }

  return rows.map((row) => {
    const tables = Number(row.tables_count) || 0;
    const seats = Math.max(1, Number(row.seats_per_table) || 2);
    const capacity = tables > 0 ? tables * seats : Number(row.capacity) || 0;
    const pref = cached[row.id];

    const columnsCount =
      row.columns_count != null
        ? sanitizeColumnsCount(row.columns_count, tables)
        : pref?.columns_count != null
          ? sanitizeColumnsCount(pref.columns_count, tables)
          : resolveRoomColumns({ tables_count: tables });

    const rowsCount = sanitizeRowsCount(pref?.rows_count, tables, columnsCount);

    const doorPosition =
      row.door_position != null
        ? sanitizeDoorPosition(row.door_position)
        : sanitizeDoorPosition(pref?.door_position);

    return {
      id: row.id,
      name: row.name,
      capacity,
      tables_count: tables,
      seats_per_table: seats,
      columns_count: columnsCount,
      rows_count: rowsCount,
      door_position: doorPosition,
      order_index: row.order_index ?? 0,
    };
  });
}

/**
 * Persists a room's bench layout (`columns_count`, `rows_count`, `tables_count`, `door_position`)
 * to Supabase and mirrors layout preferences in `localStorage`.
 */
export async function saveRoomLayout(
  supabase: BrowserSupabase,
  roomId: string,
  layout: {
    columns_count: number;
    rows_count?: number;
    tables_count?: number;
    seats_per_table?: number;
    door_position?: DoorPosition;
  }
): Promise<{ persistedToDb: boolean }> {
  const cleanCols = sanitizeColumnsCount(layout.columns_count, layout.tables_count ?? 1);
  const cleanTables =
    layout.tables_count !== undefined && Number.isFinite(layout.tables_count) && layout.tables_count >= 1
      ? Math.floor(layout.tables_count)
      : undefined;
  const cleanRows =
    layout.rows_count !== undefined
      ? sanitizeRowsCount(layout.rows_count, cleanTables ?? 1, cleanCols)
      : undefined;
  const cleanDoor =
    layout.door_position !== undefined
      ? sanitizeDoorPosition(layout.door_position)
      : undefined;

  writeCachedRoomLayout(roomId, {
    columns_count: cleanCols,
    rows_count: cleanRows,
    door_position: cleanDoor,
  });

  if (dbLayoutColumnsSupported === false) {
    if (cleanTables !== undefined) {
      const seats = Math.max(1, Math.floor(layout.seats_per_table || 2));
      const { error: fallbackErr } = await supabase
        .from("rooms")
        .update({
          tables_count: cleanTables,
          capacity: cleanTables * seats,
        })
        .eq("id", roomId);
      if (fallbackErr) throw fallbackErr;
    }
    return { persistedToDb: false };
  }

  const dbPayload: Record<string, unknown> = {
    columns_count: cleanCols,
  };
  if (cleanDoor !== undefined) {
    dbPayload.door_position = cleanDoor;
  }
  if (cleanTables !== undefined) {
    const seats = Math.max(1, Math.floor(layout.seats_per_table || 2));
    dbPayload.tables_count = cleanTables;
    dbPayload.capacity = cleanTables * seats;
  }

  const { error } = await supabase
    .from("rooms")
    .update(dbPayload)
    .eq("id", roomId);

  if (!error) {
    dbLayoutColumnsSupported = true;
    return { persistedToDb: true };
  }

  if (isMissingLayoutColumnError(error)) {
    dbLayoutColumnsSupported = false;
    if (cleanTables !== undefined) {
      const seats = Math.max(1, Math.floor(layout.seats_per_table || 2));
      const { error: fallbackErr } = await supabase
        .from("rooms")
        .update({
          tables_count: cleanTables,
          capacity: cleanTables * seats,
        })
        .eq("id", roomId);
      if (fallbackErr) throw fallbackErr;
    }
    return { persistedToDb: false };
  }

  throw error;
}
