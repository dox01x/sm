"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Search,
  GraduationCap,
  User,
  School,
  BookOpen,
  ClipboardList,
  Megaphone,
  Briefcase,
  Calculator,
  AlertTriangle,
  Grid2x2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { GlobalSearchHit } from "@/lib/global-search-types";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { isNavItemVisible } from "@/lib/rbac";
import { NAV_GROUPS } from "@/config/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ActionSearchBar,
  type Action,
} from "@/components/ui/action-search-bar";

const StudentProfileSheet = dynamic(
  () =>
    import("@/components/students/student-profile-sheet").then(
      (m) => m.StudentProfileSheet
    ),
  { ssr: false }
);
const TeacherProfileSheet = dynamic(
  () =>
    import("@/components/teachers/teacher-profile-sheet").then(
      (m) => m.TeacherProfileSheet
    ),
  { ssr: false }
);
const StaffProfileSheet = dynamic(
  () =>
    import("@/components/staff/staff-profile-sheet").then(
      (m) => m.StaffProfileSheet
    ),
  { ssr: false }
);

const typeIcons = {
  student: GraduationCap,
  teacher: User,
  staff: Briefcase,
  class: School,
  subject: BookOpen,
  exam: ClipboardList,
  notice: Megaphone,
} as const;

const typeLabel: Record<GlobalSearchHit["type"], string> = {
  student: "Student",
  teacher: "Teacher",
  staff: "Staff",
  class: "Class",
  subject: "Subject",
  exam: "Exam",
  notice: "Notice",
};

interface QuickActionDef {
  id: string;
  label: string;
  description: string;
  href: string;
  icon: React.ReactNode;
}

import { ROUTE_TERMINOLOGY } from "@/config/terminology";

const QUICK_ACTION_DEFS: QuickActionDef[] = [
  {
    id: "quick-enroll",
    label: "Add Student",
    icon: <GraduationCap className="h-4 w-4" />,
    description: "Admit a new student to the academic roster",
    href: "/students?action=new",
  },
  {
    id: "quick-attendance",
    label: ROUTE_TERMINOLOGY["/attendance"].title,
    icon: <BookOpen className="h-4 w-4" />,
    description: "Mark student class attendance register",
    href: "/attendance",
  },
  {
    id: "quick-fee",
    label: ROUTE_TERMINOLOGY["/finance/tuition/collect"].title,
    icon: <ClipboardList className="h-4 w-4" />,
    description: "Receive tuition and fee payment",
    href: "/finance/tuition/collect",
  },
  {
    id: "quick-marks",
    label: ROUTE_TERMINOLOGY["/marks"].title,
    icon: <School className="h-4 w-4" />,
    description: "Enter subject marks and evaluate grades",
    href: "/marks",
  },
  {
    id: "quick-closing",
    label: ROUTE_TERMINOLOGY["/finance/daily-closing"].title,
    icon: <Calculator className="h-4 w-4" />,
    description: "Reconcile daily cash drawer and net collections",
    href: "/finance/daily-closing",
  },
  {
    id: "quick-overdue",
    label: ROUTE_TERMINOLOGY["/finance/tuition/overdue"].title,
    icon: <AlertTriangle className="h-4 w-4" />,
    description: "Inspect unpaid students and send SMS reminders",
    href: "/finance/tuition/overdue",
  },
  {
    id: "quick-seat-plan",
    label: "Exam Seat Plan",
    icon: <Grid2x2 className="h-4 w-4" />,
    description: "Open interactive seat allocator and print sheet",
    href: "/exams?tab=seatPlan",
  },
];

export const OPEN_COMMAND_PALETTE_EVENT = "open-command-palette";

export function openCommandPalette() {
  window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
}

export function CommandPalette() {
  const router = useRouter();
  const { role } = useUserRole();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hits, setHits] = useState<GlobalSearchHit[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );
  const reqSeqRef = useRef(0);

  const [studentOpen, setStudentOpen] = useState(false);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [teacherOpen, setTeacherOpen] = useState(false);
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [staffOpen, setStaffOpen] = useState(false);
  const [staffId, setStaffId] = useState<string | null>(null);

  useEffect(() => {
    const onCustom = () => setOpen(true);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustom);
    return () =>
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustom);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (e.key === "/" && !isTyping && !open) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      reqSeqRef.current += 1;
      setQuery("");
      setHits([]);
      setLoading(false);
      setSearchError(null);
    }
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const trimmed = query.trim();
    if (!open || !role || trimmed.length < 1) {
      return;
    }

    const seq = ++reqSeqRef.current;
    const controller = new AbortController();

    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted || reqSeqRef.current !== seq) return;
        if (!res.ok) {
          setHits([]);
          setSearchError(
            res.status === 429
              ? "Too many search requests. Please wait a moment."
              : "Could not search records right now."
          );
          return;
        }
        const data = (await res.json()) as { results?: GlobalSearchHit[] };
        if (!controller.signal.aborted && reqSeqRef.current === seq) {
          setSearchError(null);
          setHits(data.results ?? []);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted && reqSeqRef.current === seq) {
          setHits([]);
          setSearchError("Could not search records right now.");
        }
      } finally {
        if (!controller.signal.aborted && reqSeqRef.current === seq) {
          setLoading(false);
        }
      }
    }, 150);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      controller.abort();
    };
  }, [query, open, role]);

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    setSearchError(null);
    if (nextQuery.trim().length < 1) {
      reqSeqRef.current += 1;
      setHits([]);
      setLoading(false);
    } else if (open && role) {
      setLoading(true);
    }
  };

  const quickActions = useMemo<Action[]>(() => {
    if (!role) return [];
    return QUICK_ACTION_DEFS.filter((def) =>
      isNavItemVisible(role, def.href)
    ).map((def) => ({
      id: def.id,
      label: def.label,
      icon: def.icon,
      description: def.description,
      group: "Quick Actions",
      onClick: () => {
        handleOpenChange(false);
        router.push(def.href);
      },
    }));
  }, [role, router]);

  const navActions = useMemo<Action[]>(() => {
    if (!role) return [];
    const items: Action[] = [];
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (!isNavItemVisible(role, item.href)) continue;
        const Icon = item.icon;
        items.push({
          id: `nav-${item.href}`,
          label: item.title,
          icon: <Icon className="h-4 w-4" strokeWidth={1.75} />,
          description: group.label,
          group: group.label,
          onClick: () => {
            handleOpenChange(false);
            router.push(item.href);
          },
        });
      }
    }
    return items;
  }, [role, router]);

  const hitActions = useMemo<Action[]>(
    () =>
      hits.map((hit) => {
        const HitIcon = typeIcons[hit.type] || School;
        return {
          id: `${hit.type}-${hit.id}`,
          label: hit.title,
          icon: <HitIcon className="h-4 w-4" strokeWidth={1.75} />,
          description: hit.subtitle || typeLabel[hit.type],
          group: "Search Results",
          onClick: () => {
            if (hit.type === "student") {
              setStudentId(hit.id);
              setStudentOpen(true);
              handleOpenChange(false);
            } else if (hit.type === "teacher") {
              setTeacherId(hit.id);
              setTeacherOpen(true);
              handleOpenChange(false);
            } else if (hit.type === "staff") {
              setStaffId(hit.id);
              setStaffOpen(true);
              handleOpenChange(false);
            } else {
              handleOpenChange(false);
              router.push(hit.href);
            }
          },
        };
      }),
    [hits, router]
  );

  // Filter local navigation matches cleanly while preserving EVERY server hit verbatim
  // so phone/ID/roll search results returned by `/api/search` are never stripped out.
  const combinedActions = useMemo<Action[]>(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return [...quickActions, ...navActions];
    }

    const matchingQuick = quickActions.filter((action) => {
      const hay = `${action.label} ${action.description || ""}`.toLowerCase();
      return hay.includes(trimmed);
    });

    const matchingNav = navActions.filter((action) => {
      const hay =
        `${action.label} ${action.description || ""} ${action.group || ""}`.toLowerCase();
      return hay.includes(trimmed);
    });

    return [...hitActions, ...matchingQuick, ...matchingNav];
  }, [query, quickActions, hitActions, navActions]);

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="top-[12%] translate-y-0 gap-0 p-0 sm:max-w-xl overflow-hidden border border-border rounded-xl shadow-[var(--shadow-modal)] bg-card"
          aria-describedby={undefined}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Command Palette</DialogTitle>
            <DialogDescription>
              Search modules, students, teachers, staff, and records.
            </DialogDescription>
          </DialogHeader>

          <ActionSearchBar
            embedded
            autoFocus
            disableClientFilter
            query={query}
            onQueryChange={handleQueryChange}
            loading={loading}
            onClose={() => handleOpenChange(false)}
            actions={combinedActions}
            placeholder="Search students, roll, ID, or modules"
            emptyMessage={searchError || `No records found for "${query}"`}
          />
        </DialogContent>
      </Dialog>

      {studentOpen && (
        <StudentProfileSheet
          open={studentOpen}
          onOpenChange={(o) => {
            setStudentOpen(o);
            if (!o) setStudentId(null);
          }}
          studentId={studentId}
          onRequestEdit={(student) => {
            setStudentOpen(false);
            router.push(`/students?studentId=${encodeURIComponent(student.id)}`);
          }}
          onRequestTransfer={(student) => {
            setStudentOpen(false);
            router.push(`/students?studentId=${encodeURIComponent(student.id)}`);
          }}
          onRequestDelete={(student) => {
            setStudentOpen(false);
            router.push(`/students?studentId=${encodeURIComponent(student.id)}`);
          }}
        />
      )}
      {teacherOpen && (
        <TeacherProfileSheet
          open={teacherOpen}
          onOpenChange={(o) => {
            setTeacherOpen(o);
            if (!o) setTeacherId(null);
          }}
          teacherId={teacherId}
        />
      )}
      {staffOpen && (
        <StaffProfileSheet
          open={staffOpen}
          onOpenChange={(o) => {
            setStaffOpen(o);
            if (!o) setStaffId(null);
          }}
          staffId={staffId}
        />
      )}
    </>
  );
}

export function SearchTrigger({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Search commands and records"
      className={cn(
        "flex h-10 w-56 xl:w-72 items-center gap-2 rounded-lg border border-border-strong bg-card px-3 text-[13.5px] text-text-muted",
        "transition-colors hover:border-[var(--link)] hover:text-foreground hover:bg-surface-hover",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
        className
      )}
    >
      <Search className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
      <span className="truncate">Search records &amp; commands...</span>
      <kbd className="ml-auto hidden xl:inline-flex items-center gap-0.5 select-none rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[12.5px] text-text-muted">
        ⌘K
      </kbd>
    </button>
  );
}

export function MobileSearchTrigger() {
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label="Search commands and records"
      className="flex size-10 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-[var(--accent)] hover:text-[var(--link)] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer shrink-0"
    >
      <Search size={17} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
