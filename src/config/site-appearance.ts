/**
 * Canonical Site Appearance Configuration (Themes, Interface Fonts, Display Fonts).
 * Pure TypeScript module (safe to import in Server Components, Client Components,
 * API routes, and Node/tsx unit tests without triggering next/font runtime hooks).
 */

export const SITE_THEME_IDS = [
  "slate-indigo",
  "royal-cobalt",
  "emerald-mint",
  "terracotta-navy",
  "warm-parchment",
  "sage-stone",
  "monochrome-ink",
] as const;

export type SiteThemeId = (typeof SITE_THEME_IDS)[number];

export const SITE_FONT_IDS = [
  "google-sans",
  "inter",
  "plus-jakarta-sans",
  "dm-sans",
  "ibm-plex-sans",
  "source-sans-3",
  "geist",
  "manrope",
] as const;

export type SiteFontId = (typeof SITE_FONT_IDS)[number];

export const SITE_DISPLAY_FONT_IDS = [
  "young-serif",
  "newsreader",
  "lora",
  "merriweather",
  "playfair-display",
  "match-sans",
] as const;

export type SiteDisplayFontId = (typeof SITE_DISPLAY_FONT_IDS)[number];

export const DEFAULT_SITE_THEME: SiteThemeId = "slate-indigo";
export const DEFAULT_SITE_FONT: SiteFontId = "google-sans";
export const DEFAULT_SITE_DISPLAY_FONT: SiteDisplayFontId = "young-serif";

export interface SiteAppearanceConfig {
  site_theme: SiteThemeId;
  site_font: SiteFontId;
  site_display_font: SiteDisplayFontId;
}

export const DEFAULT_SITE_APPEARANCE: SiteAppearanceConfig = {
  site_theme: DEFAULT_SITE_THEME,
  site_font: DEFAULT_SITE_FONT,
  site_display_font: DEFAULT_SITE_DISPLAY_FONT,
};

export interface SiteThemeSwatches {
  background: string;
  card: string;
  foreground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  accent: string;
  accentForeground: string;
  border: string;
  destructive: string;
}

export interface SiteThemeDefinition {
  id: SiteThemeId;
  name: string;
  description: string;
  isDefault?: boolean;
  swatches: SiteThemeSwatches;
}

export const SITE_THEMES: readonly SiteThemeDefinition[] = [
  {
    id: "slate-indigo",
    name: "Slate & Indigo",
    description: "Default institutional slate canvas with crisp indigo actions.",
    isDefault: true,
    swatches: {
      background: "#f8fafc",
      card: "#ffffff",
      foreground: "#1e293b",
      primary: "#6366f1",
      primaryForeground: "#ffffff",
      secondary: "#e5e7eb",
      secondaryForeground: "#1e293b",
      accent: "#e0e7ff",
      accentForeground: "#3730a3",
      border: "#d1d5db",
      destructive: "#ef4444",
    },
  },
  {
    id: "royal-cobalt",
    name: "Royal Cobalt",
    description: "Cool icy backdrop with deep cobalt primary and crimson alerts.",
    swatches: {
      background: "#f3f5fb",
      card: "#ffffff",
      foreground: "#010101",
      primary: "#19398d",
      primaryForeground: "#ffffff",
      secondary: "#0a0a0a",
      secondaryForeground: "#ffffff",
      accent: "#19398d",
      accentForeground: "#ffffff",
      border: "#e3e3e3",
      destructive: "#9b0033",
    },
  },
  {
    id: "emerald-mint",
    name: "Emerald Mint",
    description: "Clean neutral white paper accented with vibrant emerald mint.",
    swatches: {
      background: "#fcfcfc",
      card: "#fcfcfc",
      foreground: "#171717",
      primary: "#72e3ad",
      primaryForeground: "#0b2e1e",
      secondary: "#fdfdfd",
      secondaryForeground: "#171717",
      accent: "#ededed",
      accentForeground: "#171717",
      border: "#dfdfdf",
      destructive: "#ca3214",
    },
  },
  {
    id: "terracotta-navy",
    name: "Terracotta & Navy",
    description: "Warm terracotta primary paired with deep navy secondary and sky tint.",
    swatches: {
      background: "#e8ebed",
      card: "#ffffff",
      foreground: "#333333",
      primary: "#df6035",
      primaryForeground: "#ffffff",
      secondary: "#2f4b79",
      secondaryForeground: "#ffffff",
      accent: "#d6e4f0",
      accentForeground: "#1e3557",
      border: "#cccccc",
      destructive: "#ef4444",
    },
  },
  {
    id: "warm-parchment",
    name: "Warm Parchment",
    description: "Editorial stone-beige parchment surfaces with charcoal ink.",
    swatches: {
      background: "#E9E4D8",
      card: "#F4EFE4",
      foreground: "#1E1E1E",
      primary: "#2E2E2E",
      primaryForeground: "#F7F4EC",
      secondary: "#D8D2C4",
      secondaryForeground: "#1E1E1E",
      accent: "#E6E4D7",
      accentForeground: "#1E1E1E",
      border: "#D2CBBB",
      destructive: "#DC2626",
    },
  },
  {
    id: "sage-stone",
    name: "Sage & Stone",
    description: "Soft off-white stone paired with calm botanical sage accents.",
    swatches: {
      background: "#f8f7f4",
      card: "#ffffff",
      foreground: "#1a1f2e",
      primary: "#7c9082",
      primaryForeground: "#ffffff",
      secondary: "#ced4bf",
      secondaryForeground: "#1a1f2e",
      accent: "#bfc9bb",
      accentForeground: "#1a1f2e",
      border: "#e8e6e1",
      destructive: "#c73e3a",
    },
  },
  {
    id: "monochrome-ink",
    name: "Monochrome Ink",
    description: "High-contrast pure grayscale canvas with sharp black controls.",
    swatches: {
      background: "oklch(0.99 0 0)",
      card: "oklch(1.00 0 0)",
      foreground: "oklch(0 0 0)",
      primary: "oklch(0 0 0)",
      primaryForeground: "oklch(1 0 0)",
      secondary: "oklch(0.94 0 0)",
      secondaryForeground: "oklch(0 0 0)",
      accent: "oklch(0.94 0 0)",
      accentForeground: "oklch(0 0 0)",
      border: "oklch(0.92 0 0)",
      destructive: "oklch(0.63 0.19 23.03)",
    },
  },
] as const;

export interface SiteFontDefinition {
  id: SiteFontId;
  name: string;
  description: string;
  previewFamily: string;
  isDefault?: boolean;
}

export const SITE_FONTS: readonly SiteFontDefinition[] = [
  {
    id: "google-sans",
    name: "Google Sans",
    description: "Default variable sans with calibrated GRAD optical weights.",
    previewFamily: 'var(--font-app-sans), "Google Sans", sans-serif',
    isDefault: true,
  },
  {
    id: "inter",
    name: "Inter",
    description: "Clean, neutral neo-grotesque built for dense tables and forms.",
    previewFamily: 'var(--font-preset-inter), "Inter", sans-serif',
  },
  {
    id: "plus-jakarta-sans",
    name: "Plus Jakarta Sans",
    description: "Geometric modern sans with warm, approachable proportions.",
    previewFamily: 'var(--font-preset-plus-jakarta), "Plus Jakarta Sans", sans-serif',
  },
  {
    id: "dm-sans",
    name: "DM Sans",
    description: "Low-contrast geometric sans suited for crisp UI dashboards.",
    previewFamily: 'var(--font-preset-dm-sans), "DM Sans", sans-serif',
  },
  {
    id: "ibm-plex-sans",
    name: "IBM Plex Sans",
    description: "Structured institutional grotesque with clear numeral distinction.",
    previewFamily: 'var(--font-preset-ibm-plex), "IBM Plex Sans", sans-serif',
  },
  {
    id: "source-sans-3",
    name: "Source Sans 3",
    description: "Legible humanist sans ideal for long academic notices and forms.",
    previewFamily: 'var(--font-preset-source-sans), "Source Sans 3", sans-serif',
  },
  {
    id: "geist",
    name: "Geist",
    description: "Sharp, modern technical sans designed for precision interfaces.",
    previewFamily: 'var(--font-preset-geist), "Geist", sans-serif',
  },
  {
    id: "manrope",
    name: "Manrope",
    description: "Balanced semi-condensed geometric sans for compact layouts.",
    previewFamily: 'var(--font-preset-manrope), "Manrope", sans-serif',
  },
] as const;

export interface SiteDisplayFontDefinition {
  id: SiteDisplayFontId;
  name: string;
  description: string;
  previewFamily: string;
  isDefault?: boolean;
}

export const SITE_DISPLAY_FONTS: readonly SiteDisplayFontDefinition[] = [
  {
    id: "young-serif",
    name: "Young Serif",
    description: "Default warm editorial serif for mastheads and page headings.",
    previewFamily: 'var(--font-landing-display), "Young Serif", Georgia, serif',
    isDefault: true,
  },
  {
    id: "newsreader",
    name: "Newsreader",
    description: "Refined bookish serif for academic bulletins and headers.",
    previewFamily: 'var(--font-display-serif), "Newsreader", Georgia, serif',
  },
  {
    id: "lora",
    name: "Lora",
    description: "Contemporary calligraphic serif with balanced contrast.",
    previewFamily: 'var(--font-preset-lora), "Lora", Georgia, serif',
  },
  {
    id: "merriweather",
    name: "Merriweather",
    description: "Sturdy, authoritative serif engineered for screen clarity.",
    previewFamily: 'var(--font-preset-merriweather), "Merriweather", Georgia, serif',
  },
  {
    id: "playfair-display",
    name: "Playfair Display",
    description: "Classic high-contrast ceremonial serif for institutional titles.",
    previewFamily: 'var(--font-preset-playfair), "Playfair Display", Georgia, serif',
  },
  {
    id: "match-sans",
    name: "Match Interface Font",
    description: "Uses the active UI sans-serif font for all page mastheads.",
    previewFamily: "var(--font-sans-stack)",
  },
] as const;

const THEME_ID_SET = new Set<string>(SITE_THEME_IDS);
const FONT_ID_SET = new Set<string>(SITE_FONT_IDS);
const DISPLAY_FONT_ID_SET = new Set<string>(SITE_DISPLAY_FONT_IDS);

export function normalizeSiteTheme(value: unknown): SiteThemeId {
  if (typeof value === "string" && THEME_ID_SET.has(value)) {
    return value as SiteThemeId;
  }
  return DEFAULT_SITE_THEME;
}

export function normalizeSiteFont(value: unknown): SiteFontId {
  if (typeof value === "string" && FONT_ID_SET.has(value)) {
    return value as SiteFontId;
  }
  return DEFAULT_SITE_FONT;
}

export function normalizeSiteDisplayFont(value: unknown): SiteDisplayFontId {
  if (typeof value === "string" && DISPLAY_FONT_ID_SET.has(value)) {
    return value as SiteDisplayFontId;
  }
  return DEFAULT_SITE_DISPLAY_FONT;
}

export function normalizeSiteAppearance(
  input?: Partial<{
    site_theme: unknown;
    site_font: unknown;
    site_display_font: unknown;
  }> | null
): SiteAppearanceConfig {
  return {
    site_theme: normalizeSiteTheme(input?.site_theme),
    site_font: normalizeSiteFont(input?.site_font),
    site_display_font: normalizeSiteDisplayFont(input?.site_display_font),
  };
}
