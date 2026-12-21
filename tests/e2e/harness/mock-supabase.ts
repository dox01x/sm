import { generateDocumentCode } from "../../../src/lib/document-codes";

export type TableRow = Record<string, unknown>;

export interface QueryLogEntry {
  table: string;
  op: "select" | "insert" | "upsert" | "update" | "delete";
  columns?: string;
  filters: Array<{ op: string; column: string; value: unknown }>;
}

export interface RpcLogEntry {
  fn: string;
  args: Record<string, unknown> | undefined;
}

export interface MockAuthUser {
  id: string;
  email?: string;
  created_at?: string;
  last_sign_in_at?: string | null;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

export interface MockPostgrestError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

export interface QueryResponse<T = unknown> {
  data: T | null;
  error: MockPostgrestError | null;
  count?: number | null;
}

export type RpcHandler = (
  args: Record<string, unknown> | undefined,
  state: MockHarnessState
) => Promise<QueryResponse<unknown>> | QueryResponse<unknown>;

export interface FaultConfig {
  table: string;
  op: "select" | "insert" | "upsert" | "update" | "delete";
  message: string;
  code?: string;
}

export interface MockCookieEntry {
  name: string;
  value: string;
  path?: string;
  httpOnly?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
  secure?: boolean;
  maxAge?: number;
  expires?: Date;
  domain?: string;
}

export interface MockHarnessState {
  tables: Record<string, TableRow[]>;
  authUser: MockAuthUser | null;
  authUsers: MockAuthUser[];
  cookies: Map<string, MockCookieEntry>;
  headers: Record<string, string>;
  rpcHandlers: Record<string, RpcHandler>;
  sequences: Record<string, number>;
  rateLimits: Record<string, { count: number; resetAt: number }>;
  queryLog: QueryLogEntry[];
  rpcLog: RpcLogEntry[];
  faults: FaultConfig[];
  revalidatedPaths: string[];
  revalidatedTags: string[];
  authGetUserCalls: number;
}

type FilterPredicate = (row: TableRow) => boolean;

const RELATION_FOREIGN_KEYS: Record<string, { table: string; fk: string }> = {
  classes: { table: "classes", fk: "class_id" },
  sections: { table: "sections", fk: "section_id" },
  subjects: { table: "subjects", fk: "subject_id" },
  exams: { table: "exams", fk: "exam_id" },
  students: { table: "students", fk: "student_id" },
  teachers: { table: "teachers", fk: "teacher_id" },
  staffs: { table: "staffs", fk: "staff_id" },
  rooms: { table: "rooms", fk: "room_id" },
};

function deepClone<T>(val: T): T {
  if (val === null || val === undefined || typeof val !== "object") {
    return val;
  }
  return JSON.parse(JSON.stringify(val)) as T;
}

function sqlLikeToRegex(pattern: string, caseInsensitive: boolean): RegExp {
  let regexStr = "^";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\" && i + 1 < pattern.length) {
      const next = pattern[i + 1];
      regexStr += next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      i++;
    } else if (ch === "%") {
      regexStr += ".*";
    } else if (ch === "_") {
      regexStr += ".";
    } else {
      regexStr += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  regexStr += "$";
  return new RegExp(regexStr, caseInsensitive ? "i" : "");
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function evaluateSingleCondition(
  row: TableRow,
  col: string,
  op: string,
  rawVal: unknown
): boolean {
  const cell = row[col];
  switch (op) {
    case "eq":
      return cell === rawVal || String(cell ?? "") === String(rawVal ?? "");
    case "neq":
      return cell !== rawVal && String(cell ?? "") !== String(rawVal ?? "");
    case "gt":
      return cell !== null && cell !== undefined && compareValues(cell, rawVal) > 0;
    case "gte":
      return cell !== null && cell !== undefined && compareValues(cell, rawVal) >= 0;
    case "lt":
      return cell !== null && cell !== undefined && compareValues(cell, rawVal) < 0;
    case "lte":
      return cell !== null && cell !== undefined && compareValues(cell, rawVal) <= 0;
    case "is":
      if (rawVal === null || rawVal === "null") return cell === null || cell === undefined;
      if (rawVal === true || rawVal === "true") return cell === true;
      if (rawVal === false || rawVal === "false") return cell === false;
      return cell === rawVal;
    case "in": {
      const list = Array.isArray(rawVal) ? rawVal : [];
      return list.some((item) => item === cell || String(item) === String(cell ?? ""));
    }
    case "ilike": {
      if (cell === null || cell === undefined) return false;
      const rx = sqlLikeToRegex(String(rawVal ?? ""), true);
      return rx.test(String(cell));
    }
    case "like": {
      if (cell === null || cell === undefined) return false;
      const rx = sqlLikeToRegex(String(rawVal ?? ""), false);
      return rx.test(String(cell));
    }
    default:
      return true;
  }
}

function parseOrExpression(expr: string): FilterPredicate {
  const parts = expr
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  return (row: TableRow) => {
    for (const part of parts) {
      const firstDot = part.indexOf(".");
      if (firstDot <= 0) continue;
      const rest = part.slice(firstDot + 1);
      const secondDot = rest.indexOf(".");
      if (secondDot <= 0) continue;

      const col = part.slice(0, firstDot);
      const op = rest.slice(0, secondDot);
      const rawStr = rest.slice(secondDot + 1);

      let parsedVal: unknown = rawStr;
      if (rawStr === "null") parsedVal = null;
      else if (rawStr === "true") parsedVal = true;
      else if (rawStr === "false") parsedVal = false;
      else if (op === "in" && rawStr.startsWith("(") && rawStr.endsWith(")")) {
        parsedVal = rawStr
          .slice(1, -1)
          .split(",")
          .map((v) => v.trim().replace(/^["']|["']$/g, ""));
      }

      if (evaluateSingleCondition(row, col, op, parsedVal)) {
        return true;
      }
    }
    return false;
  };
}

function parseRelationRequests(
  selectStr: string
): Array<{ propName: string; targetTable: string; fkCol: string; cols: string[] | null }> {
  const relations: Array<{
    propName: string;
    targetTable: string;
    fkCol: string;
    cols: string[] | null;
  }> = [];

  // Match patterns like: classes(id, name), teachers:invigilator_id(id, name), classes!fk_name(name)
  const rx = /([a-zA-Z0-9_]+)(?::([a-zA-Z0-9_]+)|!([a-zA-Z0-9_]+))?\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null = rx.exec(selectStr);
  while (match !== null) {
    const rawName = match[1];
    const colonAlias = match[2];
    const bangHint = match[3];
    const inner = match[4].trim();

    let targetTable = rawName;
    let propName = rawName;
    let fkCol = RELATION_FOREIGN_KEYS[rawName]?.fk ?? `${rawName.replace(/s$/, "")}_id`;

    if (colonAlias) {
      // Supabase syntax can be `alias:table(cols)` OR `table:fk_col(cols)`
      if (RELATION_FOREIGN_KEYS[colonAlias]) {
        propName = rawName;
        targetTable = colonAlias;
        fkCol = RELATION_FOREIGN_KEYS[colonAlias].fk;
      } else {
        propName = rawName;
        targetTable = rawName;
        fkCol = colonAlias;
      }
    } else if (bangHint) {
      const fkExtract = bangHint.match(/_([a-zA-Z0-9_]+_id)_fkey$/);
      if (fkExtract) {
        fkCol = fkExtract[1];
      }
    }

    if (RELATION_FOREIGN_KEYS[targetTable] || targetTable in RELATION_FOREIGN_KEYS) {
      const cols =
        inner === "*" || inner === ""
          ? null
          : inner
              .split(",")
              .map((c) => c.trim())
              .filter(Boolean);
      relations.push({ propName, targetTable, fkCol, cols });
    }
    match = rx.exec(selectStr);
  }

  return relations;
}

function stripRelationClauses(selectStr: string): string {
  return selectStr.replace(/[a-zA-Z0-9_]+(?:[:!][a-zA-Z0-9_]+)?\s*\([^)]*\)/g, "");
}

function projectRow(
  row: TableRow,
  selectStr: string | undefined,
  state: MockHarnessState
): TableRow {
  const cloned = deepClone(row);
  if (!selectStr || selectStr.trim() === "*") {
    return cloned;
  }

  const relations = parseRelationRequests(selectStr);
  const topLevelPart = stripRelationClauses(selectStr);
  const topCols = topLevelPart
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const includeAllTop = topCols.includes("*") || topCols.length === 0;
  const out: TableRow = includeAllTop ? cloned : {};

  if (!includeAllTop) {
    for (const col of topCols) {
      if (col in cloned) {
        out[col] = cloned[col];
      } else {
        out[col] = null;
      }
    }
  }

  for (const rel of relations) {
    const fkVal = row[rel.fkCol];
    const targetRows = state.tables[rel.targetTable] ?? [];
    const found =
      fkVal !== null && fkVal !== undefined
        ? targetRows.find((r) => r.id === fkVal) ?? null
        : null;
    if (!found) {
      out[rel.propName] = null;
    } else if (!rel.cols) {
      out[rel.propName] = deepClone(found);
    } else {
      const relObj: TableRow = {};
      for (const c of rel.cols) {
        relObj[c] = c in found ? deepClone(found[c]) : null;
      }
      out[rel.propName] = relObj;
    }
  }

  return out;
}

class MockQueryBuilder implements PromiseLike<QueryResponse<unknown>> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private selectColumns: string | undefined = "*";
  private selectCountMode: "exact" | null = null;
  private selectHeadOnly = false;
  private returnAfterWrite = false;
  private writePayload: TableRow | TableRow[] | null = null;
  private upsertOnConflict: string | undefined;
  private upsertIgnoreDuplicates = false;
  private predicates: FilterPredicate[] = [];
  private filterLog: Array<{ op: string; column: string; value: unknown }> = [];
  private orderClauses: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeBounds: { from: number; to: number } | null = null;
  private mode: "many" | "single" | "maybeSingle" = "many";

  constructor(
    private readonly state: MockHarnessState,
    private readonly table: string
  ) {}

  select(
    columns: string = "*",
    options?: { count?: "exact" | "planned" | "estimated"; head?: boolean }
  ): this {
    if (this.op === "insert" || this.op === "upsert" || this.op === "update" || this.op === "delete") {
      this.returnAfterWrite = true;
      this.selectColumns = columns;
      return this;
    }
    this.op = "select";
    this.selectColumns = columns;
    if (options?.count === "exact") this.selectCountMode = "exact";
    if (options?.head) this.selectHeadOnly = true;
    return this;
  }

  insert(payload: TableRow | TableRow[]): this {
    this.op = "insert";
    this.writePayload = payload;
    return this;
  }

  upsert(
    payload: TableRow | TableRow[],
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ): this {
    this.op = "upsert";
    this.writePayload = payload;
    this.upsertOnConflict = options?.onConflict;
    this.upsertIgnoreDuplicates = Boolean(options?.ignoreDuplicates);
    return this;
  }

  update(patch: TableRow): this {
    this.op = "update";
    this.writePayload = patch;
    return this;
  }

  delete(): this {
    this.op = "delete";
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filterLog.push({ op: "eq", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "eq", value));
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filterLog.push({ op: "neq", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "neq", value));
    return this;
  }

  gt(column: string, value: unknown): this {
    this.filterLog.push({ op: "gt", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "gt", value));
    return this;
  }

  gte(column: string, value: unknown): this {
    this.filterLog.push({ op: "gte", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "gte", value));
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filterLog.push({ op: "lt", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "lt", value));
    return this;
  }

  lte(column: string, value: unknown): this {
    this.filterLog.push({ op: "lte", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "lte", value));
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filterLog.push({ op: "in", column, value: values });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "in", values));
    return this;
  }

  is(column: string, value: unknown): this {
    this.filterLog.push({ op: "is", column, value });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "is", value));
    return this;
  }

  not(column: string, op: string, value: unknown): this {
    this.filterLog.push({ op: `not.${op}`, column, value });
    this.predicates.push((row) => !evaluateSingleCondition(row, column, op, value));
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.filterLog.push({ op: "ilike", column, value: pattern });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "ilike", pattern));
    return this;
  }

  like(column: string, pattern: string): this {
    this.filterLog.push({ op: "like", column, value: pattern });
    this.predicates.push((row) => evaluateSingleCondition(row, column, "like", pattern));
    return this;
  }

  match(criteria: Record<string, unknown>): this {
    for (const [col, val] of Object.entries(criteria)) {
      this.eq(col, val);
    }
    return this;
  }

  or(expression: string): this {
    this.filterLog.push({ op: "or", column: "_or", value: expression });
    this.predicates.push(parseOrExpression(expression));
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orderClauses.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number): this {
    this.rangeBounds = { from, to };
    return this;
  }

  single(): this {
    this.mode = "single";
    return this;
  }

  maybeSingle(): this {
    this.mode = "maybeSingle";
    return this;
  }

  then<TResult1 = QueryResponse<unknown>, TResult2 = never>(
    onfulfilled?: ((value: QueryResponse<unknown>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private getTableRows(): TableRow[] {
    if (!this.state.tables[this.table]) {
      this.state.tables[this.table] = [];
    }
    return this.state.tables[this.table];
  }

  private matchesFilters(row: TableRow): boolean {
    return this.predicates.every((fn) => fn(row));
  }

  private finalizeOutput(rows: TableRow[], totalCount?: number): QueryResponse<unknown> {
    const projected = rows.map((r) => projectRow(r, this.selectColumns, this.state));
    if (this.mode === "single") {
      if (projected.length === 0) {
        return {
          data: null,
          error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" },
        };
      }
      return { data: projected[0], error: null };
    }
    if (this.mode === "maybeSingle") {
      return { data: projected[0] ?? null, error: null };
    }
    if (this.selectHeadOnly) {
      return { data: null, error: null, count: totalCount ?? projected.length };
    }
    return {
      data: projected,
      error: null,
      ...(this.selectCountMode === "exact" ? { count: totalCount ?? projected.length } : {}),
    };
  }

  private async execute(): Promise<QueryResponse<unknown>> {
    // Yield a microtask so concurrent Promise.all requests realistically interleave
    await Promise.resolve();

    this.state.queryLog.push({
      table: this.table,
      op: this.op,
      columns: this.selectColumns,
      filters: [...this.filterLog],
    });

    const faultIdx = this.state.faults.findIndex(
      (f) => f.table === this.table && f.op === this.op
    );
    if (faultIdx >= 0) {
      const fault = this.state.faults[faultIdx];
      return { data: null, error: { message: fault.message, code: fault.code ?? "PGRST_ERR" } };
    }

    const tableRows = this.getTableRows();

    if (this.op === "select") {
      let matched = tableRows.filter((r) => this.matchesFilters(r));
      const totalCount = matched.length;

      if (this.orderClauses.length > 0) {
        matched = matched.slice().sort((a, b) => {
          for (const clause of this.orderClauses) {
            const cmp = compareValues(a[clause.column], b[clause.column]);
            if (cmp !== 0) return clause.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      if (this.rangeBounds) {
        matched = matched.slice(this.rangeBounds.from, this.rangeBounds.to + 1);
      }
      if (this.limitCount !== null) {
        matched = matched.slice(0, this.limitCount);
      }

      return this.finalizeOutput(matched, totalCount);
    }

    if (this.op === "insert") {
      const items = Array.isArray(this.writePayload)
        ? this.writePayload
        : this.writePayload
          ? [this.writePayload]
          : [];
      const inserted: TableRow[] = [];
      for (const rawItem of items) {
        const row: TableRow = deepClone(rawItem);
        if (!row.id) row.id = crypto.randomUUID();
        if (!row.created_at) row.created_at = new Date().toISOString();
        tableRows.push(row);
        inserted.push(row);
      }
      return this.returnAfterWrite ? this.finalizeOutput(inserted) : { data: null, error: null };
    }

    if (this.op === "upsert") {
      const items = Array.isArray(this.writePayload)
        ? this.writePayload
        : this.writePayload
          ? [this.writePayload]
          : [];
      const conflictCols = (this.upsertOnConflict || "id")
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const affected: TableRow[] = [];
      for (const rawItem of items) {
        const existingIdx = tableRows.findIndex((existing) =>
          conflictCols.every(
            (col) => existing[col] !== undefined && existing[col] === rawItem[col]
          )
        );

        if (existingIdx >= 0) {
          if (this.upsertIgnoreDuplicates) {
            continue;
          }
          const merged: TableRow = { ...tableRows[existingIdx], ...deepClone(rawItem) };
          tableRows[existingIdx] = merged;
          affected.push(merged);
        } else {
          const row: TableRow = deepClone(rawItem);
          if (!row.id) row.id = crypto.randomUUID();
          if (!row.created_at) row.created_at = new Date().toISOString();
          tableRows.push(row);
          affected.push(row);
        }
      }
      return this.returnAfterWrite ? this.finalizeOutput(affected) : { data: null, error: null };
    }

    if (this.op === "update") {
      const patch = deepClone((this.writePayload as TableRow) || {});
      const updated: TableRow[] = [];
      for (let i = 0; i < tableRows.length; i++) {
        if (this.matchesFilters(tableRows[i])) {
          tableRows[i] = { ...tableRows[i], ...patch };
          updated.push(tableRows[i]);
        }
      }
      return this.returnAfterWrite ? this.finalizeOutput(updated) : { data: null, error: null };
    }

    // delete
    const deleted: TableRow[] = [];
    const remaining: TableRow[] = [];
    for (const row of tableRows) {
      if (this.matchesFilters(row)) {
        deleted.push(row);
      } else {
        remaining.push(row);
      }
    }
    this.state.tables[this.table] = remaining;
    return this.returnAfterWrite ? this.finalizeOutput(deleted) : { data: null, error: null };
  }
}

function defaultVerifyDocumentBySerial(
  serial: string,
  state: MockHarnessState
): Record<string, unknown> {
  const schoolName =
    String((state.tables.school_info?.[0]?.name as string | undefined) || "Test School");

  const cert = (state.tables.issued_certificates ?? []).find(
    (c) => String(c.serial_number || "") === serial
  );
  if (cert) {
    const revoked = Boolean(cert.revoked_at) || cert.status === "revoked";
    return {
      valid: !revoked,
      revoked,
      serial_number: serial,
      document_type: cert.certificate_type || "TC",
      holder_name: cert.student_name || "Student",
      class_name: cert.class_name || null,
      academic_year: cert.academic_year || null,
      issued_at: cert.created_at || null,
      institution_name: schoolName,
    };
  }

  const payment = (state.tables.tuition_payments ?? []).find(
    (p) => String(p.receipt_number || "") === serial
  );
  if (payment) {
    const status = String(payment.status || "completed").toLowerCase();
    const revoked =
      status === "void" ||
      status === "voided" ||
      status === "refunded" ||
      Boolean(payment.void_reason);
    return {
      valid: !revoked,
      revoked,
      serial_number: serial,
      document_type: "tuition_receipt",
      holder_name: payment.student_name || "Student",
      class_name: payment.class_name || null,
      academic_year: payment.year ? String(payment.year) : null,
      issued_at: payment.payment_date || null,
      institution_name: schoolName,
    };
  }

  const salary = (state.tables.salary_payments ?? []).find(
    (s) => String(s.slip_number || "") === serial
  );
  if (salary) {
    return {
      valid: true,
      revoked: false,
      serial_number: serial,
      document_type: "salary_slip",
      holder_name: "Teacher",
      class_name: null,
      academic_year: salary.year ? String(salary.year) : null,
      issued_at: salary.payment_date || null,
      institution_name: schoolName,
    };
  }

  return { valid: false, revoked: false, serial_number: serial, institution_name: schoolName };
}

export function createMockSupabaseClient(state: MockHarnessState) {
  return {
    from(table: string) {
      return new MockQueryBuilder(state, table);
    },
    async rpc(fn: string, args?: Record<string, unknown>): Promise<QueryResponse<unknown>> {
      await Promise.resolve();
      state.rpcLog.push({ fn, args });

      if (state.rpcHandlers[fn]) {
        return state.rpcHandlers[fn](args, state);
      }

      if (fn === "next_document_number") {
        const prefix = String(args?.p_prefix || "DOC");
        const year = Number(args?.p_year || new Date().getFullYear());
        const key = `${prefix}-${year}`;
        const next = (state.sequences[key] ?? 0) + 1;
        state.sequences[key] = next;
        return { data: generateDocumentCode(prefix, { year, length: 8 }), error: null };
      }

      if (fn === "verify_document_by_serial") {
        const serial = String(args?.p_serial || "").trim();
        return { data: defaultVerifyDocumentBySerial(serial, state), error: null };
      }

      if (fn === "check_rate_limit") {
        const key = String(args?.p_key || "");
        const maxAttempts = Number(args?.p_max_attempts || 5);
        const windowSec = Math.max(1, Number(args?.p_window_seconds || 60));
        const now = Date.now();
        const cur = state.rateLimits[key];
        if (!cur || now >= cur.resetAt) {
          state.rateLimits[key] = { count: 1, resetAt: now + windowSec * 1000 };
          return {
            data: {
              allowed: true,
              count: 1,
              remaining: Math.max(0, maxAttempts - 1),
              retry_after: 0,
            },
            error: null,
          };
        }
        cur.count += 1;
        const allowed = cur.count <= maxAttempts;
        const retryAfter = allowed ? 0 : Math.max(1, Math.ceil((cur.resetAt - now) / 1000));
        return {
          data: {
            allowed,
            count: cur.count,
            remaining: Math.max(0, maxAttempts - cur.count),
            retry_after: retryAfter,
          },
          error: null,
        };
      }

      return { data: null, error: { message: `Unknown RPC: ${fn}` } };
    },
    auth: {
      async getUser() {
        await Promise.resolve();
        state.authGetUserCalls += 1;
        return { data: { user: state.authUser ? deepClone(state.authUser) : null }, error: null };
      },
      admin: {
        async listUsers(_opts?: { page?: number; perPage?: number }) {
          await Promise.resolve();
          return { data: { users: deepClone(state.authUsers) }, error: null };
        },
        async createUser(input: {
          email: string;
          password?: string;
          email_confirm?: boolean;
          user_metadata?: Record<string, unknown>;
        }) {
          await Promise.resolve();
          const duplicate = state.authUsers.find((u) => u.email === input.email);
          if (duplicate) {
            return { data: { user: null }, error: { message: "User already registered" } };
          }
          const created: MockAuthUser = {
            id: crypto.randomUUID(),
            email: input.email,
            created_at: new Date().toISOString(),
            last_sign_in_at: null,
            user_metadata: input.user_metadata || {},
          };
          state.authUsers.push(created);
          return { data: { user: deepClone(created) }, error: null };
        },
        async deleteUser(userId: string) {
          await Promise.resolve();
          const idx = state.authUsers.findIndex((u) => u.id === userId);
          if (idx < 0) {
            return { data: { user: null }, error: { message: "User not found" } };
          }
          state.authUsers.splice(idx, 1);
          // Cascade delete profiles and assignments like Postgres FK
          if (state.tables.profiles) {
            state.tables.profiles = state.tables.profiles.filter((p) => p.id !== userId);
          }
          if (state.tables.class_teacher_assignments) {
            state.tables.class_teacher_assignments = state.tables.class_teacher_assignments.filter(
              (a) => a.user_id !== userId
            );
          }
          return { data: { user: null }, error: null };
        },
      },
    },
  };
}
