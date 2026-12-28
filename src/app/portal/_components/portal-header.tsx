"use client";

import Link from "next/link";
import { Home, LogOut, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ThemeToggleButton } from "@/components/ui/theme-toggle";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatInstitutionName } from "@/lib/utils";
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
  const schoolName = formatInstitutionName(
    schoolInfo?.name,
    INSTITUTION_DEFAULTS.name
  );

  return (
    <header className="sticky top-0 z-40 w-full bg-card border-b border-border">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <InstitutionCrest
            logoUrl={schoolInfo?.logo_url}
            institutionName={schoolName}
            size="md"
          />
          <div className="min-w-0">
            <span className="gw-display block text-[15.5px] sm:text-[17.5px] text-foreground leading-tight truncate">
              {schoolName}
            </span>
            <p className="text-[13px] text-text-muted leading-tight truncate">
              Student &amp; Guardian Portal
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            asChild
            variant="ghost"
            size="default"
            className="hidden sm:inline-flex px-3 font-medium text-text-secondary hover:text-foreground gap-1.5"
          >
            <Link href="/" title="Back to Home">
              <Home className="size-3.5" strokeWidth={1.75} />
              <span>Home</span>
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
                className="max-w-[165px] sm:max-w-[205px] font-medium border-border-strong"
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
            aria-label={`View profile for ${student.name || "student"}`}
            className="flex items-center gap-2 bg-card hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] h-11 sm:h-10 px-2.5 sm:px-3 rounded-lg border border-border-strong text-xs font-medium transition-colors text-left cursor-pointer"
            title="View student profile details"
          >
            <div className="size-6.5 rounded-md bg-[var(--primary-tint)] border border-primary/20 text-primary flex items-center justify-center font-semibold text-[13px] shrink-0">
              {(() => {
                const cleaned = (student.name || "").replace(/^\[[^\]]*\]\s*/, "").trim();
                const letter = cleaned.match(/[A-Za-z0-9]/)?.[0] || student.name?.match(/[A-Za-z0-9]/)?.[0];
                return (letter || "S").toUpperCase();
              })()}
            </div>
            <div className="hidden md:block">
              <span className="text-foreground font-semibold block leading-tight">
                {student.name}
              </span>
              <span className="text-text-muted text-[13px] tabular-nums">
                {[
                  student.roll ? `Roll ${student.roll}` : "",
                  student.classes?.name || "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </button>

          <Button
            onClick={onLogout}
            variant="outline"
            size="default"
            aria-label="Sign out"
            className="font-medium gap-1.5 text-text-secondary hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)] hover:border-[var(--danger-border)]"
          >
            <LogOut className="size-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
