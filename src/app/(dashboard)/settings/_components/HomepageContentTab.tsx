"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  EMPTY_HOMEPAGE_CONTENT,
  normalizeHomepageContent,
  type HomepageContentConfig,
} from "@/config/homepage-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  SURFACE_ALERT_WARNING,
  SURFACE_CARD,
  SURFACE_LINK,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";
import { cn } from "@/lib/utils";

export interface HomepageContentTabProps {
  onOpenSchoolProfile?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  reloadSignal?: number;
}

export function HomepageContentTab({
  onOpenSchoolProfile,
  onDirtyChange,
  reloadSignal = 0,
}: HomepageContentTabProps) {
  const [savedContent, setSavedContent] = useState<HomepageContentConfig>(
    EMPTY_HOMEPAGE_CONTENT
  );
  const [draft, setDraft] = useState<HomepageContentConfig>(
    EMPTY_HOMEPAGE_CONTENT
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadContent = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/settings/homepage", {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        data?: unknown;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load homepage about section");
      }
      const normalized = normalizeHomepageContent(json.data);
      setSavedContent(normalized);
      setDraft(normalized);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load homepage about section"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContent();
  }, [loadContent, reloadSignal]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedContent),
    [draft, savedContent]
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  const handleDiscard = () => {
    setDraft(savedContent);
    toast.info("Reverted unsaved about section changes");
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleanedDraft: HomepageContentConfig = {
        about_heading: draft.about_heading.trim(),
        about_paragraphs: draft.about_paragraphs
          .map((item) => item.trim())
          .filter(Boolean),
        principles: draft.principles
          .map((item) => ({
            title: item.title.trim(),
            text: item.text.trim(),
          }))
          .filter((item) => item.title || item.text),
        branches_heading: draft.branches_heading.trim(),
        branches: draft.branches.map((item) => item.trim()).filter(Boolean),
      };

      const res = await fetch("/api/settings/homepage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleanedDraft),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        data?: unknown;
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save homepage about section");
      }
      const normalized = normalizeHomepageContent(json.data);
      setSavedContent(normalized);
      setDraft(normalized);
      toast.success("Homepage about section saved");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save homepage about section"
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-label="Loading homepage about section">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <div
          role="alert"
          className={cn(
            SURFACE_ALERT_WARNING,
            "p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          )}
        >
          <div className="flex items-start gap-2.5 text-[13.5px]">
            <AlertCircle className="size-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadContent()}
            className="h-9 px-3 rounded-lg border-border-strong bg-card text-foreground shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {/* Linked Database Sources */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className={SURFACE_SECTION_TITLE}>Synced from existing tables</h2>
            <p className="text-[13.5px] text-text-secondary mt-1">
              Institution profile, notices, grading rules, and office working days are pulled automatically from their own database tables.
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 px-3 rounded-lg border-border-strong bg-card shrink-0 self-start sm:self-auto"
          >
            <Link href="/#about" target="_blank" rel="noopener noreferrer">
              <span>Preview on homepage</span>
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Button>
        </div>
        <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13.5px]">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
            <div>
              <p className="font-semibold text-foreground">School profile</p>
              <p className="text-text-secondary">Name, crest, location, established year, contact</p>
            </div>
            {onOpenSchoolProfile ? (
              <button
                type="button"
                onClick={onOpenSchoolProfile}
                className={cn(SURFACE_LINK, "cursor-pointer shrink-0")}
              >
                Edit
              </button>
            ) : (
              <Link href="/settings?tab=school" className={cn(SURFACE_LINK, "shrink-0")}>
                Edit
              </Link>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
            <div>
              <p className="font-semibold text-foreground">Notice board</p>
              <p className="text-text-secondary">Live published notices</p>
            </div>
            <Link href="/administration/notice" className={cn(SURFACE_LINK, "shrink-0")}>
              Manage
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
            <div>
              <p className="font-semibold text-foreground">Grading rules</p>
              <p className="text-text-secondary">Live GPA table from Examinations</p>
            </div>
            <Link href="/exams" className={cn(SURFACE_LINK, "shrink-0")}>
              Manage
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
            <div>
              <p className="font-semibold text-foreground">Working &amp; office days</p>
              <p className="text-text-secondary">Live schedule from Routine Settings</p>
            </div>
            <Link href="/administration/routine/settings" className={cn(SURFACE_LINK, "shrink-0")}>
              Manage
            </Link>
          </div>
        </div>
      </section>

      {/* About Section Editor */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={SURFACE_SECTION_TITLE}>Homepage about section</h2>
          <p className="text-[13.5px] text-text-secondary mt-1">
            Edit the About heading, narrative paragraphs, principles, and branches shown on the public homepage. You can use{" "}
            <code>{"{institution_name}"}</code>, <code>{"{location}"}</code>, or{" "}
            <code>{"{established_year}"}</code> to pull live values from School Profile.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          {/* Heading */}
          <div className="space-y-1.5">
            <Label htmlFor="hp-about-heading" className="text-[13.5px] font-semibold">
              Section heading
            </Label>
            <Input
              id="hp-about-heading"
              value={draft.about_heading}
              placeholder="Enter about section heading"
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, about_heading: e.target.value }))
              }
            />
          </div>

          {/* Paragraphs */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-foreground">
                Description paragraphs
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    about_paragraphs: [...prev.about_paragraphs, ""],
                  }))
                }
                disabled={draft.about_paragraphs.length >= 8}
                className="h-8 px-2.5 rounded-lg border-border-strong bg-card gap-1"
              >
                <Plus className="size-3.5" />
                Add paragraph
              </Button>
            </div>
            <div className="space-y-2.5">
              {draft.about_paragraphs.length === 0 ? (
                <p className="text-[13px] text-text-muted">
                  No paragraphs added yet. Click &ldquo;Add paragraph&rdquo; to write your institutional overview.
                </p>
              ) : (
                draft.about_paragraphs.map((para, index) => (
                <div key={index} className="flex items-start gap-2">
                  <Textarea
                    rows={2}
                    value={para}
                    placeholder={`Paragraph ${index + 1}`}
                    aria-label={`About paragraph ${index + 1}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        about_paragraphs: prev.about_paragraphs.map((item, i) =>
                          i === index ? val : item
                        ),
                      }));
                    }}
                    className="resize-none border-border-strong bg-card"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Remove about paragraph ${index + 1}`}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        about_paragraphs: prev.about_paragraphs.filter(
                          (_, i) => i !== index
                        ),
                      }))
                    }
                    className="size-9.5 shrink-0 border-border-strong bg-card text-text-secondary hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
              )}
            </div>
          </div>

          {/* Principles */}
          <div className="space-y-2.5 pt-5 border-t border-border">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-foreground">
                Guiding principles
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    principles: [...prev.principles, { title: "", text: "" }],
                  }))
                }
                disabled={draft.principles.length >= 12}
                className="h-8 px-2.5 rounded-lg border-border-strong bg-card gap-1"
              >
                <Plus className="size-3.5" />
                Add principle
              </Button>
            </div>
            <div className="space-y-2.5">
              {draft.principles.length === 0 ? (
                <p className="text-[13px] text-text-muted">
                  No principles added yet. Click &ldquo;Add principle&rdquo; to list key highlights.
                </p>
              ) : (
                draft.principles.map((principle, index) => (
                <div
                  key={index}
                  className="grid grid-cols-1 md:grid-cols-[1fr_2fr_auto] gap-2 items-start"
                >
                  <Input
                    value={principle.title}
                    placeholder="Title"
                    aria-label={`Principle ${index + 1} title`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        principles: prev.principles.map((item, i) =>
                          i === index ? { ...item, title: val } : item
                        ),
                      }));
                    }}
                  />
                  <Input
                    value={principle.text}
                    placeholder="Short description"
                    aria-label={`Principle ${index + 1} description`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        principles: prev.principles.map((item, i) =>
                          i === index ? { ...item, text: val } : item
                        ),
                      }));
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Remove principle ${index + 1}`}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        principles: prev.principles.filter((_, i) => i !== index),
                      }))
                    }
                    className="size-9.5 shrink-0 border-border-strong bg-card text-text-secondary hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
              )}
            </div>
          </div>

          {/* Branches */}
          <div className="space-y-3 pt-5 border-t border-border">
            <div className="space-y-1.5">
              <Label htmlFor="hp-branches-heading" className="text-[13.5px] font-semibold">
                Branches heading
              </Label>
              <Input
                id="hp-branches-heading"
                value={draft.branches_heading}
                placeholder="Enter branches group heading"
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    branches_heading: e.target.value,
                  }))
                }
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-foreground">
                Campuses / branches
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    branches: [...prev.branches, ""],
                  }))
                }
                disabled={draft.branches.length >= 16}
                className="h-8 px-2.5 rounded-lg border-border-strong bg-card gap-1"
              >
                <Plus className="size-3.5" />
                Add branch
              </Button>
            </div>
            <div className="space-y-2">
              {draft.branches.length === 0 ? (
                <p className="text-[13px] text-text-muted">
                  No branches added yet. Click &ldquo;Add branch&rdquo; if your institution operates multiple campuses or wings.
                </p>
              ) : (
                draft.branches.map((branch, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={branch}
                    placeholder="Branch or campus name"
                    aria-label={`Branch ${index + 1}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        branches: prev.branches.map((item, i) =>
                          i === index ? val : item
                        ),
                      }));
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Remove branch ${index + 1}`}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        branches: prev.branches.filter((_, i) => i !== index),
                      }))
                    }
                    className="size-9.5 shrink-0 border-border-strong bg-card text-text-secondary hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
              )}
            </div>
          </div>
        </div>

        {/* Unified Footer Action Bar */}
        <div className="px-5 sm:px-6 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13.5px]">
            {isDirty ? (
              <>
                <span className="size-2 rounded-full bg-primary shrink-0" />
                <span className="font-medium text-foreground">
                  Unsaved changes in about section
                </span>
              </>
            ) : (
              <>
                <CheckCircle2
                  className="size-4 text-[var(--success)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-text-secondary">
                  All about section details saved
                </span>
              </>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                onClick={handleDiscard}
                disabled={saving}
                className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
              >
                <RotateCcw className="size-4" />
                Discard changes
              </Button>
            )}
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={!isDirty || saving}
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-4" />
              {saving ? "Saving..." : "Save about section"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
