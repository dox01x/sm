"use client";

import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  RotateCcw,
  Save,
  X,
} from "lucide-react";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  SURFACE_CARD,
  SURFACE_LINK,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";
import { cn, sanitizeLogoUrl } from "@/lib/utils";
import type { SchoolProfileState } from "./types";

export interface SchoolProfileTabProps {
  schoolInfo: SchoolProfileState;
  onChange: (updater: (prev: SchoolProfileState) => SchoolProfileState) => void;
  logoImgError: boolean;
  onLogoImgErrorChange: (hasError: boolean) => void;
  hasDummyPhone: boolean;
  isDirty: boolean;
  hasSavedSnapshot: boolean;
  saving: boolean;
  dbConnected: boolean | null;
  onSave: () => void;
  onDiscard: () => void;
}

export function SchoolProfileTab({
  schoolInfo,
  onChange,
  logoImgError,
  onLogoImgErrorChange,
  hasDummyPhone,
  isDirty,
  hasSavedSnapshot,
  saving,
  dbConnected,
  onSave,
  onDiscard,
}: SchoolProfileTabProps) {
  const showPersonalEmailTip = /@(gmail|yahoo|hotmail|outlook|live)\./i.test(
    schoolInfo.email.trim()
  );
  const previewName = schoolInfo.name.trim() || INSTITUTION_DEFAULTS.name;
  const previewMetaParts = [
    schoolInfo.established_year.trim()
      ? `Est. ${schoolInfo.established_year.trim()}`
      : null,
    schoolInfo.eiin.trim() ? `EIIN: ${schoolInfo.eiin.trim()}` : null,
    schoolInfo.school_code.trim()
      ? `Code: ${schoolInfo.school_code.trim()}`
      : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Section 1: Identity and crest */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={SURFACE_SECTION_TITLE}>Identity and crest</h2>
          <p className="text-[13.5px] text-text-secondary mt-1">
            Displayed on the public gateway, staff sidebar, and printable reports.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Crest preview & URL */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-border">
            <div className="size-16 rounded-xl border border-border bg-background flex items-center justify-center overflow-hidden shrink-0">
              {(() => {
                const safeLogoUrl = sanitizeLogoUrl(schoolInfo.logo_url);
                return safeLogoUrl && !logoImgError ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={safeLogoUrl}
                  alt={`${previewName} crest`}
                  className="size-full object-contain p-1.5"
                  onError={() => onLogoImgErrorChange(true)}
                />
                ) : (
                <ImageIcon
                  className="size-6 text-text-muted"
                  aria-hidden="true"
                />
                );
              })()}
            </div>

            <div className="flex-1 min-w-0 space-y-1.5">
              <Label
                htmlFor="logo"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Institution crest URL
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="logo"
                  name="logo_url"
                  type="url"
                  placeholder="https://... (PNG or SVG)"
                  value={schoolInfo.logo_url}
                  onChange={(e) => {
                    onLogoImgErrorChange(false);
                    const value = e.target.value;
                    onChange((prev) => ({ ...prev, logo_url: value }));
                  }}
                />
                {schoolInfo.logo_url.trim() && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Clear crest URL"
                    title="Clear crest URL"
                    onClick={() => {
                      onLogoImgErrorChange(false);
                      onChange((prev) => ({ ...prev, logo_url: "" }));
                    }}
                    className="size-11 sm:size-9.5 shrink-0 border-border-strong bg-card"
                  >
                    <X className="size-4" />
                  </Button>
                )}
              </div>
              {logoImgError ? (
                <p
                  role="alert"
                  className="text-[13px] text-[var(--warning-text)] flex items-center gap-1.5"
                >
                  <AlertCircle className="size-3.5 shrink-0" />
                  Could not load image from this URL. Check that the link is public and valid.
                </p>
              ) : (
                <p className="text-[13px] text-text-muted">
                  Direct public PNG or SVG link with a transparent background works best.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="schoolName"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Institution name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="schoolName"
                name="school_name"
                autoComplete="organization"
                placeholder="Enter institution name"
                value={schoolInfo.name}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, name: value }));
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="principalName"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Principal
              </Label>
              <Input
                id="principalName"
                name="principal_name"
                placeholder="Enter principal or headmaster name"
                value={schoolInfo.principal_name}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, principal_name: value }));
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="year"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Established year
              </Label>
              <Input
                id="year"
                name="established_year"
                inputMode="numeric"
                placeholder="2012"
                className="tabular-nums"
                value={schoolInfo.established_year}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, established_year: value }));
                }}
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-[13.5px] font-semibold text-foreground">
                Active academic session
              </span>
              <div className="min-h-11 sm:min-h-9.5 rounded-lg border border-border bg-background px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <span className="text-[14px] font-semibold text-foreground tabular-nums">
                  {schoolInfo.current_academic_year || String(new Date().getFullYear())}
                </span>
                <Link
                  href="/promotion"
                  className={cn(
                    SURFACE_LINK,
                    "min-h-8 sm:min-h-8 inline-flex items-center after:bottom-0.5!"
                  )}
                >
                  Manage in Student Promotion
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Contact and public presence */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={SURFACE_SECTION_TITLE}>Contact and public presence</h2>
          <p className="text-[13.5px] text-text-secondary mt-1">
            Official address, contact channels, and public links published on the gateway and Guardian Portal.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div className="space-y-1.5">
            <Label
              htmlFor="address"
              className="text-[13.5px] font-semibold text-foreground"
            >
              Full campus address
            </Label>
            <Textarea
              id="address"
              placeholder="Enter street, road, city, and postal details"
              value={schoolInfo.address}
              onChange={(e) => {
                const value = e.target.value;
                onChange((prev) => ({ ...prev, address: value }));
              }}
              rows={2}
              className="resize-none border-border-strong bg-card"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="phone"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Contact phone
              </Label>
              <Input
                id="phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="Enter official contact number"
                value={schoolInfo.phone}
                aria-invalid={hasDummyPhone}
                className={cn(
                  "tabular-nums",
                  hasDummyPhone &&
                    "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                )}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, phone: value }));
                }}
              />
              {hasDummyPhone && (
                <p
                  role="alert"
                  className="text-[13px] text-[var(--danger-text)] leading-snug"
                >
                  Placeholder phone number detected. Replace with the official madrasah contact number before saving.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="email"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Contact email
              </Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="Enter institutional email address"
                value={schoolInfo.email}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, email: value }));
                }}
              />
              {showPersonalEmailTip && (
                <p className="text-[13px] text-[var(--warning-text)] leading-snug">
                  Tip: Use an official institutional domain email for public pages and keep personal admin login emails separate.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="website"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Official website
              </Label>
              <Input
                id="website"
                name="website"
                type="url"
                autoComplete="url"
                placeholder="https://..."
                value={schoolInfo.website}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, website: value }));
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="admissionUrl"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Online admission portal URL
              </Label>
              <Input
                id="admissionUrl"
                name="admission_url"
                type="url"
                autoComplete="url"
                placeholder="https://..."
                value={schoolInfo.admission_url}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, admission_url: value }));
                }}
              />
              <p className="text-[13px] text-text-muted">
                Shown on the public gateway for prospective students and guardians.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Board registration and print letterhead */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={SURFACE_SECTION_TITLE}>
            Board registration and print letterhead
          </h2>
          <p className="text-[13.5px] text-text-secondary mt-1">
            Official board identifiers and header lines printed on transcripts, certificates, and receipts.
          </p>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="eiin"
                className="text-[13.5px] font-semibold text-foreground"
              >
                EIIN number
              </Label>
              <Input
                id="eiin"
                name="eiin"
                inputMode="numeric"
                placeholder="Enter EIIN number"
                className="tabular-nums"
                value={schoolInfo.eiin}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, eiin: value }));
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="schoolCode"
                className="text-[13.5px] font-semibold text-foreground"
              >
                Institution code
              </Label>
              <Input
                id="schoolCode"
                name="school_code"
                placeholder="Enter board code"
                className="tabular-nums"
                value={schoolInfo.school_code}
                onChange={(e) => {
                  const value = e.target.value;
                  onChange((prev) => ({ ...prev, school_code: value }));
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="govHeaderText"
              className="text-[13.5px] font-semibold text-foreground"
            >
              Regulatory header line
            </Label>
            <Input
              id="govHeaderText"
              name="government_text"
              placeholder="Optional regulatory or board header line"
              value={schoolInfo.government_text}
              onChange={(e) => {
                const value = e.target.value;
                onChange((prev) => ({ ...prev, government_text: value }));
              }}
            />
            <p className="text-[13px] text-text-muted">
              Printed above the institution name on official transcripts, certificates, and letterheads.
            </p>
          </div>

          {/* Live miniature print letterhead preview */}
          <div className="space-y-1.5">
            <span className="block text-[13px] font-semibold text-text-muted">
              Print letterhead preview
            </span>
            <div className="rounded-xl border border-border bg-background px-5 py-4 text-center space-y-1">
              {schoolInfo.government_text.trim() && (
                <p className="text-[13px] font-medium text-text-secondary break-words">
                  {schoolInfo.government_text.trim()}
                </p>
              )}
              <p className="gw-display text-[19px] leading-snug text-foreground break-words">
                {previewName}
              </p>
              {schoolInfo.address.trim() && (
                <p className="text-[13px] text-text-secondary max-w-xl mx-auto break-words">
                  {schoolInfo.address.trim()}
                </p>
              )}
              {previewMetaParts.length > 0 && (
                <p className="text-[13px] text-text-muted tabular-nums pt-0.5 break-words">
                  {previewMetaParts.join(" · ")}
                </p>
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
                  Unsaved changes in institution profile
                </span>
              </>
            ) : hasSavedSnapshot ? (
              <>
                <CheckCircle2
                  className="size-4 text-[var(--success)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-text-secondary">
                  All institution details saved
                </span>
              </>
            ) : (
              <span className="text-text-muted">Ready to edit</span>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            {isDirty && (
              <Button
                type="button"
                variant="outline"
                onClick={onDiscard}
                disabled={saving}
                className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
              >
                <RotateCcw className="size-4" />
                Discard changes
              </Button>
            )}
            <Button
              type="button"
              onClick={onSave}
              disabled={
                !isDirty || saving || dbConnected === false || hasDummyPhone
              }
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-4" />
              {saving ? "Saving..." : "Save institution profile"}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
