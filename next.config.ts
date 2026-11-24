import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  devIndicators: {
    position: "bottom-right",
  },
  images: {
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
    const scriptSrc = `'self'${devHmrDirective} 'unsafe-inline'`;
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; font-src 'self' data:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none';`,
          },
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
      { source: '/finance/salary', destination: '/finance/salary/pay', permanent: false },
      { source: '/finance/staff-salary', destination: '/finance/staff-salary/pay', permanent: false },
    ];
  },
};

export default nextConfig;
