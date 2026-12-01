import type { Metadata, Viewport } from "next";
import { Google_Sans } from "next/font/google";
import "@/styles/globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { MotionProvider } from "@/components/motion";
import { Toaster } from "@/components/ui/sonner";

const googleSans = Google_Sans({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["GRAD"],
  variable: "--font-app-sans",
  display: "swap",
  adjustFontFallback: false,
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F9F9F8" },
    { media: "(prefers-color-scheme: dark)", color: "#111214" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: {
    default: "School Management",
    template: "%s — School Management",
  },
  description:
    "Institutional management and ERP platform for academic examinations, marks tabulation, student records, staff payroll, attendance, and fee finance.",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico" },
    ],
    apple: "/icons/icon.svg",
  },
  robots: { index: false, follow: false },
  openGraph: {
    title: "School Management",
    description:
      "Complete school management and ERP platform for academic administration, exams, attendance, and finance.",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: "School Management",
    description:
      "Complete school management and ERP platform for academic administration, exams, attendance, and finance.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={googleSans.variable}
    >
      <body
        className="font-sans antialiased"
        suppressHydrationWarning
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md focus:text-sm focus:font-medium focus:ring-2 focus:ring-primary"
        >
          Skip to main content
        </a>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <QueryProvider>
            <MotionProvider>
              {children}
              <Toaster position="bottom-right" richColors={false} />
            </MotionProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
