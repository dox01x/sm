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
import {
  applySiteAppearanceToDom,
  broadcastSiteAppearance,
  setSiteAppearancePreviewActive,
} from "@/components/providers/site-appearance-sync";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SURFACE_ALERT_WARNING } from "@/components/ui/surface";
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
      {/* Live preview and save bar */}
      <Card>
        <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles
                className="h-4 w-4 text-[var(--link)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-foreground">
                Global theme and typography
              </span>
              <Badge variant={isDirty ? "default" : "secondary"} className="text-xs">
                {isDirty ? "Live preview active (unsaved)" : "Saved and active"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed max-w-2xl">
              Changes apply across the public gateway, staff ERP, and Guardian Portal. Selecting any option previews it immediately in this browser before saving.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDiscardPreview}
                disabled={saving}
                className="flex-auto sm:flex-none min-w-fit gap-1.5"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                Discard preview
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetDefaults}
              disabled={saving || isDefaultSelected}
              className="flex-auto sm:flex-none min-w-fit gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset to defaults
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveAppearance}
              disabled={saving || !isDirty}
              className="flex-auto sm:flex-none min-w-fit gap-1.5"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? "Saving..." : "Save appearance"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {loadError && (
        <div
          role="alert"
          className={cn(
            SURFACE_ALERT_WARNING,
            "p-4 flex items-center justify-between gap-3"
          )}
        >
          <div className="flex items-center gap-2.5 text-xs">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchAppearance()}
            disabled={loading}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Compact live token preview strip */}
      <Card>
        <CardHeader className="pb-3 border-b border-border">
          <CardTitle className="flex items-center justify-between gap-2">
            <span>Live component preview</span>
            <span className="text-xs font-normal text-muted-foreground">
              Reflects currently selected theme and fonts
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="gw-display text-xl text-foreground">
              {displaySchoolName}
            </p>
            <p className="text-sm text-text-secondary">
              Academic session {displayAcademicYear} · Total collected:{" "}
              <span className="kpi-value text-base text-foreground font-semibold">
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
        </CardContent>
      </Card>

      {/* Section 1: Color themes */}
      <Card>
        <CardHeader className="pb-4 border-b border-border">
          <CardTitle className="flex items-center gap-2">
            <Palette
              className="h-5 w-5 text-[var(--link)]"
              aria-hidden="true"
            />
            Color theme ({SITE_THEMES.length} palettes)
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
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
                    "group text-left rounded-2xl border p-4 transition-all cursor-pointer flex flex-col gap-3.5 bg-card",
                    isSelected
                      ? "border-primary ring-2 ring-primary/25"
                      : "border-border hover:border-border-strong hover:bg-surface-hover"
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
                        <span className="text-sm font-semibold text-foreground">
                          {themeItem.name}
                        </span>
                        {themeItem.isDefault && (
                          <Badge variant="outline" className="text-xs px-1.5 py-0">
                            Default
                          </Badge>
                        )}
                        {isSaved && (
                          <Badge variant="secondary" className="text-xs px-1.5 py-0">
                            Active
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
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
                      {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                    </span>
                  </div>

                  {/* Color dots strip */}
                  <div className="flex items-center gap-1.5 pt-1 border-t border-border">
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
        </CardContent>
      </Card>

      {/* Section 2: Interface and body font */}
      <Card>
        <CardHeader className="pb-4 border-b border-border">
          <CardTitle className="flex items-center gap-2">
            <Type className="h-5 w-5 text-[var(--link)]" aria-hidden="true" />
            Interface and body font ({SITE_FONTS.length} fonts)
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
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
                    "text-left rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 bg-card",
                    isSelected
                      ? "border-primary ring-2 ring-primary/25"
                      : "border-border hover:border-border-strong hover:bg-surface-hover"
                  )}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="text-sm font-semibold text-foreground"
                          style={{ fontFamily: fontItem.previewFamily }}
                        >
                          {fontItem.name}
                        </span>
                        {fontItem.isDefault && (
                          <Badge variant="outline" className="text-xs px-1.5 py-0">
                            Default
                          </Badge>
                        )}
                        {isSaved && (
                          <Badge variant="secondary" className="text-xs px-1.5 py-0">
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
                        {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {fontItem.description}
                    </p>
                  </div>

                  <div
                    className="rounded-lg bg-surface-sunken px-3 py-2 text-[13px] text-foreground border border-border/60 truncate"
                    style={{ fontFamily: fontItem.previewFamily }}
                  >
                    {displaySchoolName} · BDT 12,450 · Class 10
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Display and heading font */}
      <Card>
        <CardHeader className="pb-4 border-b border-border">
          <CardTitle className="flex items-center gap-2">
            <Heading
              className="h-5 w-5 text-[var(--link)]"
              aria-hidden="true"
            />
            Display and heading font ({SITE_DISPLAY_FONTS.length} styles)
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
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
                    "text-left rounded-2xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 bg-card",
                    isSelected
                      ? "border-primary ring-2 ring-primary/25"
                      : "border-border hover:border-border-strong hover:bg-surface-hover"
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {headingFont.name}
                        </span>
                        {headingFont.isDefault && (
                          <Badge variant="outline" className="text-xs px-1.5 py-0">
                            Default
                          </Badge>
                        )}
                        {isSaved && (
                          <Badge variant="secondary" className="text-xs px-1.5 py-0">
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
                        {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {headingFont.description}
                    </p>
                  </div>

                  <div
                    className="rounded-lg bg-surface-sunken px-3 py-2 text-lg leading-tight text-foreground border border-border/60 truncate"
                    style={{ fontFamily: headingFont.previewFamily }}
                  >
                    {displaySchoolName}
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
