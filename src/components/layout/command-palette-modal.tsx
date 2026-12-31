"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  GraduationCap,
  User,
  School,
  BookOpen,
  BookMarked,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Megaphone,
  Briefcase,
  Calculator,
  AlertTriangle,
  Award,
  Grid2x2,
  History,
  PenLine,
  Receipt,
} from "lucide-react";
import type { GlobalSearchHit } from "@/lib/global-search-types";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { useNavFrequency } from "@/lib/hooks/use-nav-frequency";
import { isNavItemVisible } from "@/lib/rbac";
import { NAV_GROUPS } from "@/config/navigation";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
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

const QUICK_ACTION_DEFS: QuickActionDef[] = [
  {
    id: "quick-enroll",
    label: "Add student",
    icon: <GraduationCap className="h-4 w-4" />,
    description: "Admit a new student",
    href: "/students?action=new",
  },
  {
    id: "quick-attendance",
    label: ROUTE_TERMINOLOGY["/attendance"].title,
    icon: <CalendarCheck className="h-4 w-4" />,
    description: "Mark daily attendance",
    href: "/attendance",
  },
  {
    id: "quick-fee",
    label: ROUTE_TERMINOLOGY["/finance/tuition/collect"].title,
    icon: <Receipt className="h-4 w-4" />,
    description: "Record a fee payment",
    href: "/finance/tuition/collect",
  },
  {
    id: "quick-marks",
    label: ROUTE_TERMINOLOGY["/marks"].title,
    icon: <PenLine className="h-4 w-4" />,
    description: "Enter exam marks",
    href: "/marks",
  },
  {
    id: "quick-closing",
    label: ROUTE_TERMINOLOGY["/finance/daily-closing"].title,
    icon: <Calculator className="h-4 w-4" />,
    description: "Close today's cash box",
    href: "/finance/daily-closing",
  },
  {
    id: "quick-overdue",
    label: ROUTE_TERMINOLOGY["/finance/tuition/overdue"].title,
    icon: <AlertTriangle className="h-4 w-4" />,
    description: "Check unpaid fees and send SMS",
    href: "/finance/tuition/overdue",
  },
  {
    id: "quick-seat-plan",
    label: "Exam seat plan",
    icon: <Grid2x2 className="h-4 w-4" />,
    description: "Assign seats and print sheets",
    href: "/exams?tab=seatPlan",
  },
  {
    id: "quick-calendar",
    label: ROUTE_TERMINOLOGY["/administration/calendar"].title,
    icon: <CalendarDays className="h-4 w-4" />,
    description: "Events, holidays, and exam dates",
    href: "/administration/calendar",
  },
  {
    id: "quick-certificates",
    label: ROUTE_TERMINOLOGY["/certificates"].title,
    icon: <Award className="h-4 w-4" />,
    description: "Issue and verify institutional certificates",
    href: "/certificates",
  },
  {
    id: "quick-courses",
    label: ROUTE_TERMINOLOGY["/courses"].title,
    icon: <BookMarked className="h-4 w-4" />,
    description: "Manage Hifz and special courses",
    href: "/courses",
  },
  {
    id: "quick-activity-log",
    label: ROUTE_TERMINOLOGY["/settings/activity-log"].title,
    icon: <History className="h-4 w-4" />,
    description: "Inspect 3-month system audit trail",
    href: "/settings/activity-log",
  },
];

export interface CommandPaletteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPaletteModal({
  open,
  onOpenChange,
}: CommandPaletteModalProps) {
  const router = useRouter();
  const { role } = useUserRole();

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

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      onOpenChange(nextOpen);
    },
    [onOpenChange]
  );

  useEffect(() => {
    if (!open) {
      reqSeqRef.current += 1;
      setQuery("");
      setHits([]);
      setLoading(false);
      setSearchError(null);
    }
  }, [open]);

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
    }, 110);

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
  }, [role, router, handleOpenChange]);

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
  }, [role, router, handleOpenChange]);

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
    [hits, router, handleOpenChange]
  );

  const allAuthorizedHrefs = useMemo(() => {
    if (!role) return [];
    const hrefs: string[] = [];
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (isNavItemVisible(role, item.href)) hrefs.push(item.href);
      }
    }
    return hrefs;
  }, [role]);

  const frequentHrefs = useNavFrequency(role, allAuthorizedHrefs, 3);

  const frequentActions = useMemo<Action[]>(() => {
    if (!role || frequentHrefs.length === 0) return [];
    const byHref = new Map<string, Action>();
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (!isNavItemVisible(role, item.href)) continue;
        const Icon = item.icon;
        byHref.set(item.href, {
          id: `freq-${item.href}`,
          label: item.title,
          icon: <Icon className="h-4 w-4" strokeWidth={1.75} />,
          description: `Frequently used · ${group.label}`,
          group: "Frequent",
          onClick: () => {
            handleOpenChange(false);
            router.push(item.href);
          },
        });
      }
    }
    return frequentHrefs
      .map((href) => byHref.get(href))
      .filter((a): a is Action => Boolean(a));
  }, [role, frequentHrefs, router, handleOpenChange]);

  const combinedActions = useMemo<Action[]>(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      // Hick's Law + Frequency of Use: present a calm, high-signal shortlist initially
      // (Frequent + top Quick Actions); all 40+ modules remain instantly searchable.
      const freqIds = new Set(frequentHrefs);
      const curatedQuick = quickActions
        .filter((action) => {
          const def = QUICK_ACTION_DEFS.find((d) => d.id === action.id);
          return !def || !freqIds.has(def.href);
        })
        .slice(0, 5);
      return [...frequentActions, ...curatedQuick];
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
  }, [query, frequentActions, frequentHrefs, quickActions, hitActions, navActions]);

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="top-[12%] translate-y-0 gap-0 p-0 sm:max-w-xl overflow-hidden border border-border rounded-2xl shadow-[var(--shadow-modal)] bg-card"
          aria-describedby={undefined}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Quick Search</DialogTitle>
            <DialogDescription>
              Search pages, students, teachers, and staff.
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
            placeholder="Search name, roll, ID, or page"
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
