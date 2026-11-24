import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NextRequest } from "next/server";
import { createFreshHarnessState, getHarnessState } from "./bootstrap";
import type {
  FaultConfig,
  MockAuthUser,
  MockCookieEntry,
  MockHarnessState,
  RpcHandler,
  TableRow,
} from "./mock-supabase";

export interface RequestOptions {
  method?: string;
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
  cookies?: Record<string, string>;
}

export function makeNextRequest(
  pathOrUrl: string,
  options: RequestOptions = {}
): NextRequest {
  const url = pathOrUrl.startsWith("http")
    ? pathOrUrl
    : `http://localhost:3000${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;

  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);

  if (options.cookies && Object.keys(options.cookies).length > 0) {
    const cookiePairs = Object.entries(options.cookies).map(
      ([k, v]) => `${k}=${v}`
    );
    const existing = headers.get("cookie");
    headers.set(
      "cookie",
      existing ? `${existing}; ${cookiePairs.join("; ")}` : cookiePairs.join("; ")
    );
  }

  let bodyStr: string | undefined;
  if (options.rawBody !== undefined) {
    bodyStr = options.rawBody;
  } else if (options.body !== undefined) {
    bodyStr = JSON.stringify(options.body);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
  }

  const init: { method: string; headers: Headers; body?: string } = {
    method,
    headers,
  };
  if (bodyStr !== undefined && method !== "GET" && method !== "HEAD") {
    init.body = bodyStr;
  }

  return new NextRequest(url, init);
}

export async function loadAppModule<T extends object>(relSrcPath: string): Promise<T> {
  const absPath = path.resolve(process.cwd(), relSrcPath);
  const mod = (await import(pathToFileURL(absPath).href)) as Record<string, unknown>;
  if (
    mod &&
    typeof mod.default === "object" &&
    mod.default !== null &&
    Object.keys(mod).every((k) => k === "default" || k === "module.exports")
  ) {
    return mod.default as T;
  }
  return mod as unknown as T;
}

export type ProxyHandler = (request: NextRequest) => Promise<Response> | Response;

export async function loadProxyOrMiddleware(): Promise<{
  kind: "proxy" | "middleware";
  handler: ProxyHandler;
}> {
  const proxyPath = path.resolve(process.cwd(), "src/proxy.ts");
  if (fs.existsSync(proxyPath)) {
    const mod = await loadAppModule<{ proxy?: ProxyHandler; default?: ProxyHandler }>(
      "src/proxy.ts"
    );
    const fn = mod.proxy ?? mod.default;
    if (typeof fn === "function") {
      return { kind: "proxy", handler: fn };
    }
  }

  const mwMod = await loadAppModule<{ middleware?: ProxyHandler; default?: ProxyHandler }>(
    "src/middleware.ts"
  );
  const mwFn = mwMod.middleware ?? mwMod.default;
  if (typeof mwFn !== "function") {
    throw new Error("Neither src/proxy.ts nor src/middleware.ts exports a handler function");
  }
  return { kind: "middleware", handler: mwFn };
}

export async function withMockFetch<T>(
  mockFn: typeof globalThis.fetch,
  fn: () => Promise<T>
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mockFn;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export async function withEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<T> | T
): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(overrides)) {
    prev[k] = process.env[k];
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  }
}

export async function withMockNow<T>(
  isoOrMs: string | number,
  fn: () => Promise<T> | T
): Promise<T> {
  const fixedMs = typeof isoOrMs === "number" ? isoOrMs : new Date(isoOrMs).getTime();
  const RealDate = globalThis.Date;

  class MockDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) {
        super(fixedMs);
      } else if (args.length === 1) {
        super(args[0] as string | number | Date);
      } else {
        super(
          args[0] as number,
          args[1] as number,
          (args[2] as number | undefined) ?? 1,
          (args[3] as number | undefined) ?? 0,
          (args[4] as number | undefined) ?? 0,
          (args[5] as number | undefined) ?? 0,
          (args[6] as number | undefined) ?? 0
        );
      }
    }

    static override now(): number {
      return fixedMs;
    }
  }

  globalThis.Date = MockDate as unknown as DateConstructor;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
  }
}

export interface ResetHarnessSeed {
  tables?: Record<string, TableRow[]>;
  user?: MockAuthUser | null;
  authUsers?: MockAuthUser[];
  cookies?: Record<string, string | MockCookieEntry>;
  headers?: Record<string, string>;
  rpcHandlers?: Record<string, RpcHandler>;
  sequences?: Record<string, number>;
  faults?: FaultConfig[];
}

export async function resetHarness(seed: ResetHarnessSeed = {}): Promise<MockHarnessState> {
  const fresh = createFreshHarnessState();
  if (seed.tables) {
    for (const [table, rows] of Object.entries(seed.tables)) {
      fresh.tables[table] = rows.map((r) => JSON.parse(JSON.stringify(r)) as TableRow);
    }
  }
  fresh.authUser = seed.user ? (JSON.parse(JSON.stringify(seed.user)) as MockAuthUser) : null;
  fresh.authUsers = seed.authUsers
    ? (JSON.parse(JSON.stringify(seed.authUsers)) as MockAuthUser[])
    : [];

  if (seed.cookies) {
    for (const [k, v] of Object.entries(seed.cookies)) {
      if (typeof v === "string") {
        fresh.cookies.set(k, { name: k, value: v });
      } else {
        fresh.cookies.set(k, v);
      }
    }
  }
  if (seed.headers) fresh.headers = { ...seed.headers };
  if (seed.rpcHandlers) fresh.rpcHandlers = { ...seed.rpcHandlers };
  if (seed.sequences) fresh.sequences = { ...seed.sequences };
  if (seed.faults) fresh.faults = [...seed.faults];

  const g = globalThis as unknown as { __e2eHarnessState?: MockHarnessState };
  g.__e2eHarnessState = fresh;

  try {
    const cacheMod = await loadAppModule<{ invalidateMasterCache?: () => void }>(
      "src/lib/cache/master-data-cache.ts"
    );
    cacheMod.invalidateMasterCache?.();
  } catch {
    // Ignore if master-data-cache is unavailable
  }

  return fresh;
}

export function setActiveActor(
  user: MockAuthUser | null,
  role?: string,
  assignments?: Array<{ class_id: string; section_id: string }>
): void {
  const state = getHarnessState();
  state.authUser = user;

  if (!user) return;
  if (!state.tables.profiles) state.tables.profiles = [];
  if (role) {
    const existingIdx = state.tables.profiles.findIndex((p) => p.id === user.id);
    const profileRow: TableRow = {
      id: user.id,
      role,
      full_name: (user.user_metadata?.full_name as string | undefined) ?? role,
      updated_at: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      state.tables.profiles[existingIdx] = profileRow;
    } else {
      state.tables.profiles.push(profileRow);
    }
  }

  if (assignments !== undefined) {
    if (!state.tables.class_teacher_assignments) {
      state.tables.class_teacher_assignments = [];
    }
    state.tables.class_teacher_assignments = state.tables.class_teacher_assignments.filter(
      (a) => a.user_id !== user.id
    );
    for (const a of assignments) {
      state.tables.class_teacher_assignments.push({
        id: crypto.randomUUID(),
        user_id: user.id,
        class_id: a.class_id,
        section_id: a.section_id,
      });
    }
  }
}

let ipCounter = 10;
export function nextUniqueTestIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter % 250 || 1}`;
}
