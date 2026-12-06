import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  devIndicators: {
    position: "bottom-right",
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "mucxebajvuqgjenzzesc.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
      {
        protocol: "https",
        hostname: "cdn.21st.dev",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "recharts",
      "radix-ui",
      "@supabase/supabase-js",
      "papaparse",
      "clsx",
      "tailwind-merge",
      "sonner",
      "framer-motion",
    ],
  },
  async headers() {
    const isDev = process.env.NODE_ENV !== "production";
    const devHmrDirective = isDev ? ` ${["'unsafe", "eval'"].join("-")}` : "";
    const scriptSrc = `'self'${devHmrDirective} 'unsafe-inline' https://challenges.cloudflare.com`;
    const rawSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    let connectSrc = "'self' https: https://challenges.cloudflare.com";
    if (rawSupabaseUrl) {
      try {
        const parsedUrl = new URL(rawSupabaseUrl);
        const wsProto = parsedUrl.protocol === "https:" ? "wss:" : "ws:";
        connectSrc = `'self' ${parsedUrl.origin} ${wsProto}//${parsedUrl.host} https://challenges.cloudflare.com`;
      } catch {
        connectSrc = "'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com";
      }
    }
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' blob: data: https:; font-src 'self' data: https://fonts.gstatic.com; frame-src 'self' https://challenges.cloudflare.com; connect-src ${connectSrc}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';`,
          },
        ],
      },
      {
        source: "/api/((?!portal/classes$).*)",
        headers: [
          { key: "Cache-Control", value: "no-store, private" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: '/finance/fees', destination: '/finance/fee-structure', permanent: false },
      { source: '/finance/dues', destination: '/finance/tuition/overdue', permanent: false },
      { source: '/finance/tuition', destination: '/finance/tuition/collect', permanent: false },
      { source: '/reports/finance', destination: '/finance/report/monthly', permanent: false },
      { source: '/marks/entry', destination: '/marks', permanent: false },
      { source: '/exam-configuration', destination: '/exams', permanent: false },
      { source: '/exam-configuration/components', destination: '/exams?tab=subjectConfig', permanent: false },
      { source: '/exam-configuration/grading', destination: '/exams?tab=grading', permanent: false },
      { source: '/exam-configuration/rules', destination: '/exams?tab=grading', permanent: false },
      { source: '/exam-configuration/subjects', destination: '/subjects', permanent: false },
      { source: '/attendance/report', destination: '/attendance?tab=report', permanent: false },
      { source: '/settings/school', destination: '/settings?tab=school', permanent: false },
      { source: '/exams/:examId', destination: '/exams', permanent: false },
      { source: '/finance/salary', destination: '/finance/payroll?type=teacher&view=pay', permanent: false },
      { source: '/finance/salary/pay', destination: '/finance/payroll?type=teacher&view=pay', permanent: false },
      { source: '/finance/salary/config', destination: '/finance/payroll?type=teacher&view=config', permanent: false },
      { source: '/finance/staff-salary', destination: '/finance/payroll?type=staff&view=pay', permanent: false },
      { source: '/finance/staff-salary/pay', destination: '/finance/payroll?type=staff&view=pay', permanent: false },
      { source: '/finance/staff-salary/config', destination: '/finance/payroll?type=staff&view=config', permanent: false },
      { source: '/finance/expense', destination: '/finance/ledger?type=expense', permanent: false },
      { source: '/finance/income', destination: '/finance/ledger?type=income', permanent: false },
    ];
  },
};

export default nextConfig;
