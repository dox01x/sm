"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Heading,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Type,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_SITE_APPEARANCE,
  SITE_DISPLAY_FONTS,
  SITE_FONTS,
  SITE_THEMES,
  normalizeSiteAppearance,
  type SiteAppearanceConfig,
  type SiteDisplayFontId,
  type SiteFontId,
  type SiteThemeId,
} from "@/config/site-appearance";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { ALL_APPEARANCE_GOOGLE_FONTS_HREF } from "@/config/appearance-fonts";
import {
  applySiteAppearanceToDom,
  broadcastSiteAppearance,
  ensureAppearanceFontStylesheet,
  setSiteAppearancePreviewActive,
} from "@/components/providers/site-appearance-sync";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  SURFACE_ALERT_WARNING,
  SURFACE_CARD,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";
import { cn } from "@/lib/utils";

function readDomAppearance(): SiteAppearanceConfig {
  if (typeof document === "undefined") {
    return DEFAULT_SITE_APPEARANCE;
  }
  const { siteTheme, siteFont, siteDisplayFont } = document.documentElement.dataset;
  return normalizeSiteAppearance({
    site_theme: siteTheme,
    site_font: siteFont,
    site_display_font: siteDisplayFont,
  });
}

function handleRadioGroupKeyDown<T extends string>(
  event: KeyboardEvent<HTMLButtonElement>,
  items: readonly { id: T }[],
  currentIndex: number,
  onSelect: (id: T) => void,
  buttonRefs: React.MutableRefObject<Array<HTMLButtonElement | null>>
): void {
  let nextIndex = currentIndex;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    nextIndex = (currentIndex + 1) % items.length;
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    nextIndex = (currentIndex - 1 + items.length) % items.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = items.length - 1;
  } else {
    return;
  }

  event.preventDefault();
  const nextItem = items[nextIndex];
  if (!nextItem) return;
  onSelect(nextItem.id);
  buttonRefs.current[nextIndex]?.focus();
}

export interface AppearanceSettingsTabProps {
  schoolName?: string;
  academicYear?: string;
}

export function AppearanceSettingsTab({
  schoolName,
  academicYear,
}: AppearanceSettingsTabProps) {
  const router = useRouter();
  const displaySchoolName = schoolName?.trim() || INSTITUTION_DEFAULTS.name;
  const displayAcademicYear = academicYear?.trim() || String(new Date().getFullYear());

  // Initialize identically on SSR & client hydration, then sync DOM/API state in useEffect.
  const [savedAppearance, setSavedAppearance] = useState<SiteAppearanceConfig>(
    DEFAULT_SITE_APPEARANCE
  );
  const [draft, setDraft] = useState<SiteAppearanceConfig>(DEFAULT_SITE_APPEARANCE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const savedRef = useRef<SiteAppearanceConfig>(DEFAULT_SITE_APPEARANCE);
  const dirtyRef = useRef(false);
  const hasUserInteractedRef = useRef(false);

  const themeRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fontRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const displayFontRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const isDirty = useMemo(
    () =>
      draft.site_theme !== savedAppearance.site_theme ||
      draft.site_font !== savedAppearance.site_font ||
      draft.site_display_font !== savedAppearance.site_display_font,
    [draft, savedAppearance]
  );

  useEffect(() => {
    savedRef.current = savedAppearance;
  }, [savedAppearance]);

  useEffect(() => {
    dirtyRef.current = isDirty;
    setSiteAppearancePreviewActive(isDirty);
  }, [isDirty]);

  const fetchAppearance = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/settings/appearance", {
        method: "GET",
        cache: "no-store",
      });
      const json = (await response.json()) as {
        success?: boolean;
        data?: Partial<SiteAppearanceConfig>;
        error?: string;
      };
      if (!response.ok || !json.success || !json.data) {
        throw new Error(json.error || "Unable to load saved appearance settings");
      }
      const normalized = normalizeSiteAppearance(json.data);
      setSavedAppearance(normalized);
      if (!hasUserInteractedRef.current) {
        setDraft(normalized);
        applySiteAppearanceToDom(normalized);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Unable to load saved appearance settings"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    ensureAppearanceFontStylesheet(ALL_APPEARANCE_GOOGLE_FONTS_HREF, "preview-all");
    const domInitial = readDomAppearance();
    setSavedAppearance(domInitial);
    if (!hasUserInteractedRef.current) {
      setDraft(domInitial);
    }
    void fetchAppearance();
  }, [fetchAppearance]);

  // Revert unconfirmed live preview and clear preview lock if Super Admin leaves without saving
  useEffect(() => {
    return () => {
      setSiteAppearancePreviewActive(false);
      if (dirtyRef.current) {
        applySiteAppearanceToDom(savedRef.current);
      }
    };
  }, []);

  const updatePreview = useCallback((next: SiteAppearanceConfig) => {
    hasUserInteractedRef.current = true;
    setSiteAppearancePreviewActive(true);
    setDraft(next);
    applySiteAppearanceToDom(next);
  }, []);

  const handleSelectTheme = (themeId: SiteThemeId) => {
    updatePreview({ ...draft, site_theme: themeId });
  };

  const handleSelectFont = (fontId: SiteFontId) => {
    updatePreview({ ...draft, site_font: fontId });
  };

  const handleSelectDisplayFont = (displayFontId: SiteDisplayFontId) => {
    updatePreview({ ...draft, site_display_font: displayFontId });
  };

  const handleDiscardPreview = () => {
    hasUserInteractedRef.current = false;
    setSiteAppearancePreviewActive(false);
    setDraft(savedAppearance);
    applySiteAppearanceToDom(savedAppearance);
    toast.info("Preview reverted to the currently saved appearance");
  };

  const handleResetDefaults = () => {
    updatePreview(DEFAULT_SITE_APPEARANCE);
    toast.info("Default Slate & Indigo theme and Google Sans fonts loaded in preview");
  };

  const handleSaveAppearance = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/settings/appearance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = (await response.json()) as {
        success?: boolean;
        data?: Partial<SiteAppearanceConfig>;
        error?: string;
      };
      if (!response.ok || !json.success || !json.data) {
        throw new Error(json.error || "Failed to save site appearance settings");
      }
      const saved = normalizeSiteAppearance(json.data);
      hasUserInteractedRef.current = false;
      setSiteAppearancePreviewActive(false);
      setSavedAppearance(saved);
      setDraft(saved);
      applySiteAppearanceToDom(saved);
      broadcastSiteAppearance(saved);
      invalidateMasterCache("schoolInfo");
      router.refresh();
      toast.success("Site theme and font updated for all users");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save site appearance settings"
      );
    } finally {
      setSaving(false);
    }
  };

  const isDefaultSelected =
    draft.site_theme === DEFAULT_SITE_APPEARANCE.site_theme &&
    draft.site_font === DEFAULT_SITE_APPEARANCE.site_font &&
    draft.site_display_font === DEFAULT_SITE_APPEARANCE.site_display_font;

  return (
    <div className="space-y-6">
      {/* Unified global theme, typography & live component preview */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles
                className="size-4 text-[var(--link)] shrink-0"
                aria-hidden="true"
              />
              <h2 className={SURFACE_SECTION_TITLE}>
                Global theme and typography
              </h2>
              <Badge variant={isDirty ? "default" : "success"}>
                {isDirty ? "Unsaved preview" : "Active site-wide"}
              </Badge>
            </div>
            <p className="text-[13.5px] text-text-secondary leading-relaxed max-w-2xl">
              Changes apply across the public gateway, staff ERP, and Guardian Portal. Selecting any option previews it immediately in this browser before saving.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full xl:w-auto shrink-0">
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDiscardPreview}
                disabled={saving}
                className="h-11 sm:h-9.5 w-full sm:w-auto justify-center px-3.5 rounded-lg border-border-strong bg-card gap-1.5"
              >
                <Undo2 className="size-3.5" aria-hidden="true" />
                Discard preview
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetDefaults}
              disabled={saving || isDefaultSelected}
              className="h-11 sm:h-9.5 w-full sm:w-auto justify-center px-3.5 rounded-lg border-border-strong bg-card gap-1.5"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset defaults
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveAppearance}
              disabled={saving || !isDirty}
              className="h-11 sm:h-9.5 w-full sm:w-auto justify-center px-4 rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-3.5" aria-hidden="true" />
              {saving ? "Saving..." : "Save appearance"}
            </Button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="rounded-xl border border-border bg-background p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="gw-display text-[28px] leading-snug text-foreground break-words">
                {displaySchoolName}
              </p>
              <p className="text-[13.5px] text-text-secondary tabular-nums">
                Academic session {displayAcademicYear} · Total collected:{" "}
                <span className="kpi-value text-[17px] text-foreground font-semibold">
                  BDT 12,450
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm">
                Primary action
              </Button>
              <Button type="button" variant="secondary" size="sm">
                Secondary
              </Button>
              <Button type="button" variant="outline" size="sm">
                Outline
              </Button>
              <Badge variant="destructive">Alert badge</Badge>
            </div>
          </div>
        </div>
      </section>

      {loadError && (
        <div
          role="alert"
          className={cn(
            SURFACE_ALERT_WARNING,
            "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          )}
        >
          <div className="flex items-center gap-2.5 text-[13.5px]">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchAppearance()}
            disabled={loading}
            className="h-11 sm:h-9 w-full sm:w-auto justify-center px-3.5 rounded-lg border-border-strong bg-card shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Section 1: Color themes */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={cn(SURFACE_SECTION_TITLE, "flex items-center gap-2")}>
            <Palette
              className="size-5 text-[var(--link)]"
              aria-hidden="true"
            />
            Color theme ({SITE_THEMES.length} palettes)
          </h2>
        </div>
        <div className="p-5 sm:p-6">
          <div
            role="radiogroup"
            aria-label="Site color theme"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          >
            {SITE_THEMES.map((themeItem, index) => {
              const isSelected = draft.site_theme === themeItem.id;
              const isSaved = savedAppearance.site_theme === themeItem.id;
              const s = themeItem.swatches;

              return (
                <button
                  key={themeItem.id}
                  ref={(el) => {
                    themeRadioRefs.current[index] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleSelectTheme(themeItem.id)}
                  onKeyDown={(e) =>
                    handleRadioGroupKeyDown(
                      e,
                      SITE_THEMES,
                      index,
                      handleSelectTheme,
                      themeRadioRefs
                    )
                  }
                  className={cn(
                    "group text-left rounded-2xl border p-4 transition-colors cursor-pointer flex flex-col gap-3.5 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isSelected
                      ? "border-primary ring-2 ring-primary/20"
                      : "border-border hover:border-border-strong hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                  )}
                >
                  {/* Mini geometric UI swatch preview */}
                  <div
                    className="w-full rounded-xl border p-2.5 flex gap-2"
                    style={{
                      backgroundColor: s.background,
                      borderColor: s.border,
                      color: s.foreground,
                    }}
                    aria-hidden="true"
                  >
                    <div
                      className="w-8 rounded-lg border p-1 flex flex-col gap-1 shrink-0"
                      style={{
                        backgroundColor: s.card,
                        borderColor: s.border,
                      }}
                    >
                      <span
                        className="h-1.5 w-full rounded-sm block"
                        style={{ backgroundColor: s.primary }}
                      />
                      <span
                        className="h-1.5 w-4/5 rounded-sm block opacity-35"
                        style={{ backgroundColor: s.foreground }}
                      />
                      <span
                        className="h-1.5 w-3/4 rounded-sm block opacity-25"
                        style={{ backgroundColor: s.foreground }}
                      />
                    </div>
                    <div
                      className="flex-1 rounded-lg border p-2 space-y-2"
                      style={{
                        backgroundColor: s.card,
                        borderColor: s.border,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="h-2 w-16 rounded-sm block opacity-85"
                          style={{ backgroundColor: s.foreground }}
                        />
                        <span
                          className="h-2.5 w-2.5 rounded-full block shrink-0"
                          style={{ backgroundColor: s.destructive }}
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-3.5 w-11 rounded flex items-center justify-center"
                          style={{ backgroundColor: s.primary }}
                        >
                          <span
                            className="h-1 w-6 rounded-sm block"
                            style={{ backgroundColor: s.primaryForeground }}
                          />
                        </span>
                        <span
                          className="h-3.5 w-11 rounded border flex items-center justify-center"
                          style={{
                            backgroundColor: s.secondary,
                            borderColor: s.border,
                          }}
                        >
                          <span
                            className="h-1 w-6 rounded-sm block"
                            style={{ backgroundColor: s.secondaryForeground }}
                          />
                        </span>
                        <span
                          className="h-3.5 w-8 rounded flex items-center justify-center"
                          style={{ backgroundColor: s.accent }}
                        >
                          <span
                            className="h-1 w-4 rounded-sm block"
                            style={{ backgroundColor: s.accentForeground }}
                          />
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Title and status badges */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[14px] font-semibold text-foreground">
                          {themeItem.name}
                        </span>
                        {themeItem.isDefault && (
                          <Badge variant="outline" className="text-[13px] px-1.5 py-0">
                            Default
                          </Badge>
                        )}
                        {isSaved && (
                          <Badge variant="secondary" className="text-[13px] px-1.5 py-0">
                            Active
                          </Badge>
                        )}
                      </div>
                      <p className="text-[13.5px] text-text-secondary leading-relaxed">
                        {themeItem.description}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "size-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                        isSelected
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-border-strong bg-background"
                      )}
                    >
                      {isSelected && <Check className="size-3" aria-hidden="true" />}
                    </span>
                  </div>

                  {/* Color dots strip */}
                  <div className="flex items-center gap-1.5 pt-2 border-t border-border">
                    {[
                      { label: "Background", color: s.background },
                      { label: "Card", color: s.card },
                      { label: "Foreground", color: s.foreground },
                      { label: "Primary", color: s.primary },
                      { label: "Secondary", color: s.secondary },
                      { label: "Accent", color: s.accent },
                      { label: "Destructive", color: s.destructive },
                    ].map((dot) => (
                      <span
                        key={dot.label}
                        title={`${dot.label}: ${dot.color}`}
                        className="size-4 rounded-full border border-border-strong/50 shrink-0"
                        style={{ backgroundColor: dot.color }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Interface and body font */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={cn(SURFACE_SECTION_TITLE, "flex items-center gap-2")}>
            <Type className="size-5 text-[var(--link)]" aria-hidden="true" />
            Interface and body font ({SITE_FONTS.length} fonts)
          </h2>
        </div>
        <div className="p-5 sm:p-6">
          <div
            role="radiogroup"
            aria-label="Interface and body font"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
          >
            {SITE_FONTS.map((fontItem, index) => {
              const isSelected = draft.site_font === fontItem.id;
              const isSaved = savedAppearance.site_font === fontItem.id;

              return (
                <button
                  key={fontItem.id}
                  ref={(el) => {
                    fontRadioRefs.current[index] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleSelectFont(fontItem.id)}
                  onKeyDown={(e) =>
                    handleRadioGroupKeyDown(
                      e,
                      SITE_FONTS,
                      index,
                      handleSelectFont,
                      fontRadioRefs
                    )
                  }
                  className={cn(
                    "text-left rounded-2xl border p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isSelected
                      ? "border-primary ring-2 ring-primary/20"
                      : "border-border hover:border-border-strong hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="text-[14px] font-semibold text-foreground"
                          style={{ fontFamily: fontItem.previewFamily }}
                        >
                          {fontItem.name}
                        </span>
                        {fontItem.isDefault && (
                          <Badge variant="outline" className="text-[13px] px-1.5 py-0">
                            Default
                          </Badge>
                        )}
                        {isSaved && (
                          <Badge variant="secondary" className="text-[13px] px-1.5 py-0">
                            Active
                          </Badge>
                        )}
                      </div>
                      <span
                        className={cn(
                          "size-5 rounded-full border flex items-center justify-center shrink-0",
                          isSelected
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-border-strong bg-background"
                        )}
                      >
                        {isSelected && <Check className="size-3" aria-hidden="true" />}
                      </span>
                    </div>
                    <p className="text-[13.5px] text-text-secondary leading-relaxed">
                      {fontItem.description}
                    </p>
                  </div>

                  <div
                    className="rounded-lg bg-background px-3 py-2 text-[13px] text-foreground border border-border truncate tabular-nums"
                    style={{ fontFamily: fontItem.previewFamily }}
                  >
                    {displaySchoolName} · BDT 12,450 · Class 10
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Display and heading font */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={cn(SURFACE_SECTION_TITLE, "flex items-center gap-2")}>
            <Heading
              className="size-5 text-[var(--link)]"
              aria-hidden="true"
            />
            Display and heading font ({SITE_DISPLAY_FONTS.length} styles)
          </h2>
        </div>
        <div className="p-5 sm:p-6">
          <div
            role="radiogroup"
            aria-label="Display and heading font"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5"
          >
            {SITE_DISPLAY_FONTS.map((headingFont, index) => {
              const isSelected = draft.site_display_font === headingFont.id;
              const isSaved = savedAppearance.site_display_font === headingFont.id;

              return (
                <button
                  key={headingFont.id}
                  ref={(el) => {
                    displayFontRadioRefs.current[index] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleSelectDisplayFont(headingFont.id)}
                  onKeyDown={(e) =>
                    handleRadioGroupKeyDown(
                      e,
                      SITE_DISPLAY_FONTS,
                      index,
                      handleSelectDisplayFont,
                      displayFontRadioRefs
                    )
                  }
                  className={cn(
                    "text-left rounded-2xl border p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isSelected
                      ? "border-primary ring-2 ring-primary/20"
                      : "border-border hover:border-border-strong hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[14px] font-semibold text-foreground">
                          {headingFont.name}
                        </span>
                        {headingFont.isDefault && (
                          <Badge variant="outline" className="text-[13px] px-1.5 py-0">
                            Default
                          </Badge>
                        )}
                        {isSaved && (
                          <Badge variant="secondary" className="text-[13px] px-1.5 py-0">
                            Active
                          </Badge>
                        )}
                      </div>
                      <span
                        className={cn(
                          "size-5 rounded-full border flex items-center justify-center shrink-0",
                          isSelected
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-border-strong bg-background"
                        )}
                      >
                        {isSelected && <Check className="size-3" aria-hidden="true" />}
                      </span>
                    </div>
                    <p className="text-[13.5px] text-text-secondary leading-relaxed">
                      {headingFont.description}
                    </p>
                  </div>

                  <div
                    className="rounded-lg bg-background px-3 py-2 text-lg leading-tight text-foreground border border-border truncate"
                    style={{ fontFamily: headingFont.previewFamily }}
                  >
                    {displaySchoolName}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
