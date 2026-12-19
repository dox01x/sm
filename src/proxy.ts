import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isDevAuthDisabled } from "@/lib/api-auth";
import { canAccessRoute, type UserRole } from "@/lib/rbac";

function redirectWithCookies(
  request: NextRequest,
  sessionResponse: NextResponse,
  targetPath: string
) {
  const redirectResponse = NextResponse.redirect(new URL(targetPath, request.url));
  sessionResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set({
      name: cookie.name,
      value: cookie.value,
      path: cookie.path ?? "/",
      domain: cookie.domain,
      maxAge: cookie.maxAge,
      expires: cookie.expires,
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
    });
  });
  return redirectResponse;
}

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/students",
  "/teachers",
  "/classes",
  "/subjects",
  "/exams",
  "/marks",
  "/results",
  "/finance",
  "/reports",
  "/settings",
  "/attendance",
  "/administration",
  "/promotion",
];

function isPublicNonStaffPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/admission" ||
    pathname.startsWith("/admission/") ||
    pathname === "/notices" ||
    pathname.startsWith("/notices/") ||
    pathname === "/portal" ||
    pathname.startsWith("/portal/") ||
    pathname === "/verify" ||
    pathname.startsWith("/verify/")
  );
}

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-") && Boolean(cookie.value));
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  try {
    // Public landing page, student portal routes, and document verification routes
    // do not require a Supabase staff session — skip updateSession/auth.getUser().
    if (
      isPublicNonStaffPath(pathname) ||
      (pathname === "/login" && !hasSupabaseAuthCookie(request))
    ) {
      const response = NextResponse.next({ request });
      response.headers.set("X-Frame-Options", "DENY");
      response.headers.set("X-Content-Type-Options", "nosniff");
      response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      return response;
    }

    // Fail closed in production if Supabase environment variables are missing.
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      if (process.env.NODE_ENV === "production") {
        console.error(
          "Critical Security Configuration Error: Supabase environment variables are missing in production."
        );
        return NextResponse.json(
          { error: "Authentication service is misconfigured." },
          { status: 503 }
        );
      }
      return NextResponse.next({ request });
    }

    const { supabaseResponse, user, supabase } = await updateSession(request);

    // If auth is disabled (dev-only), skip all checks
    if (isDevAuthDisabled()) {
      return supabaseResponse;
    }

    const isProtected = PROTECTED_PREFIXES.some(
      (p) => pathname === p || pathname.startsWith(p + "/")
    );

    // Unauthenticated user trying to access protected route -> redirect to login
    if (!user && isProtected) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return redirectWithCookies(request, supabaseResponse, url.toString());
    }

    // Allow authenticated users on /reset-password (e.g., password recovery / password change flow)
    if (pathname === "/reset-password") {
      supabaseResponse.headers.set(
        "Cache-Control",
        "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
      );
      supabaseResponse.headers.set("X-Frame-Options", "DENY");
      supabaseResponse.headers.set("X-Content-Type-Options", "nosniff");
      supabaseResponse.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      return supabaseResponse;
    }

    // Authenticated user on login or forgot-password page -> redirect to dashboard
    // ONLY when they have a valid role with dashboard access AND are not being shown
    // an explicit access/role/session reason banner (prevents ERR_TOO_MANY_REDIRECTS loops).
    if (user && (pathname === "/login" || pathname === "/forgot-password")) {
      const reason = request.nextUrl.searchParams.get("reason");
      const isReasonBanner =
        pathname === "/login" &&
        (reason === "no_role" || reason === "access_denied" || reason === "session_expired");

      if (!isReasonBanner) {
        try {
          const { data: profile } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .maybeSingle();
          const loginRole = profile?.role as UserRole | undefined;
          if (loginRole && canAccessRoute(loginRole, "/dashboard")) {
            return redirectWithCookies(request, supabaseResponse, "/dashboard");
          }
        } catch (err) {
          console.error("Proxy login redirect role lookup failed:", err);
        }
      }
    }

    // Role-based route guard for ALL protected routes (including /dashboard).
    // The role is ALWAYS resolved from the profiles table — user metadata and
    // cookies are client-controllable and must never grant page access.
    if (user && isProtected) {
      let role: UserRole | undefined;

      try {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();
        if (profileError) {
          console.error("Proxy profile lookup error:", profileError);
        }
        role = profile?.role as UserRole | undefined;
        if (role) {
          // Cache is informational only (never read for authorization).
          supabaseResponse.cookies.set("edu_user_role", role, {
            path: "/",
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 86400,
          });
        }
      } catch (err) {
        // Fail closed: a failed profile lookup must not bypass the route guard.
        console.error("Proxy profile lookup failed:", err);
      }

      if (!role) {
        console.error("Proxy: no role resolved for authenticated user", user.id);
        return redirectWithCookies(request, supabaseResponse, "/login?reason=no_role");
      }

      if (!canAccessRoute(role, pathname)) {
        const deniedTarget =
          pathname === "/dashboard" ? "/login?reason=access_denied" : "/dashboard?access=denied";
        return redirectWithCookies(request, supabaseResponse, deniedTarget);
      }
    }

    // Prevent caching of authenticated pages & add security headers
    supabaseResponse.headers.set(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
    );
    supabaseResponse.headers.set("Pragma", "no-cache");
    supabaseResponse.headers.set("Expires", "0");
    supabaseResponse.headers.set("X-Frame-Options", "DENY");
    supabaseResponse.headers.set("X-Content-Type-Options", "nosniff");
    supabaseResponse.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

    return supabaseResponse;
  } catch (err) {
    console.error("Proxy auth error:", err);
    // For protected routes, fail closed — redirect to login instead of granting access.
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

export default proxy;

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
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|robots.txt|sitemap.xml|api|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|map|json|txt)$).*)",
  ],
};
