"use client";

import { useEffect, useState, useCallback } from "react";
import { printHtml } from "@/lib/print-utils";
import {
    generateOfficialNoticeHtml,
} from "@/lib/print-document-builder";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import type { Notice } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Megaphone, Plus, Trash2 as Trash, Pencil, Printer } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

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
    const [dialogOpen, setDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [filterAudience, setFilterAudience] = useState("all");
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
        try {
            const url = filterAudience !== "all"
                ? `/api/administration/notice?audience=${filterAudience}`
                : "/api/administration/notice";
            const res = await fetch(url);
            const result = await res.json();
            if (result.success) setNotices(result.data || []);
        } catch {
            toast.error("Failed to load notices");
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
        const nextErrors: { title?: string; content?: string } = {};
        if (!formData.title.trim()) nextErrors.title = "Please enter a notice title.";
        if (!formData.content.trim()) nextErrors.content = "Please write the notice content.";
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
            const result = await res.json();
            if (!result.success) { toast.error(result.error); return; }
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
            const result = await res.json();
            if (!result.success) {
                toast.error(result.error);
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
            const school = await getCachedSchoolInfo();

            const noticeDate = new Date(n.created_at);
            const dateStr = !isNaN(noticeDate.getTime())
                ? noticeDate.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })
                : new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });

            const refNo = `NOT-${new Date().getFullYear()}-${n.id.substring(0, 6).toUpperCase()}`;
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
        })();
    };

    const _priorityColor = (p: string) => {
        const map: Record<string, string> = {
            low: "bg-muted text-muted-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
            normal: "bg-muted text-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
            high: "bg-muted text-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
            urgent: "bg-red-100 text-red-700 border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
        };
        return map[p] || "";
    };

    const _audienceColor = (a: string) => {
        const map: Record<string, string> = {
            all: "bg-muted text-muted-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
            students: "bg-muted text-muted-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
            parents: "bg-muted text-muted-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
            teachers: "bg-muted text-muted-foreground border-0 rounded-md px-2 py-0.5 font-bold text-[10px] uppercase tracking-widest",
        };
        return map[a] || "";
    };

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

            <div className="bg-card rounded-lg border border-border shadow-none p-3 sm:p-4">
                <div className="flex items-center gap-3">
                    <div className="w-full sm:w-auto">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold px-1 mb-1.5">Audience</p>
                        <Select value={filterAudience} onValueChange={setFilterAudience}>
                            <SelectTrigger className="w-full sm:w-[160px] h-10 sm:h-9 border border-input bg-card shadow-none font-medium text-xs text-foreground focus:ring-1 focus:ring-ring/30">
                                <SelectValue placeholder="Filter by audience" />
                            </SelectTrigger>
                            <SelectContent>
                                {AUDIENCES.map((a) => (<SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>
            </div>

            {notices.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-10 text-center bg-card shadow-none">
                    <div className="h-10 w-10 rounded-md bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3 mx-auto">
                        <Megaphone size={20} strokeWidth={1.8} />
                    </div>
                    <h3 className="font-semibold text-foreground text-base mb-1">No notices published</h3>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">Create school-wide or group-specific circulars and announcements.</p>
                    <Button onClick={openAddDialog} className="gap-1.5 text-xs h-10 sm:h-9 rounded-md ">
                        <Plus size={14} /> New Notice
                    </Button>
                </div>
            ) : (
                <div className="space-y-3">
                    {notices.map((n) => (
                        <Card key={n.id} className="rounded-lg border border-border shadow-none bg-card hover:border-primary/40 transition-all">
                            <CardHeader className="pb-2">
                                <div className="flex items-start justify-between gap-3 flex-wrap">
                                    <div className="min-w-0 flex-1">
                                        <CardTitle className="text-sm font-semibold text-foreground truncate">{n.title}</CardTitle>
                                        <p className="text-[11px] text-muted-foreground mt-0.5">
                                            Posted on {(() => { const _d = new Date(n.created_at); return `${_d.getDate().toString().padStart(2,'0')}/${(_d.getMonth()+1).toString().padStart(2,'0')}/${_d.getFullYear()}`; })()}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <Badge variant={n.priority === "urgent" || n.priority === "high" ? "destructive" : "secondary"} className="text-[10px] uppercase font-semibold " >
                                            {n.priority}
                                        </Badge>
                                        <Badge variant="outline" className="text-[10px] uppercase font-semibold ">
                                            {n.audience}
                                        </Badge>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="pt-1 pb-3 sm:pb-4">
                                <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-3 leading-relaxed">{n.content}</p>
                                <div className="flex flex-wrap items-center gap-2 mt-3 pt-2.5 border-t border-border/50">
                                    <Button variant="outline" size="xs" className="rounded-md font-medium text-xs h-10 sm:h-8 px-3 sm:px-2.5" onClick={() => openEditDialog(n)}>
                                        <Pencil size={12} className="mr-1" /> Edit
                                    </Button>
                                    <Button variant="outline" size="xs" className="rounded-md font-medium text-xs h-10 sm:h-8 px-3 sm:px-2.5" onClick={() => handlePrintNotice(n)}>
                                        <Printer size={12} className="mr-1" /> Print
                                    </Button>
                                    <Button variant="ghost" size="xs" className="rounded-md text-destructive hover:bg-destructive/10 hover:text-destructive text-xs h-10 sm:h-8 px-3 sm:px-2.5 ml-auto" onClick={() => setDeleteNoticeConfirm({ open: true, notice: n, loading: false })}>
                                        <Trash size={12} className="mr-1" /> Delete
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (open) setTimeout(() => document.getElementById("notice-title")?.focus(), 100); }}>
                <DialogContent className="sm:max-w-lg border border-border ">
                    <DialogHeader>
                        <DialogTitle className="font-bold text-base">{formData.id ? "Edit" : "Create"} Notice</DialogTitle>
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
                                className={formErrors.title ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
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
                                className={`min-h-[100px] resize-none ${formErrors.content ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : ""}`}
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
                        <div className="flex justify-end gap-2 mt-3 pt-2 border-t border-border/50">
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
