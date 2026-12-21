import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SITE_APPEARANCE,
  DEFAULT_SITE_DISPLAY_FONT,
  DEFAULT_SITE_FONT,
  DEFAULT_SITE_THEME,
  SITE_DISPLAY_FONTS,
  SITE_DISPLAY_FONT_IDS,
  SITE_FONTS,
  SITE_FONT_IDS,
  SITE_THEMES,
  SITE_THEME_IDS,
  normalizeSiteAppearance,
  normalizeSiteDisplayFont,
  normalizeSiteFont,
  normalizeSiteTheme,
} from "../../src/config/site-appearance";
import { siteAppearanceUpdateSchema } from "../../src/lib/schemas/api";

console.log("\n==============================================================================");
console.log("SITE APPEARANCE (THEMES, FONTS & SUPER ADMIN RBAC) TESTS");
console.log("==============================================================================\n");

const rootDir = process.cwd();
function readRel(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

// 1. Themes inventory & exact user-supplied tokens
{
  assert.equal(SITE_THEMES.length, 7, "SITE_THEMES must contain the default theme + 6 added themes");
  assert.deepEqual(
    SITE_THEMES.map((t) => t.id),
    [...SITE_THEME_IDS],
    "SITE_THEMES must align 1-to-1 with SITE_THEME_IDS"
  );

  const globalsCss = readRel("src/styles/globals.css");

  const expectedThemeTokens: Array<{ id: string; tokens: string[] }> = [
    {
      id: "slate-indigo",
      tokens: ["#f8fafc", "#ffffff", "#1e293b", "#3B49DF", "#e5e7eb", "#e0e7ff", "#d1d5db", "#dc2626"],
    },
    {
      id: "royal-cobalt",
      tokens: ["#f3f5fb", "#ffffff", "#010101", "#19398d", "#0a0a0a", "#e3e3e3", "#9b0033"],
    },
    {
      id: "emerald-mint",
      tokens: ["#fcfcfc", "#171717", "#72e3ad", "#0b2e1e", "#fdfdfd", "#ededed", "#dfdfdf", "#ca3214"],
    },
    {
      id: "terracotta-navy",
      tokens: ["#e8ebed", "#ffffff", "#333333", "#c2410c", "#2f4b79", "#d6e4f0", "#cccccc", "#dc2626"],
    },
    {
      id: "warm-parchment",
      tokens: ["#E9E4D8", "#F4EFE4", "#1E1E1E", "#2E2E2E", "#D8D2C4", "#E6E4D7", "#D2CBBB", "#DC2626"],
    },
    {
      id: "sage-stone",
      tokens: ["#f8f7f4", "#ffffff", "#1a1f2e", "#496252", "#ced4bf", "#bfc9bb", "#e8e6e1", "#c73e3a"],
    },
    {
      id: "monochrome-ink",
      tokens: [
        "oklch(0.99 0 0)",
        "oklch(1.00 0 0)",
        "oklch(0 0 0)",
        "oklch(0.94 0 0)",
        "oklch(0.92 0 0)",
        "oklch(0.63 0.19 23.03)",
      ],
    },
  ];

  for (const item of expectedThemeTokens) {
    const themeMeta = SITE_THEMES.find((t) => t.id === item.id);
    assert.ok(themeMeta, `Theme ${item.id} must exist in SITE_THEMES`);
    const metaJson = JSON.stringify(themeMeta.swatches);
    for (const token of item.tokens) {
      assert.ok(metaJson.includes(token), `Theme ${item.id} metadata must include token ${token}`);
      assert.ok(globalsCss.includes(token), `globals.css must include token ${token} for theme ${item.id}`);
    }

    if (item.id !== DEFAULT_SITE_THEME) {
      assert.ok(
        globalsCss.includes(`html[data-site-theme="${item.id}"]`),
        `globals.css must define light theme rule for ${item.id}`
      );
      assert.ok(
        globalsCss.includes(`html.dark[data-site-theme="${item.id}"]`),
        `globals.css must define dark theme rule for ${item.id}`
      );
    }
  }

  const emeraldBlock = globalsCss.slice(
    globalsCss.indexOf('html[data-site-theme="emerald-mint"]'),
    globalsCss.indexOf('html.dark[data-site-theme="emerald-mint"]')
  );
  assert.ok(
    emeraldBlock.includes("--primary-foreground: #0b2e1e;"),
    "emerald-mint light theme must use dark primary-foreground (#0b2e1e) for accessible contrast on #72e3ad"
  );

  console.log("  [PASS] All 7 site themes (default + 6 custom) define exact light & dark CSS variables");
}

// 2. UI & Display Fonts normalization and CSS selectors
{
  assert.equal(SITE_FONTS.length, 8, "SITE_FONTS must expose 8 UI font presets");
  assert.deepEqual(
    SITE_FONTS.map((f) => f.id),
    [...SITE_FONT_IDS],
    "SITE_FONTS must align 1-to-1 with SITE_FONT_IDS"
  );

  assert.equal(SITE_DISPLAY_FONTS.length, 6, "SITE_DISPLAY_FONTS must expose 6 heading font presets");
  assert.deepEqual(
    SITE_DISPLAY_FONTS.map((f) => f.id),
    [...SITE_DISPLAY_FONT_IDS],
    "SITE_DISPLAY_FONTS must align 1-to-1 with SITE_DISPLAY_FONT_IDS"
  );

  const globalsCss = readRel("src/styles/globals.css");
  for (const fontId of SITE_FONT_IDS) {
    if (fontId !== DEFAULT_SITE_FONT) {
      assert.ok(
        globalsCss.includes(`html[data-site-font="${fontId}"]`),
        `globals.css must define selector for UI font ${fontId}`
      );
    }
  }
  for (const displayFontId of SITE_DISPLAY_FONT_IDS) {
    if (displayFontId !== DEFAULT_SITE_DISPLAY_FONT) {
      assert.ok(
        globalsCss.includes(`html[data-site-display-font="${displayFontId}"]`),
        `globals.css must define selector for display font ${displayFontId}`
      );
    }
  }

  assert.equal(normalizeSiteTheme("invalid-theme"), DEFAULT_SITE_THEME);
  assert.equal(normalizeSiteFont("invalid-font"), DEFAULT_SITE_FONT);
  assert.equal(normalizeSiteDisplayFont("invalid-display"), DEFAULT_SITE_DISPLAY_FONT);
  assert.deepEqual(normalizeSiteAppearance(null), DEFAULT_SITE_APPEARANCE);
  assert.deepEqual(
    normalizeSiteAppearance({
      site_theme: "royal-cobalt",
      site_font: "inter",
      site_display_font: "lora",
    }),
    {
      site_theme: "royal-cobalt",
      site_font: "inter",
      site_display_font: "lora",
    }
  );

  console.log("  [PASS] All 8 UI fonts and 6 display fonts normalize safely and map to CSS rules");
}

// 3. Zod validation schema
{
  const valid = siteAppearanceUpdateSchema.safeParse({
    site_theme: "monochrome-ink",
    site_font: "geist",
    site_display_font: "match-sans",
  });
  assert.ok(valid.success, "siteAppearanceUpdateSchema must accept valid theme & font IDs");

  const invalidTheme = siteAppearanceUpdateSchema.safeParse({
    site_theme: "neon-rainbow",
    site_font: "inter",
    site_display_font: "lora",
  });
  assert.equal(invalidTheme.success, false, "siteAppearanceUpdateSchema must reject unknown theme IDs");

  const invalidFont = siteAppearanceUpdateSchema.safeParse({
    site_theme: "royal-cobalt",
    site_font: "comic-sans",
    site_display_font: "lora",
  });
  assert.equal(invalidFont.success, false, "siteAppearanceUpdateSchema must reject unknown font IDs");

  console.log("  [PASS] siteAppearanceUpdateSchema validates allowed IDs strictly");
}

// 4. Super Admin RBAC, Migration, RootLayout & English-only policy
{
  const apiRoute = readRel("src/app/api/settings/appearance/route.ts");
  assert.ok(
    apiRoute.includes('requireRole(["super_admin"])'),
    "PUT /api/settings/appearance must enforce super_admin only"
  );
  assert.ok(
    apiRoute.includes("invalidatePublicBrandingCache()") && apiRoute.includes('revalidatePath("/", "layout")'),
    "PUT /api/settings/appearance must invalidate cache and revalidate root layout"
  );

  const settingsPage = readRel("src/app/(dashboard)/settings/page.tsx");
  assert.ok(
    settingsPage.includes('role === "super_admin"') &&
      settingsPage.includes('<TabsTrigger value="appearance"') &&
      settingsPage.includes('<TabsContent value="appearance"'),
    "settings/page.tsx must gate the Appearance tab strictly to super_admin"
  );

  const rootLayout = readRel("src/app/layout.tsx");
  assert.ok(
    rootLayout.includes("data-site-theme={appearance.site_theme}") &&
      rootLayout.includes("data-site-font={appearance.site_font}") &&
      rootLayout.includes("data-site-display-font={appearance.site_display_font}"),
    "src/app/layout.tsx must inject SSR data-site-* attributes on <html>"
  );

  const migration = readRel("supabase/migrations/20261215000000_site_appearance_settings.sql");
  assert.ok(
    migration.includes("site_theme") &&
      migration.includes("site_font") &&
      migration.includes("site_display_font") &&
      migration.includes("guard_school_info_appearance_super_admin") &&
      migration.includes("super_admin"),
    "SQL migration must add appearance columns and enforce super_admin update trigger"
  );

  const filesToCheckEnglish = [
    "supabase/migrations/20261215000000_site_appearance_settings.sql",
    "src/config/site-appearance.ts",
    "src/config/appearance-fonts.ts",
    "src/app/api/settings/appearance/route.ts",
    "src/components/providers/site-appearance-sync.tsx",
    "src/app/(dashboard)/settings/_components/AppearanceSettingsTab.tsx",
    "src/app/(dashboard)/settings/page.tsx",
    "src/app/layout.tsx",
    "src/styles/globals.css",
  ];

  const bengaliRegex = /[\u0980-\u09FF]/;
  for (const file of filesToCheckEnglish) {
    const content = readRel(file);
    assert.equal(bengaliRegex.test(content), false, `${file} must contain strictly English text (no Bengali script)`);
  }

  console.log("  [PASS] Super Admin RBAC, SQL migration, SSR layout attributes & English-only checks passed");
}

// 5. Audit remediation regressions (hydration safety, contrast tokens, fallback tiers, portal dynamic)
{
  const globalsCss = readRel("src/styles/globals.css");
  assert.ok(
    globalsCss.includes("--gw-tint: var(--primary-tint);"),
    ".gw must bind --gw-tint to var(--primary-tint) so Royal Cobalt does not render dark-on-dark tints"
  );

  const selectTsx = readRel("src/components/ui/select.tsx");
  assert.ok(
    selectTsx.includes("data-[state=checked]:text-[var(--link)]") &&
      selectTsx.includes("text-[var(--link)]"),
    "select.tsx must use text-[var(--link)] for checked items so Emerald Mint satisfies WCAG contrast"
  );

  const appearanceTab = readRel("src/app/(dashboard)/settings/_components/AppearanceSettingsTab.tsx");
  assert.ok(
    appearanceTab.includes("useState<SiteAppearanceConfig>(\n    DEFAULT_SITE_APPEARANCE\n  )") ||
      appearanceTab.includes("useState<SiteAppearanceConfig>(DEFAULT_SITE_APPEARANCE)"),
    "AppearanceSettingsTab must initialize state with DEFAULT_SITE_APPEARANCE to prevent SSR hydration mismatch"
  );
  assert.ok(
    appearanceTab.includes("handleRadioGroupKeyDown") &&
      appearanceTab.includes("tabIndex={isSelected ? 0 : -1}"),
    "AppearanceSettingsTab radio groups must support roving tabIndex and arrow-key navigation"
  );
  assert.ok(
    !appearanceTab.includes("text-[10px]") && !appearanceTab.includes("text-[11px]"),
    "AppearanceSettingsTab must not use sub-ramp text-[10px] or text-[11px] classes"
  );

  const publicBranding = readRel("src/lib/supabase/public-branding.ts");
  assert.ok(
    publicBranding.includes("BRANDING_COLS_WITH_ADMISSION"),
    "public-branding.ts must retain an intermediate fallback with admission_url before legacy fallback"
  );

  const portalLayout = readRel("src/app/portal/layout.tsx");
  assert.ok(
    portalLayout.includes('export const dynamic = "force-dynamic"'),
    "portal/layout.tsx must be force-dynamic so /portal renders live theme and font attributes"
  );

  const appearanceRoute = readRel("src/app/api/settings/appearance/route.ts");
  assert.ok(
    appearanceRoute.includes('.order("created_at", { ascending: true })'),
    "PUT /api/settings/appearance must order by created_at ascending to match getPublicSchoolBranding"
  );

  console.log("  [PASS] Hydration safety, contrast tokens, fallback tiers, dynamic portal & radio a11y checks passed");
}

console.log("\nALL SITE APPEARANCE TESTS PASSED!\n");
