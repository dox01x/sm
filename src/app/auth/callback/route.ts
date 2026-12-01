import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
    "signup",
    "invite",
    "magiclink",
    "recovery",
    "email_change",
    "email",
]);

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url);
    const code = searchParams.get("code");
    const tokenHash = searchParams.get("token_hash");
    const rawType = searchParams.get("type");
    const rawNext = searchParams.get("next") ?? "/dashboard";

    // Prevent open redirect: only allow safe relative paths
    const next = rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\")
        ? rawNext
        : "/dashboard";

    if (code) {
        try {
            const supabase = await createServerSupabaseClient();
            const { error } = await supabase.auth.exchangeCodeForSession(code);
            if (!error) {
                return NextResponse.redirect(`${origin}${next}`);
            }
            console.error("[Auth Callback] exchangeCodeForSession error:", error.message);
        } catch (err: unknown) {
            console.error("[Auth Callback] Unexpected error:", err);
        }
    } else if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
        try {
            const supabase = await createServerSupabaseClient();
            const { error } = await supabase.auth.verifyOtp({
                type: rawType as EmailOtpType,
                token_hash: tokenHash,
            });
            if (!error) {
                return NextResponse.redirect(`${origin}${next}`);
            }
            console.error("[Auth Callback] verifyOtp error:", error.message);
        } catch (err: unknown) {
            console.error("[Auth Callback] Unexpected verifyOtp error:", err);
        }
    }

    return NextResponse.redirect(`${origin}/login?error=auth`);
}
