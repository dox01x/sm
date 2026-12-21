import { createRequire } from "node:module";
import path from "node:path";

if (!process.env.NODE_ENV) {
  (process.env as Record<string, string | undefined>).NODE_ENV = "test";
}
import {
  createMockSupabaseClient,
  type MockCookieEntry,
  type MockHarnessState,
} from "./mock-supabase";

export function createFreshHarnessState(): MockHarnessState {
  return {
    tables: {},
    authUser: null,
    authUsers: [],
    cookies: new Map<string, MockCookieEntry>(),
    headers: {},
    rpcHandlers: {},
    sequences: {},
    rateLimits: {},
    queryLog: [],
    rpcLog: [],
    faults: [],
    revalidatedPaths: [],
    revalidatedTags: [],
    authGetUserCalls: 0,
  };
}

interface GlobalWithE2E {
  __e2eHarnessInstalled?: boolean;
  __e2eHarnessState?: MockHarnessState;
}

const g = globalThis as unknown as GlobalWithE2E;

export function getHarnessState(): MockHarnessState {
  if (!g.__e2eHarnessState) {
    g.__e2eHarnessState = createFreshHarnessState();
  }
  return g.__e2eHarnessState;
}

interface NodeModuleStatic {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
}

function applyOfflineEnvDefaults(): void {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://offline-e2e.supabase.co";
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "offline-e2e-anon-key";
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "offline-e2e-service-role-key";
  }
  if (!process.env.PORTAL_SESSION_SECRET) {
    process.env.PORTAL_SESSION_SECRET = "offline-e2e-portal-session-secret-key";
  }
}

export function installE2EBootstrap(): void {
  applyOfflineEnvDefaults();
  getHarnessState();

  if (g.__e2eHarnessInstalled) {
    return;
  }

  const req = createRequire(path.join(process.cwd(), "package.json"));
  const ModuleObj = req("node:module") as NodeModuleStatic;
  const originalLoad = ModuleObj._load;

  ModuleObj._load = function patchedLoad(
    request: string,
    parent: unknown,
    isMain: boolean
  ): unknown {
    if (request === "next/headers") {
      return {
        cookies: async () => {
          const state = getHarnessState();
          return {
            getAll() {
              return Array.from(state.cookies.values());
            },
            get(name: string) {
              return state.cookies.get(name);
            },
            set(
              nameOrObj: string | MockCookieEntry,
              value?: string,
              options?: Partial<MockCookieEntry>
            ) {
              if (typeof nameOrObj === "string") {
                state.cookies.set(nameOrObj, {
                  name: nameOrObj,
                  value: value ?? "",
                  ...options,
                });
              } else {
                state.cookies.set(nameOrObj.name, nameOrObj);
              }
            },
            delete(name: string) {
              state.cookies.delete(name);
            },
            has(name: string) {
              return state.cookies.has(name);
            },
          };
        },
        headers: async () => {
          const state = getHarnessState();
          return new Headers(state.headers);
        },
      };
    }

    if (request === "next/cache") {
      return {
        revalidatePath: (targetPath: string) => {
          getHarnessState().revalidatedPaths.push(targetPath);
        },
        revalidateTag: (tag: string) => {
          getHarnessState().revalidatedTags.push(tag);
        },
        unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
      };
    }

    if (request === "@supabase/ssr") {
      return {
        createServerClient: () => createMockSupabaseClient(getHarnessState()),
        createBrowserClient: () => createMockSupabaseClient(getHarnessState()),
      };
    }

    if (request === "@supabase/supabase-js") {
      return {
        createClient: () => createMockSupabaseClient(getHarnessState()),
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  g.__e2eHarnessInstalled = true;
}

installE2EBootstrap();
