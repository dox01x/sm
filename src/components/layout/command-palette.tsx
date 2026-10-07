"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
    Search,
    Loader2,
    GraduationCap,
    User,
    School,
    BookOpen,
    ClipboardList,
    Megaphone,
    Briefcase,
    ArrowRight,
    CornerDownLeft,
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

const StudentProfileSheet = dynamic(
    () => import("@/components/students/student-profile-sheet").then((m) => m.StudentProfileSheet),
    { ssr: false }
);
const TeacherProfileSheet = dynamic(
    () => import("@/components/teachers/teacher-profile-sheet").then((m) => m.TeacherProfileSheet),
    { ssr: false }
);
const StaffProfileSheet = dynamic(
    () => import("@/components/staff/staff-profile-sheet").then((m) => m.StaffProfileSheet),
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

export const OPEN_COMMAND_PALETTE_EVENT = "open-command-palette";

export function openCommandPalette() {
    window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
}

interface PaletteAction {
    key: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    label: string;
    hint?: string;
    group?: string;
    run: () => void;
}

export function CommandPalette() {
    const router = useRouter();
    const { role } = useUserRole();

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [loading, setLoading] = useState(false);
    const [hits, setHits] = useState<GlobalSearchHit[]>([]);
    const [activeIndex, setActiveIndex] = useState(0);
    const listRef = useRef<HTMLDivElement>(null);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    // Profile sheets
    const [studentOpen, setStudentOpen] = useState(false);
    const [studentId, setStudentId] = useState<string | null>(null);
    const [teacherOpen, setTeacherOpen] = useState(false);
    const [teacherId, setTeacherId] = useState<string | null>(null);
    const [staffOpen, setStaffOpen] = useState(false);
    const [staffId, setStaffId] = useState<string | null>(null);

    /* ── Open triggers ─────────────────────────────────────────── */
    useEffect(() => {
        const onCustom = () => setOpen(true);
        window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustom);
        return () => window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onCustom);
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

    /* ── Reset on close ────────────────────────────────────────── */
    useEffect(() => {
        if (!open) {
            setQuery("");
            setHits([]);
            setActiveIndex(0);
        }
    }, [open]);

    /* ── Role-aware navigation entries ─────────────────────────── */
    const navItems = useMemo(() => {
        const items: PaletteAction[] = [];
 for (const group of NAV_GROUPS) {
            for (const item of group.items) {
                if (role && !isNavItemVisible(role, item.href)) continue;
                const Icon = item.icon;
                items.push({
                    key: `nav-${item.href}`,
                    icon: Icon,
                    label: item.title,
                    hint: group.label.charAt(0) + group.label.slice(1).toLowerCase(),
                    group: group.label,
                    run: () => router.push(item.href),
                });
            }
        }
        return items;
    }, [role, router]);

    /* ── Search hits → actions ─────────────────────────────────── */
    const hitActions = useMemo<PaletteAction[]>(
        () =>
            hits.map((hit) => ({
                key: `${hit.type}-${hit.id}`,
                icon: typeIcons[hit.type],
                label: hit.title,
                hint: typeLabel[hit.type] + (hit.subtitle ? ` · ${hit.subtitle}` : ""),
                group: "Results",
                run: () => {
                    if (hit.type === "student") {
                        setStudentId(hit.id);
                        setStudentOpen(true);
                        setOpen(false);
                    } else if (hit.type === "teacher") {
                        setTeacherId(hit.id);
                        setTeacherOpen(true);
                        setOpen(false);
                    } else if (hit.type === "staff") {
                        setStaffId(hit.id);
                        setStaffOpen(true);
                        setOpen(false);
                    } else {
                        setOpen(false);
                        router.push(hit.href);
                    }
                },
            })),
        [hits, router]
    );

    /* ── Visible actions ───────────────────────────────────────── */
    const q = query.trim().toLowerCase();
    const visibleActions = useMemo<PaletteAction[]>(() => {
        if (!q) return navItems;
        const navMatches = navItems.filter(
            (item) =>
                item.label.toLowerCase().includes(q) ||
                (item.hint ?? "").toLowerCase().includes(q)
        );
        return [...navMatches, ...hitActions];
    }, [q, navItems, hitActions]);

    /* ── Grouped rendering order ───────────────────────────────── */
    const groups = useMemo(() => {
        const out: { label: string; actions: PaletteAction[] }[] = [];
        for (const action of visibleActions) {
            const label = q ? (action.group ?? "Results") : (action.group ?? "Navigate");
            const existing = out.find((g) => g.label === label);
            if (existing) existing.actions.push(action);
            else out.push({ label, actions: [action] });
        }
        return out;
    }, [visibleActions, q]);

    /* ── Reset active index when list changes ──────────────────── */
    useEffect(() => {
        setActiveIndex(0);
    }, [query]);

    useEffect(() => {
        if (activeIndex >= visibleActions.length) setActiveIndex(0);
    }, [visibleActions.length, activeIndex]);

    /* ── Debounced entity search against /api/search ───────────── */
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            setHits([]);
            setLoading(false);
            return;
        }
        setLoading(true);
        debounceRef.current = setTimeout(async () => {
            try {
                const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
                if (!res.ok) {
                    setHits([]);
                    return;
                }
                const data = (await res.json()) as { results?: GlobalSearchHit[] };
                setHits(data.results ?? []);
            } catch {
                setHits([]);
            } finally {
                setLoading(false);
            }
        }, 200);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [query]);

    /* ── Keyboard navigation ───────────────────────────────────── */
    const moveActive = useCallback(
        (delta: 1 | -1) => {
            setActiveIndex((prev) => {
                if (visibleActions.length === 0) return 0;
                const next = (prev + delta + visibleActions.length) % visibleActions.length;
                return next;
            });
        },
        [visibleActions.length]
    );

    useEffect(() => {
        if (!open) return;
        const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
        el?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeIndex]);

    const onKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                moveActive(1);
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                moveActive(-1);
            } else if (e.key === "Enter") {
                e.preventDefault();
                const action = visibleActions[activeIndex];
                if (action) action.run();
            }
        },
        [moveActive, visibleActions, activeIndex]
    );

    let flatIndex = -1;

    return (
        <>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent
                    className="top-[12%] translate-y-0 gap-0 p-0 sm:max-w-xl rounded-2xl overflow-hidden"
                    aria-describedby={undefined}
                >
                    <DialogHeader className="sr-only">
                        <DialogTitle>Command palette</DialogTitle>
                        <DialogDescription>
                            Search modules, students, teachers, and records.
                        </DialogDescription>
                    </DialogHeader>

                    {/* Input row */}
                    <div className="flex items-center gap-2.5 border-b border-border px-4">
                        <Search className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
                        <input
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded
                            aria-controls="command-palette-list"
                            aria-label="Search and jump to"
                            autoFocus
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={onKeyDown}
                            placeholder="Search modules, students, staff…"
                            autoComplete="off"
                            spellCheck={false}
                            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                        />
                        {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />}
                        {!loading && (
                            <kbd className="pointer-events-none select-none rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shrink-0">
                                Esc
                            </kbd>
                        )}
                    </div>

                    {/* Results */}
                    <div
                        ref={listRef}
                        id="command-palette-list"
                        role="listbox"
                        aria-label="Command results"
                        className="max-h-[min(60vh,26rem)] overflow-y-auto overscroll-contain thin-scrollbar p-2"
                    >
                        {visibleActions.length === 0 && !loading && (
                            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                                <div className="rounded-full bg-muted p-3">
                                    <Search className="h-5 w-5 text-muted-foreground" aria-hidden />
                                </div>
                                <p className="text-sm font-medium text-foreground">No matches</p>
                                <p className="text-xs text-muted-foreground max-w-[220px]">
                                    Try a different name, roll number, or module title.
                                </p>
                            </div>
                        )}

                        {groups.map((group) => (
                            <div key={group.label} className="mb-1 last:mb-0">
                                <p className="px-2 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    {group.label}
                                </p>
                                <ul role="presentation">
                                    {group.actions.map((action) => {
                                        flatIndex += 1;
                                        const index = flatIndex;
                                        const isActive = index === activeIndex;
                                        const Icon = action.icon;
                                        return (
                                            <li key={action.key}>
                                                <button
                                                    type="button"
                                                    role="option"
                                                    aria-selected={isActive}
                                                    data-active={isActive || undefined}
                                                    onMouseMove={() => setActiveIndex(index)}
                                                    onClick={() => action.run()}
                                                    className={cn(
                                                        "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-150",
                                                        isActive ? "bg-primary/10" : "hover:bg-muted/70"
                                                    )}
                                                >
                                                    <span
                                                        className={cn(
                                                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                                                            isActive
                                                                ? "border-primary/25 bg-primary/10 text-primary"
                                                                : "border-border/60 bg-muted/50 text-muted-foreground"
                                                        )}
                                                    >
                                                        <Icon className="h-4 w-4" strokeWidth={1.8} />
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className={cn("block truncate text-sm", isActive ? "font-medium text-foreground" : "text-foreground/90")}>
                                                            {action.label}
                                                        </span>
                                                        {action.hint && (
                                                            <span className="block truncate text-[11px] text-muted-foreground">
                                                                {action.hint}
                                                            </span>
                                                        )}
                                                    </span>
                                                    {isActive ? (
                                                        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                                    ) : (
                                                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-transparent" aria-hidden />
                                                    )}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ))}
                    </div>

                    {/* Footer hints */}
                    <div className="hidden sm:flex items-center gap-4 border-t border-border bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                            <kbd className="rounded border border-border bg-background px-1 font-sans">↑↓</kbd> navigate
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <kbd className="rounded border border-border bg-background px-1 font-sans">↵</kbd> open
                        </span>
                        <span className="ml-auto inline-flex items-center gap-1.5">
                            <kbd className="rounded border border-border bg-background px-1 font-sans">⌘K</kbd> toggle
                        </span>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Entity profile overlays */}
            <StudentProfileSheet
                open={studentOpen}
                onOpenChange={(o) => {
                    setStudentOpen(o);
                    if (!o) setStudentId(null);
                }}
                studentId={studentId}
                onRequestEdit={() => router.push("/students")}
                onRequestTransfer={() => router.push("/students")}
                onRequestDelete={() => router.push("/students")}
            />
            <TeacherProfileSheet
                open={teacherOpen}
                onOpenChange={(o) => {
                    setTeacherOpen(o);
                    if (!o) setTeacherId(null);
                }}
                teacherId={teacherId}
            />
            <StaffProfileSheet
                open={staffOpen}
                onOpenChange={(o) => {
                    setStaffOpen(o);
                    if (!o) setStaffId(null);
                }}
                staffId={staffId}
            />
        </>
    );
}

/** Desktop trigger — input-styled button for the top bar. */
export function SearchTrigger({ className }: { className?: string }) {
    return (
        <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search"
            className={cn(
                "flex h-[40px] w-64 xl:w-80 max-w-[320px] items-center gap-2 rounded-[6px] border border-[#CFC9BC] bg-white px-3 text-[14px] text-[#66706B]",
                "transition-colors hover:border-[#1C2321] hover:text-[#1C2321]",
                "focus-visible:outline-none focus-visible:border-[#155E47] focus-visible:ring-2 focus-visible:ring-[#155E47] focus-visible:ring-offset-2",
                className
            )}
        >
            <Search className="h-4 w-4 shrink-0 text-[#66706B]" aria-hidden />
            <span className="truncate">Search records...</span>
            <kbd className="ml-auto hidden xl:inline-block select-none rounded-[4px] border border-[#E3DFD6] bg-[#F1EEE7] px-1.5 py-0.5 text-[11px] font-mono text-[#66706B]">
                Ctrl K
            </kbd>
        </button>
    );
}

/** Mobile trigger — compact icon button. */
export function MobileSearchTrigger() {
    return (
        <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search"
            className="flex h-[40px] w-[40px] items-center justify-center rounded-[6px] text-[#66706B] transition-colors hover:bg-[#F1EEE7] hover:text-[#1C2321] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#155E47]"
        >
            <Search size={18} strokeWidth={1.8} aria-hidden />
        </button>
    );
}
