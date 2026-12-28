"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { printHtml } from "@/lib/print-utils";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import { generateDocumentCode } from "@/lib/document-codes";
import type { Notice } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Megaphone, Plus, Trash2 as Trash, Pencil, Printer, Search, AlertCircle, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn, hasBengaliScript } from "@/lib/utils";

const AUDIENCES = [
    { value: "all", label: "All" },
    { value: "students", label: "Students" },
    { value: "parents", label: "Parents" },
    { value: "teachers", label: "Teachers" },
];

const PRIORITIES = [
    { value: "low", label: "Low" },
    { value: "normal", label: "Normal" },
    { value: "high", label: "High" },
    { value: "urgent", label: "Urgent" },
];

export default function NoticeBoardPage() {
    const [notices, setNotices] = useState<Notice[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [filterAudience, setFilterAudience] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [filterPriority, setFilterPriority] = useState("all");
    const [filterDate, setFilterDate] = useState("");
    const [deleteNoticeConfirm, setDeleteNoticeConfirm] = useState<{ open: boolean; notice: Notice | null; loading: boolean }>({
        open: false,
        notice: null,
        loading: false,
    });

    const [formData, setFormData] = useState({
        id: "",
        title: "",
        content: "",
        audience: "all",
        priority: "normal",
    });

    const loadNotices = useCallback(async () => {
        setLoadError(null);
        try {
            const url = filterAudience !== "all"
                ? `/api/administration/notice?audience=${filterAudience}`
                : "/api/administration/notice";
            const res = await fetch(url);
            if (!res.ok) {
                let errMsg = `Failed to load notices (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                throw new Error(errMsg);
            }
            const result = await res.json();
            if (!result.success) {
                throw new Error(result.error || "Failed to load notices");
            }
            setNotices(result.data || []);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load notices";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [filterAudience]);

    useEffect(() => { loadNotices(); }, [loadNotices]);

    const [formErrors, setFormErrors] = useState<{ title?: string; content?: string }>({});

    const openAddDialog = () => {
        setFormErrors({});
        setFormData({ id: "", title: "", content: "", audience: "all", priority: "normal" });
        setDialogOpen(true);
    };

    const openEditDialog = (n: Notice) => {
        setFormErrors({});
        setFormData({ id: n.id, title: n.title, content: n.content, audience: n.audience, priority: n.priority });
        setDialogOpen(true);
    };

    const handleSave = async () => {
        if (submitting) return;
        const nextErrors: { title?: string; content?: string } = {};
        if (!formData.title.trim()) {
            nextErrors.title = "Please enter a notice title.";
        }
        if (!formData.content.trim()) {
            nextErrors.content = "Please write the notice content.";
        }
        if (nextErrors.title || nextErrors.content) {
            setFormErrors(nextErrors);
            toast.error("Title and content are required");
            return;
        }
        setFormErrors({});

        setSubmitting(true);
        try {
            const res = await fetch("/api/administration/notice", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData),
            });
            if (!res.ok) {
                let errMsg = `Failed to save notice (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const result = await res.json();
            if (!result.success) { toast.error(result.error || "Failed to save notice"); return; }
            toast.success(formData.id ? "Notice updated" : "Notice created");
            setDialogOpen(false);
            loadNotices();
        } catch {
            toast.error("Failed to save notice");
        } finally {
            setSubmitting(false);
        }
    };

    const confirmDelete = async () => {
        if (!deleteNoticeConfirm.notice) return;
        setDeleteNoticeConfirm((prev) => ({ ...prev, loading: true }));
        try {
            const res = await fetch(`/api/administration/notice?id=${deleteNoticeConfirm.notice.id}`, { method: "DELETE" });
            if (!res.ok) {
                let errMsg = `Failed to delete notice (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                setDeleteNoticeConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            const result = await res.json();
            if (!result.success) {
                toast.error(result.error || "Failed to delete notice");
                setDeleteNoticeConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            toast.success("Notice deleted");
            setDeleteNoticeConfirm({ open: false, notice: null, loading: false });
            loadNotices();
        } catch {
            toast.error("Failed to delete notice");
            setDeleteNoticeConfirm((prev) => ({ ...prev, loading: false }));
        }
    };

    const handlePrintNotice = (n: Notice) => {
        void (async () => {
            try {
                const [school, { generateOfficialNoticeHtml }] = await Promise.all([
                    getCachedSchoolInfo(),
                    import("@/lib/print-document-builder"),
                ]);

                const noticeDate = new Date(n.created_at);
                const dateStr = !isNaN(noticeDate.getTime())
                    ? noticeDate.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric", timeZone: "Asia/Dhaka" })
                    : formatDhakaDate(new Date());

                const refNo = generateDocumentCode("NOT");
                const audienceText = n.audience === "all"
                    ? "All Students, Parents & Staff"
                    : `All ${n.audience.charAt(0).toUpperCase() + n.audience.slice(1)}`;

                const fullHtml = generateOfficialNoticeHtml(school, {
                    title: n.title,
                    content: n.content,
                    memoNo: refNo,
                    referenceId: n.id,
                    priority: n.priority !== "normal" ? `${n.priority.toUpperCase()} PRIORITY` : null,
                    targetAudience: audienceText,
                    publishedDate: dateStr,
                });
                printHtml(fullHtml);
            } catch {
                toast.error("Failed to prepare notice for printing. Please try again.");
            }
        })();
    };

    const filteredNotices = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return notices.filter((n) => {
            if (filterPriority !== "all" && n.priority !== filterPriority) return false;
            if (filterDate) {
                const parsedDate = n.created_at ? new Date(n.created_at) : null;
                const noticeIso =
                    parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? getDhakaDateString(parsedDate)
                        : "";
                if (noticeIso !== filterDate) return false;
            }
            if (!q) return true;
            return (
                n.title.toLowerCase().includes(q) ||
                (n.content || "").toLowerCase().includes(q)
            );
        });
    }, [notices, searchQuery, filterPriority, filterDate]);

    const hasActiveFilters = Boolean(
        searchQuery.trim() || filterAudience !== "all" || filterPriority !== "all" || filterDate
    );

    if (loading) {
        return (
            <div className="space-y-6">
                <Skeleton className="h-8 w-48" />
                <div className="grid gap-4"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <PageHeader
                icon={Megaphone}
                title="Notice Board"
                actions={
                    <Button onClick={openAddDialog} className="gap-2">
                        <Plus size={16} strokeWidth={2} /> New Notice
                    </Button>
                }
            />

            <div className="bg-card rounded-2xl border border-border shadow-[var(--shadow-card)] p-3.5 sm:p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                    <div className="lg:col-span-4 space-y-1.5">
                        <label htmlFor="admin-notice-search" className="block text-[13px] text-text-muted font-medium">Search</label>
                        <div className="relative">
                            <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <Input
                                id="admin-notice-search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search title or content..."
                                aria-label="Search notices"
                                className="pl-8"
                            />
                        </div>
                    </div>
                    <div className="lg:col-span-3 space-y-1.5">
                        <span className="block text-[13px] text-text-muted font-medium">Audience</span>
                        <Select value={filterAudience} onValueChange={setFilterAudience}>
                            <SelectTrigger className="w-full border border-input shadow-none font-medium text-foreground focus:ring-1 focus:ring-ring/30">
                                <SelectValue placeholder="Filter by audience" />
                            </SelectTrigger>
                            <SelectContent>
                                {AUDIENCES.map((a) => (<SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="lg:col-span-2 space-y-1.5">
                        <span className="block text-[13px] text-text-muted font-medium">Priority</span>
                        <Select value={filterPriority} onValueChange={setFilterPriority}>
                            <SelectTrigger className="w-full border border-input shadow-none font-medium text-foreground focus:ring-1 focus:ring-ring/30">
                                <SelectValue placeholder="All Priorities" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Priorities</SelectItem>
                                {PRIORITIES.map((p) => (<SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="lg:col-span-2 space-y-1.5">
                        <label htmlFor="admin-notice-date" className="block text-[13px] text-text-muted font-medium">Date</label>
                        <DatePicker
                            id="admin-notice-date"
                            value={filterDate}
                            onChange={setFilterDate}
                            aria-label="Filter notices by date"
                            placeholder="Filter date"
                        />
                    </div>
                    <div className="lg:col-span-1 flex justify-end">
                        {hasActiveFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="w-full lg:w-auto"
                                onClick={() => {
                                    setSearchQuery("");
                                    setFilterAudience("all");
                                    setFilterPriority("all");
                                    setFilterDate("");
                                }}
                            >
                                Reset
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>{loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadNotices()}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            {loadError && notices.length === 0 ? null : filteredNotices.length === 0 ? (
                <div className="rounded-2xl border border-border p-10 text-center bg-card shadow-[var(--shadow-card)]">
                    <div className="h-10 w-10 rounded-md bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3 mx-auto">
                        <Megaphone size={20} strokeWidth={1.8} />
                    </div>
                    <h2 className="font-semibold text-foreground text-base mb-1">
                        {notices.length === 0 ? "No notices published" : "No matching notices"}
                    </h2>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                        {notices.length === 0
                            ? "Create school-wide or group-specific circulars and announcements."
                            : "Try adjusting your search query, priority, or date filter."}
                    </p>
                    {notices.length === 0 && (
                        <Button onClick={openAddDialog} className="gap-1.5">
                            <Plus size={14} /> New Notice
                        </Button>
                    )}
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredNotices.map((n) => (
                        <Card key={n.id} className="border border-border bg-card hover:border-primary/40 transition-colors">
                            <CardHeader className="pb-2">
                                <div className="flex items-start justify-between gap-3 flex-wrap">
                                    <div className="min-w-0 flex-1">
                                        <CardTitle
                                            lang={hasBengaliScript(n.title) ? "bn" : undefined}
                                            className={cn(
                                                "text-sm font-semibold text-foreground truncate",
                                                hasBengaliScript(n.title) && "font-bengali"
                                            )}
                                        >
                                            {n.title}
                                        </CardTitle>
                                        <p className="text-[13px] text-muted-foreground mt-0.5">
                                            Posted on {formatDhakaDate(n.created_at)}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <Badge variant={n.priority === "urgent" || n.priority === "high" ? "destructive" : "secondary"} className="text-[13px] font-semibold capitalize" >
                                            {n.priority}
                                        </Badge>
                                        <Badge variant="outline" className="text-[13px] font-semibold capitalize">
                                            {n.audience}
                                        </Badge>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="pt-1 pb-3 sm:pb-4">
                                <p
                                    lang={hasBengaliScript(n.content) ? "bn" : undefined}
                                    className={cn(
                                        "text-[13.5px] text-text-muted whitespace-pre-wrap line-clamp-3 leading-relaxed",
                                        hasBengaliScript(n.content) && "font-bengali"
                                    )}
                                >
                                    {n.content}
                                </p>
                                <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 mt-3 pt-2.5 border-t border-border">
                                    <Button variant="outline" size="xs" className="w-full sm:w-auto min-h-0 h-9 sm:h-8" onClick={() => openEditDialog(n)}>
                                        <Pencil size={13} className="mr-1" /> Edit
                                    </Button>
                                    <Button variant="outline" size="xs" className="w-full sm:w-auto min-h-0 h-9 sm:h-8" onClick={() => handlePrintNotice(n)}>
                                        <Printer size={13} className="mr-1" /> Print
                                    </Button>
                                    <Button variant="ghost" size="xs" className="w-full sm:w-auto min-h-0 h-9 sm:h-8 text-destructive hover:bg-destructive/10 hover:text-destructive sm:ml-auto" onClick={() => setDeleteNoticeConfirm({ open: true, notice: n, loading: false })}>
                                        <Trash size={13} className="mr-1" /> Delete
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (open) setTimeout(() => document.getElementById("notice-title")?.focus(), 100); }}>
                <DialogContent className="sm:max-w-lg border border-border">
                    <DialogHeader>
                        <DialogTitle className="font-semibold text-base">{formData.id ? "Edit" : "Create"} Notice</DialogTitle>
                        <DialogDescription className="sr-only">
                            Enter notice title, content, target audience, and priority level.
                        </DialogDescription>
                    </DialogHeader>
                    <form noValidate onSubmit={(e) => { e.preventDefault(); handleSave(); }} className="grid gap-3.5 py-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="notice-title">Title *</Label>
                            <Input
                                id="notice-title"
                                required
                                aria-invalid={Boolean(formErrors.title)}
                                aria-describedby={formErrors.title ? "notice-title-error" : undefined}
                                value={formData.title}
                                onChange={(e) => {
                                    setFormData((p) => ({ ...p, title: e.target.value }));
                                    if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: undefined }));
                                }}
                                placeholder="Notice title"
                                className={cn(
                                    hasBengaliScript(formData.title) && "font-bengali",
                                    formErrors.title && "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                                )}
                                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("notice-content")?.focus(); }}}
                            />
                            {formErrors.title && (
                                <p id="notice-title-error" role="alert" className="text-xs text-[var(--danger-text)]">{formErrors.title}</p>
                            )}
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="notice-content">Content *</Label>
                            <Textarea
                                id="notice-content"
                                required
                                aria-invalid={Boolean(formErrors.content)}
                                aria-describedby={formErrors.content ? "notice-content-error" : undefined}
                                value={formData.content}
                                onChange={(e) => {
                                    setFormData((p) => ({ ...p, content: e.target.value }));
                                    if (formErrors.content) setFormErrors((prev) => ({ ...prev, content: undefined }));
                                }}
                                placeholder="Write the notice content..."
                                rows={5}
                                onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); handleSave(); }}}
                                className={cn(
                                    "min-h-[100px] resize-none",
                                    hasBengaliScript(formData.content) && "font-bengali",
                                    formErrors.content && "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]"
                                )}
                            />
                            {formErrors.content && (
                                <p id="notice-content-error" role="alert" className="text-xs text-[var(--danger-text)]">{formErrors.content}</p>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="notice-audience">Audience</Label>
                                <Select value={formData.audience} onValueChange={(v) => setFormData((p) => ({ ...p, audience: v }))}>
                                    <SelectTrigger id="notice-audience"><SelectValue /></SelectTrigger>
                                    <SelectContent>{AUDIENCES.map((a) => (<SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>))}</SelectContent>
                                </Select>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="notice-priority">Priority</Label>
                                <Select value={formData.priority} onValueChange={(v) => setFormData((p) => ({ ...p, priority: v }))}>
                                    <SelectTrigger id="notice-priority"><SelectValue /></SelectTrigger>
                                    <SelectContent>{PRIORITIES.map((p) => (<SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>))}</SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 mt-3 pt-2 border-t border-border">
                            <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={submitting} size="sm">
                                {submitting ? "Saving..." : formData.id ? "Update Notice" : "Create Notice"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleteNoticeConfirm.open}
                onOpenChange={(open) => setDeleteNoticeConfirm((prev) => ({ ...prev, open }))}
                title={`Delete "${deleteNoticeConfirm.notice?.title}"?`}
                description="Are you sure you want to delete this notice? This action cannot be undone."
                confirmLabel="Delete Notice"
                variant="destructive"
                loading={deleteNoticeConfirm.loading}
                onConfirm={confirmDelete}
            />
        </div>
    );
}
