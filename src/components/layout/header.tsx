"use client";

import { usePathname, useRouter } from "next/navigation";
import { Bell, LogOut, Settings, ShieldCheck } from "lucide-react";
import { useState, useEffect, useMemo, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import { SearchTrigger } from "@/components/layout/command-palette";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { ROLE_LABELS_EN } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

const ROUTE_TITLES: Record<string, { title: string; category?: string }> = {
    "/dashboard": { title: "Dashboard", category: "Overview" },
    "/students": { title: "Students", category: "Academic" },
    "/classes": { title: "Classes & Sections", category: "Academic" },
    "/subjects": { title: "Subjects", category: "Academic" },
    "/exams": { title: "Examinations", category: "Examination" },
    "/marks": { title: "Marks Tabulation", category: "Examination" },
    "/results": { title: "Results & Marksheets", category: "Examination" },
    "/results/publish": { title: "Publish Results", category: "Examination" },
    "/attendance": { title: "Daily Attendance", category: "Administration" },
    "/promotion": { title: "Student Promotion", category: "Administration" },
    "/reports": { title: "All Reports", category: "Reports & Analytics" },
    "/reports/results": { title: "Result Analytics", category: "Reports & Analytics" },
    "/reports/students": { title: "Student Reports", category: "Reports & Analytics" },
    "/administration": { title: "Administration Hub", category: "Administration" },
    "/administration/teachers-rooms": { title: "Faculty & Teachers", category: "Academic" },
    "/administration/staff": { title: "Administrative Staff", category: "Academic" },
    "/administration/notice": { title: "Notice Board", category: "Administration" },
    "/administration/routine": { title: "Class Routine", category: "Academic" },
    "/administration/routine/settings": { title: "Routine Settings", category: "Academic" },
    "/administration/exam-schedule": { title: "Exam Schedule", category: "Examination" },
    "/administration/teacher-shift": { title: "Teacher Shifts & Duty", category: "Administration" },
    "/settings": { title: "Settings Hub", category: "System" },
    "/settings/users": { title: "User Management", category: "System" },
    "/settings/permissions": { title: "Permissions Matrix", category: "System" },
    "/finance": { title: "Finance Overview", category: "Finance" },
    "/finance/fee-structure": { title: "Fee Structures", category: "Finance" },
    "/finance/tuition/collect": { title: "Fee Collection", category: "Finance" },
    "/finance/payments": { title: "Payments & Ledger", category: "Finance" },
    "/finance/tuition/overdue": { title: "Outstanding Dues", category: "Finance" },
    "/finance/salary": { title: "Payroll Management", category: "Finance" },
    "/finance/salary/config": { title: "Teacher Salary Config", category: "Finance" },
    "/finance/salary/pay": { title: "Disburse Teacher Salary", category: "Finance" },
    "/finance/staff-salary": { title: "Staff Payroll", category: "Finance" },
    "/finance/staff-salary/config": { title: "Staff Salary Config", category: "Finance" },
    "/finance/staff-salary/pay": { title: "Staff Salary Disbursement", category: "Finance" },
    "/finance/expense": { title: "Expense Tracker", category: "Finance" },
    "/finance/income": { title: "Income Records", category: "Finance" },
    "/finance/daily-closing": { title: "Daily Cash Closing", category: "Finance" },
    "/finance/report": { title: "Financial Reports", category: "Finance" },
    "/finance/report/monthly": { title: "Monthly Financial Report", category: "Finance" },
    "/finance/report/yearly": { title: "Yearly Financial Report", category: "Finance" },
};

function getPageMeta(pathname: string | null): { title: string; category?: string } {
    if (!pathname) return { title: "Dashboard", category: "Overview" };
    if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname];
    const sorted = Object.keys(ROUTE_TITLES).sort((a, b) => b.length - a.length);
    for (const route of sorted) {
        if (pathname === route || pathname.startsWith(route + "/")) return ROUTE_TITLES[route];
    }
    return { title: "Dashboard", category: "Overview" };
}

interface NoticeData {
    id: string;
    title: string;
    content: string | null;
    created_at: string;
    priority: string | null;
}

export function NotificationPopover() {
    const supabase = useMemo(() => createClient(), []);
    const [hasNotices, setHasNotices] = useState(false);
    const [noticesList, setNoticesList] = useState<NoticeData[]>([]);
    const [noticesLoaded, setNoticesLoaded] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const { count } = await supabase
                .from("notices")
                .select("id", { count: "exact", head: true })
                .eq("is_published", true);
            if (!cancelled) setHasNotices((count ?? 0) > 0);
        })();
        return () => { cancelled = true; };
    }, [supabase]);

    const handlePopoverOpen = useCallback(async (open: boolean) => {
        if (open && !noticesLoaded) {
            const { data } = await supabase
                .from("notices")
                .select("id, title, content, created_at, priority")
                .eq("is_published", true)
                .order("created_at", { ascending: false })
                .limit(5);
            setNoticesList((data as NoticeData[] | null) || []);
            setNoticesLoaded(true);
        }
    }, [supabase, noticesLoaded]);

    return (
        <Popover onOpenChange={handlePopoverOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    className="relative size-[40px] flex items-center justify-center rounded-[6px] text-[#66706B] hover:text-[#1C2321] hover:bg-[#F1EEE7] transition-colors"
                    aria-label={hasNotices ? "Notifications, has new items" : "Notifications"}
                >
                    <Bell size={18} strokeWidth={1.7} aria-hidden="true" />
                    {hasNotices && (
                        <span
                            className="absolute top-2 right-2 size-2 bg-[#B3382C] rounded-full ring-2 ring-white"
                            aria-hidden="true"
                        />
                    )}
                </button>
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={6} className="w-[calc(100vw-24px)] max-w-80 sm:w-80 p-0 overflow-hidden shadow-[0_4px_16px_rgba(28,35,33,0.12)] border border-[#E3DFD6] z-50 mr-2 sm:mr-0 rounded-[8px] bg-white">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[#E3DFD6] bg-[#F1EEE7]">
                    <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-[14px] text-[#1C2321]">Notifications</h3>
                        <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                            {noticesList.length || (hasNotices ? "New" : "0")}
                        </Badge>
                    </div>
                    <Link
                        href="/administration/notice"
                        className="text-[12px] font-medium text-[#155E47] hover:underline"
                    >
                        View all
                    </Link>
                </div>
                <div className="max-h-[300px] overflow-y-auto thin-scrollbar">
                    {noticesList.length === 0 ? (
                        <div className="p-8 text-center text-sm text-[#66706B]">
                            {noticesLoaded ? "No active notices" : "Checking notices…"}
                        </div>
                    ) : (
                        <div className="divide-y divide-[#E3DFD6]">
                            {noticesList.map((n) => (
                                <div key={n.id} className="px-4 py-3 hover:bg-[#FAF8F3] transition-colors">
                                    <div className="flex items-start justify-between gap-2 mb-1">
                                        <h4 className="text-[13px] font-medium leading-snug text-[#1C2321] line-clamp-1">{n.title}</h4>
                                        <span className="text-[11px] text-[#66706B] whitespace-nowrap shrink-0">
                                            {new Date(n.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                                        </span>
                                    </div>
                                    {n.content && (
                                        <p className="text-xs text-[#66706B] line-clamp-2 leading-relaxed">
                                            {n.content}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    );
}

export function UserDropdown() {
    const router = useRouter();
    const supabase = useMemo(() => createClient(), []);
    const { email, fullName, role } = useUserRole();

    const displayName = fullName || email?.split("@")[0] || "Account";
    const roleLabel = role ? ROLE_LABELS_EN[role] : "User";

    const handleSignOut = useCallback(async () => {
        await supabase.auth.signOut();
        toast.success("Signed out successfully");
        router.push("/login");
        router.refresh();
    }, [supabase, router]);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    type="button"
                    className="size-[32px] rounded-[4px] bg-[#E4EFE9] border border-[#BBD8C5] hover:border-[#155E47] flex items-center justify-center text-xs font-semibold text-[#155E47] transition-colors"
                    aria-label="Account menu"
                >
                    {displayName.charAt(0).toUpperCase()}
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} className="w-56 p-1.5 shadow-[0_4px_16px_rgba(28,35,33,0.12)] border-[#E3DFD6] z-50 mr-2 sm:mr-0 rounded-[8px] bg-white">
                <div className="px-3 py-2 bg-[#F1EEE7] rounded-[4px] mb-1">
                    <p className="font-semibold text-[13px] text-[#1C2321] truncate">{displayName}</p>
                    {email && <p className="text-[11px] text-[#66706B] truncate mt-0.5">{email}</p>}
                    <div className="mt-1.5">
                        <Badge variant="outline" className="text-[11px] font-normal bg-white">
                            <ShieldCheck size={12} className="text-[#1D6B3F] mr-1" /> {roleLabel}
                        </Badge>
                    </div>
                </div>

                <DropdownMenuItem asChild className="cursor-pointer text-[13px]">
                    <Link href="/settings" className="flex items-center gap-2">
                        <Settings size={15} strokeWidth={1.5} />
                        Settings & Preferences
                    </Link>
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                    onClick={() => void handleSignOut()}
                    variant="destructive"
                    className="gap-2 cursor-pointer text-[13px]"
                >
                    <LogOut size={15} strokeWidth={1.5} />
                    Sign Out
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function Header() {
    const pathname = usePathname();
    const meta = getPageMeta(pathname);

    return (
        <header className="flex bg-white border-b border-[#E3DFD6] h-[56px] px-4 lg:px-6 items-center justify-between gap-3 sticky top-0 z-30 shrink-0">
            <div className="min-w-0 flex items-center gap-2">
                {meta.category && (
                    <>
                        <span className="hidden sm:inline text-[13px] font-medium text-[#66706B]">{meta.category}</span>
                        <span className="hidden sm:inline text-[#CFC9BC] text-[13px]">/</span>
                    </>
                )}
                <h2 className="text-[14px] sm:text-[15px] font-semibold text-[#1C2321] truncate">{meta.title}</h2>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0 justify-end">
                <SearchTrigger />
                <NotificationPopover />
                <UserDropdown />
            </div>
        </header>
    );
}
