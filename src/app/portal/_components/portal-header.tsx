"use client";

import { useState } from "react";
import Link from "next/link";
import { GraduationCap, Home, LogOut, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ThemeToggleButton } from "@/components/layout/header";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import type { PortalSchoolInfo, PortalStudent } from "@/lib/portal/types";

export interface PortalSiblingSummary {
  id: string;
  name: string;
  roll: string;
  student_id: string | null;
  class_name: string;
  section_name: string;
}

interface PortalHeaderProps {
  schoolInfo?: PortalSchoolInfo;
  student: PortalStudent;
  siblings?: PortalSiblingSummary[];
  switchingSibling?: boolean;
  onSwitchSibling?: (studentId: string) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

/**
 * Sticky portal masthead with home link, Light/Dark theme toggle,
 * linked sibling switcher, student profile trigger, and session sign-out.
 */
export function PortalHeader({
  schoolInfo,
  student,
  siblings = [],
  switchingSibling = false,
  onSwitchSibling,
  onOpenProfile,
  onLogout,
}: PortalHeaderProps) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const showLogo = Boolean(schoolInfo?.logo_url && schoolInfo.logo_url !== failedLogoUrl);

  return (
    <header className="sticky top-0 z-40 w-full bg-card border-b border-border">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-[60px] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {showLogo ? (
            <div className="size-10 rounded-lg border border-border bg-background overflow-hidden flex items-center justify-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={schoolInfo?.logo_url ?? ""}
                alt={schoolInfo?.name?.trim() || INSTITUTION_DEFAULTS.name}
                onError={() => setFailedLogoUrl(schoolInfo?.logo_url ?? null)}
                className="size-full object-contain p-1"
              />
            </div>
          ) : (
            <div className="size-10 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0">
              <GraduationCap className="size-5" strokeWidth={1.8} />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-semibold text-foreground leading-tight truncate">
              {schoolInfo?.name?.trim() || INSTITUTION_DEFAULTS.name}
            </h1>
            <p className="text-[11px] text-text-muted leading-tight truncate">
              Student &amp; Guardian Portal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            asChild
            variant="ghost"
            size="default"
            className="hidden sm:inline-flex h-9.5 px-3 text-xs font-medium text-text-secondary hover:text-foreground gap-1.5"
          >
            <Link href="/" title="Back to Institutional Gateway">
              <Home className="size-3.5" strokeWidth={1.75} />
              <span>Gateway</span>
            </Link>
          </Button>

          <ThemeToggleButton />

          {siblings.length > 1 && onSwitchSibling && (
            <Select
              value={student.id}
              onValueChange={(val) => {
                if (val && val !== student.id) {
                  onSwitchSibling(val);
                }
              }}
              disabled={switchingSibling}
            >
              <SelectTrigger
                size="sm"
                aria-label="Switch linked child"
                className="h-10 max-w-[165px] sm:max-w-[205px] text-xs font-medium bg-background border-border-strong/75"
              >
                <div className="flex items-center gap-1.5 truncate">
                  <Users className="size-3.5 text-primary shrink-0" strokeWidth={1.8} />
                  <SelectValue placeholder="Switch student" />
                </div>
              </SelectTrigger>
              <SelectContent align="end">
                {siblings.map((sib) => (
                  <SelectItem key={sib.id} value={sib.id} className="text-xs">
                    {sib.name} ({sib.class_name || "Class"} · R-{sib.roll})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <button
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-2 bg-background hover:bg-surface-hover h-10 px-2.5 sm:px-3 rounded-lg border border-border-strong/75 text-xs font-medium transition-colors text-left cursor-pointer"
            title="View student profile details"
          >
            <div className="size-6.5 rounded-md bg-[var(--primary-tint)] border border-primary/20 text-primary flex items-center justify-center font-semibold text-[11px] shrink-0">
              {student.name ? student.name.charAt(0).toUpperCase() : "S"}
            </div>
            <div className="hidden md:block">
              <span className="text-foreground font-semibold block leading-tight">
                {student.name}
              </span>
              <span className="text-text-muted text-[11px] font-mono">
                Roll {student.roll} · {student.classes?.name || ""}
              </span>
            </div>
          </button>

          <Button
            onClick={onLogout}
            variant="outline"
            size="default"
            className="h-10 text-xs font-medium gap-1.5 text-text-secondary hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)] hover:border-[var(--danger-border)]"
          >
            <LogOut className="size-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
