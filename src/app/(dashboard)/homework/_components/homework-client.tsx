"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookCopy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { cn } from "@/lib/utils";

interface MaterialItem {
  id: string;
  material_type: "homework" | "syllabus" | "lesson_plan";
  class_id: string;
  section_id?: string | null;
  subject_id?: string | null;
  title: string;
  description: string;
  due_date?: string | null;
  academic_year?: string;
  attachment_url?: string;
  is_published: boolean;
  created_by_name?: string;
  created_at: string;
  classes?: { id: string; name: string } | null;
  sections?: { id: string; name: string } | null;
  subjects?: { id: string; name: string } | null;
}

interface OptionItem {
  id: string;
  name: string;
  class_id?: string;
}

const TYPE_LABEL: Record<string, string> = {
  homework: "Homework",
  syllabus: "Syllabus",
  lesson_plan: "Lesson Plan",
};

export function HomeworkClient() {
  const [activeType, setActiveType] = useState<"all" | "homework" | "syllabus" | "lesson_plan">("all");
  const [classFilter, setClassFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [classes, setClasses] = useState<OptionItem[]>([]);
  const [sections, setSections] = useState<OptionItem[]>([]);
  const [subjects, setSubjects] = useState<OptionItem[]>([]);

  // Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [mType, setMType] = useState<"homework" | "syllabus" | "lesson_plan">("homework");
  const [mClassId, setMClassId] = useState("");
  const [mSectionId, setMSectionId] = useState("");
  const [mSubjectId, setMSubjectId] = useState("");
  const [mTitle, setMTitle] = useState("");
  const [mDesc, setMDesc] = useState("");
  const [mDueDate, setMDueDate] = useState("");
  const [mLink, setMLink] = useState("");
  const [mPublished, setMPublished] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/homework", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to load materials");
      setMaterials((json.materials ?? []) as MaterialItem[]);
      setClasses((json.classes ?? []) as OptionItem[]);
      setSections((json.sections ?? []) as OptionItem[]);
      setSubjects((json.subjects ?? []) as OptionItem[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load materials");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (activeType !== "all" && m.material_type !== activeType) return false;
      if (classFilter !== "all" && m.class_id !== classFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        (m.subjects?.name || "").toLowerCase().includes(q) ||
        (m.classes?.name || "").toLowerCase().includes(q)
      );
    });
  }, [materials, activeType, classFilter, searchQuery]);

  const classSections = useMemo(
    () => sections.filter((s) => s.class_id === mClassId),
    [sections, mClassId]
  );
  const classSubjects = useMemo(
    () => subjects.filter((s) => s.class_id === mClassId),
    [subjects, mClassId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mClassId) {
      toast.error("Please select a class");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          material_type: mType,
          class_id: mClassId,
          section_id: mSectionId || null,
          subject_id: mSubjectId || null,
          title: mTitle.trim(),
          description: mDesc.trim(),
          due_date: mDueDate || null,
          attachment_url: mLink.trim(),
          is_published: mPublished,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to publish");
      toast.success(`${TYPE_LABEL[mType]} published`);
      setCreateOpen(false);
      setMTitle("");
      setMDesc("");
      setMDueDate("");
      setMLink("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to publish");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/homework?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete");
      toast.success("Item deleted");
      setMaterials((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/homework"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              className={SURFACE_MASTHEAD_PRIMARY}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Post material</span>
            </Button>
          </>
        }
      />

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl<"all" | "homework" | "syllabus" | "lesson_plan">
              ariaLabel="Filter by material category"
              size="sm"
              value={activeType}
              onValueChange={setActiveType}
              options={[
                { value: "all", label: "All" },
                { value: "homework", label: "Homework" },
                { value: "syllabus", label: "Syllabus" },
                { value: "lesson_plan", label: "Lesson Plans" },
              ]}
            />

            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger size="sm" aria-label="Filter by class" className="w-[165px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Classes</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, subject, class"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* List */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <BookCopy className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No academic materials posted</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((m) => (
                <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">{TYPE_LABEL[m.material_type]}</Badge>
                      <span className="text-[13px] font-medium text-primary">
                        {m.classes?.name || "Class"}
                        {m.sections?.name ? ` (${m.sections.name})` : ""}
                        {m.subjects?.name ? ` · ${m.subjects.name}` : ""}
                      </span>
                      {m.due_date && (
                        <span className="text-[12.5px] text-text-muted tabular-nums">
                          Due: {m.due_date}
                        </span>
                      )}
                    </div>
                    <h3 className="text-[15px] font-semibold text-foreground">{m.title}</h3>
                    <p className="text-[13.5px] text-text-secondary whitespace-pre-wrap leading-relaxed">
                      {m.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[12px] text-text-muted">
                      <span>Posted by {m.created_by_name || "Teacher"}</span>
                      <span className="tabular-nums">{m.created_at?.slice(0, 10)}</span>
                      {m.attachment_url && /^https?:\/\//i.test(m.attachment_url) && (
                        <a
                          href={m.attachment_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
                        >
                          <ExternalLink className="size-3" />
                          Resource Link
                        </a>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(m.id)}
                    aria-label="Delete item"
                  >
                    <Trash2 className="size-4 text-text-muted hover:text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Post Material Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Post homework, syllabus, or lesson plan</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="m-type">Category</Label>
                <Select
                  value={mType}
                  onValueChange={(v) => setMType(v as typeof mType)}
                >
                  <SelectTrigger id="m-type" aria-label="Category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="homework">Homework</SelectItem>
                    <SelectItem value="syllabus">Syllabus</SelectItem>
                    <SelectItem value="lesson_plan">Lesson Plan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-due">Due date (optional)</Label>
                <DatePicker
                  id="m-due"
                  value={mDueDate}
                  onChange={setMDueDate}
                  placeholder="Optional due date"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="m-class">Class</Label>
                <Select
                  value={mClassId || undefined}
                  onValueChange={(val) => {
                    setMClassId(val);
                    setMSectionId("");
                    setMSubjectId("");
                  }}
                >
                  <SelectTrigger id="m-class" aria-label="Class">
                    <SelectValue placeholder="Select class" />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-sec">Section</Label>
                <Select
                  value={mSectionId || "_all"}
                  onValueChange={(v) => setMSectionId(v === "_all" ? "" : v)}
                >
                  <SelectTrigger id="m-sec" aria-label="Section">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_all">All Sections</SelectItem>
                    {classSections.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-sub">Subject</Label>
                <Select
                  value={mSubjectId || "_none"}
                  onValueChange={(v) => setMSubjectId(v === "_none" ? "" : v)}
                >
                  <SelectTrigger id="m-sub" aria-label="Subject">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">General</SelectItem>
                    {classSubjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-title">Title</Label>
              <Input
                id="m-title"
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                placeholder="e.g. Arabic Grammar Exercise — Chapter 4"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-desc">Details & Instructions</Label>
              <Textarea
                id="m-desc"
                rows={4}
                value={mDesc}
                onChange={(e) => setMDesc(e.target.value)}
                required
                placeholder="Write assignment instructions, chapter coverage, or syllabus breakdown"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-link">Attachment / Document URL (Optional)</Label>
              <Input
                id="m-link"
                type="url"
                value={mLink}
                onChange={(e) => setMLink(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <div className="flex items-center gap-2.5">
              <Checkbox
                id="m-published"
                checked={mPublished}
                onCheckedChange={(checked) => setMPublished(checked === true)}
              />
              <Label htmlFor="m-published" className="font-normal cursor-pointer">
                Visible to Guardians in Guardian Portal
              </Label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Publish</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
