import type { Metadata, Viewport } from "next";
import { Google_Sans, Newsreader } from "next/font/google";
import "@/styles/globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { SiteAppearanceSync } from "@/components/providers/site-appearance-sync";
import { Toaster } from "@/components/ui/sonner";
import { GlobalPrintPreviewHost } from "@/components/print/global-print-preview-host";
import { APPEARANCE_FONT_VARIABLES } from "@/config/appearance-fonts";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { formatInstitutionName } from "@/lib/utils";

const googleSans = Google_Sans({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["GRAD"],
  variable: "--font-app-sans",
  display: "swap",
  adjustFontFallback: false,
  fallback: [
    "system-ui",
    "-apple-system",
    "BlinkMacSystemFont",
    "Segoe UI",
    "Roboto",
    "Helvetica Neue",
    "Arial",
    "sans-serif",
  ],
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-display-serif",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getPublicSchoolBranding();
  const schoolName = formatInstitutionName(branding.name, "");
  const titleSuffix = "Academic Portal & Campus Office";
  const fullTitle = schoolName ? `${schoolName} — ${titleSuffix}` : titleSuffix;
  const estYear = branding.established_year?.trim().replace(/^est\.?\s*/i, "");
  const address = branding.address?.trim();
  const description = schoolName
    ? `${schoolName}${address ? ` (${address})` : ""}${estYear ? `, Est. ${estYear}` : ""}: official notices, certificate verification, student and guardian portal, and campus administration.`
    : "Official notices, certificate verification, student and guardian portal, and campus administration.";

  return {
    title: {
      default: fullTitle,
      template: schoolName ? `%s — ${schoolName}` : "%s",
    },
    description,
    icons: {
      icon: [
        { url: "/icons/icon.svg", type: "image/svg+xml" },
        { url: "/favicon.ico" },
      ],
      apple: "/icons/icon.svg",
    },
    openGraph: {
      title: fullTitle,
      description,
      type: "website",
      locale: "en_US",
    },
    twitter: {
      card: "summary",
      title: fullTitle,
      description,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const branding = await getPublicSchoolBranding();
  const appearance = {
    site_theme: branding.site_theme,
    site_font: branding.site_font,
    site_display_font: branding.site_display_font,
  };

  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-site-theme={appearance.site_theme}
      data-site-font={appearance.site_font}
      data-site-display-font={appearance.site_display_font}
      className={`${googleSans.variable} ${newsreader.variable} ${APPEARANCE_FONT_VARIABLES}`}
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
          <SiteAppearanceSync initialAppearance={appearance} />
          <QueryProvider>
            {children}
            <GlobalPrintPreviewHost />
            <Toaster position="bottom-right" richColors={false} />
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
