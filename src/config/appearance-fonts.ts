import type { SiteDisplayFontId, SiteFontId } from "@/config/site-appearance";

/**
 * On-demand Google Fonts CSS2 queries for non-default Super Admin appearance fonts.
 * Default fonts (Google Sans, Newsreader, Young Serif) are self-hosted via next/font,
 * so visitors on the default configuration download zero extra font CSS or woff2 files.
 */
const UI_FONT_GOOGLE_FAMILIES: Partial<Record<SiteFontId, string>> = {
  inter: "Inter:wght@400..700",
  "plus-jakarta-sans": "Plus+Jakarta+Sans:wght@400..700",
  "dm-sans": "DM+Sans:wght@400..700",
  "ibm-plex-sans": "IBM+Plex+Sans:wght@400;500;600;700",
  "source-sans-3": "Source+Sans+3:wght@400..700",
  geist: "Geist:wght@400..700",
  manrope: "Manrope:wght@400..700",
};

const DISPLAY_FONT_GOOGLE_FAMILIES: Partial<Record<SiteDisplayFontId, string>> = {
  lora: "Lora:wght@400..700",
  merriweather: "Merriweather:wght@400;700",
  "playfair-display": "Playfair+Display:wght@400..700",
};

/**
 * Returns a Google Fonts stylesheet URL containing only the active non-default
 * appearance fonts, or null when only self-hosted defaults are in use.
 */
export function getAppearanceGoogleFontHref(
  siteFont: SiteFontId,
  siteDisplayFont: SiteDisplayFontId
): string | null {
  const families: string[] = [];
  const uiFamily = UI_FONT_GOOGLE_FAMILIES[siteFont];
  if (uiFamily) families.push(`family=${uiFamily}`);

  const displayFamily = DISPLAY_FONT_GOOGLE_FAMILIES[siteDisplayFont];
  if (displayFamily) families.push(`family=${displayFamily}`);

  if (families.length === 0) return null;
  return `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
}

/**
 * Stylesheet URL loading all optional appearance fonts at once — used only inside
 * the Super Admin Appearance Settings tab so every font preview card renders live.
 */
export const ALL_APPEARANCE_GOOGLE_FONTS_HREF = `https://fonts.googleapis.com/css2?${[
  ...Object.values(UI_FONT_GOOGLE_FAMILIES),
  ...Object.values(DISPLAY_FONT_GOOGLE_FAMILIES),
]
  .map((f) => `family=${f}`)
  .join("&")}&display=swap`;

/**
 * Preserved export for compatibility; font CSS variables now resolve via :root
 * defaults in globals.css so unused preset font-faces are never bundled globally.
 */
export const APPEARANCE_FONT_VARIABLES = "";
