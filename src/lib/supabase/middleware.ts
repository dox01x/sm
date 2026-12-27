import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { INTERNAL_AUTH_HEADER } from "@/lib/supabase/internal-auth-header";

export async function updateSession(request: NextRequest): Promise<{
    supabaseResponse: NextResponse;
    user: User | null;
    supabase: SupabaseClient<Database>;
}> {
    const sanitizedHeaders = new Headers(request.headers);
    sanitizedHeaders.delete(INTERNAL_AUTH_HEADER);

    let supabaseResponse = NextResponse.next({
        request: { headers: sanitizedHeaders },
    });

    const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const envAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if ((!envUrl || !envAnonKey) && process.env.NODE_ENV === "production") {
        throw new Error(
            "Critical Security Configuration Error: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required in production."
        );
    }

    const supabaseUrl = envUrl || "https://placeholder.supabase.co";
    const supabaseAnonKey = envAnonKey || "placeholder-anon-key";

    const supabase = createServerClient<Database>(
        supabaseUrl,
        supabaseAnonKey,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
                    const nextHeaders = new Headers(request.headers);
                    nextHeaders.delete(INTERNAL_AUTH_HEADER);
                    supabaseResponse = NextResponse.next({
                        request: { headers: nextHeaders },
                    });
                    cookiesToSet.forEach(({ name, value, options }) => {
                        supabaseResponse.cookies.set(name, value, options);
                    });
                },
            },
        }
    );

    let user: User | null = null;
    try {
        const { data } = await supabase.auth.getUser();
        user = data.user;
    } catch {
        user = null;
    }

    return { supabaseResponse, user, supabase };
}

