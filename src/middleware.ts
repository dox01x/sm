import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { canAccessRoute, type UserRole } from "@/lib/rbac";

// Dev-only escape hatch — must NEVER disable auth in production builds.
const AUTH_DISABLED =
  process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED === "true";

function redirectWithCookies(
  request: NextRequest,
  sessionResponse: NextResponse,
  targetPath: string
) {
  const redirectResponse = NextResponse.redirect(new URL(targetPath, request.url));
  sessionResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie.name, cookie.value);
  });
  return redirectResponse;
}

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/students",
  "/classes",
  "/subjects",
  "/exams",
  "/marks",
  "/results",
  "/finance",
  "/exam-configuration",
  "/reports",
  "/settings",
  "/attendance",
  "/administration",
  "/promotion",
];

export async function middleware(request: NextRequest) {
  try {
    const { supabaseResponse, user, supabase } = await updateSession(request);
    const pathname = request.nextUrl.pathname;

    // If auth is disabled, skip all checks
    if (AUTH_DISABLED) {
      return supabaseResponse;
    }

    // If Supabase isn't configured, skip
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      return supabaseResponse;
    }

    const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));

    // Unauthenticated user trying to access protected route → redirect to login
    if (!user && isProtected) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return redirectWithCookies(request, supabaseResponse, url.toString());
    }

    // Authenticated user on login or forgot-password page → redirect to dashboard
    if (user && (pathname === "/login" || pathname === "/forgot-password")) {
      return redirectWithCookies(request, supabaseResponse, "/dashboard");
    }

    // Root route "/" redirects to login (or dashboard if already authenticated)
    if (pathname === "/") {
      return redirectWithCookies(request, supabaseResponse, user ? "/dashboard" : "/login");
    }

    // Role-based route guard for protected sub-routes.
    // The role is ALWAYS resolved from the profiles table — user metadata and
    // cookies are client-controllable and must never grant page access.
    if (user && isProtected && pathname !== "/dashboard") {
      let role: UserRole | undefined;

      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();
        role = profile?.role as UserRole | undefined;
        if (role) {
          // Cache is informational only (never read for authorization).
          supabaseResponse.cookies.set("edu_user_role", role, {
            path: "/",
            httpOnly: true,
            sameSite: "lax",
            maxAge: 86400,
          });
        }
      } catch (err) {
        // Fail closed: a failed profile lookup must not bypass the route guard.
        console.error("Middleware profile lookup failed:", err);
      }

      if (role && !canAccessRoute(role, pathname)) {
        return redirectWithCookies(request, supabaseResponse, "/dashboard?access=denied");
      }
      if (!role) {
        console.error("Middleware: no role resolved for authenticated user", user.id);
        return redirectWithCookies(request, supabaseResponse, "/dashboard?access=denied");
      }
    }

    // Prevent caching of authenticated pages & add security headers
    supabaseResponse.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    supabaseResponse.headers.set("Pragma", "no-cache");
    supabaseResponse.headers.set("Expires", "0");
    supabaseResponse.headers.set("X-Frame-Options", "DENY");
    supabaseResponse.headers.set("X-Content-Type-Options", "nosniff");
    supabaseResponse.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

    return supabaseResponse;
  } catch (err) {
    console.error("Middleware auth error:", err);
    // For protected routes, fail closed — redirect to login instead of granting access.
    const pathname = request.nextUrl.pathname;
    const isProtected = PROTECTED_PREFIXES.some(
      (p) => pathname === p || pathname.startsWith(p + "/")
    );
    if (isProtected) {
      return NextResponse.redirect(new URL("/login?reason=session_expired", request.url));
    }
    // For public routes, allow through
    return NextResponse.next({ request });
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, robots.txt, sitemap.xml
     * - api (API routes — they handle their own auth)
     * - static files with extensions (svg, png, jpg, jpeg, gif, webp, ico, css, js, woff, woff2, map, json, txt)
     */
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|api|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|map|json|txt)$).*)",
  ],
};
