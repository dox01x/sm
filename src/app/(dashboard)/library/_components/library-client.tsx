"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookMarked,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { getDhakaDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string;
  category: string;
  shelf_code: string;
  total_copies: number;
  available_copies: number;
}

interface BookIssue {
  id: string;
  book_id: string;
  borrower_type: string;
  borrower_name: string;
  issue_date: string;
  due_date: string;
  return_date?: string | null;
  status: "issued" | "returned" | "lost";
  fine_amount: number;
  library_books?: { title?: string; author?: string; shelf_code?: string } | null;
}

interface BriefStudent {
  id: string;
  name: string;
  roll: string;
  classes?: { name?: string } | null;
}

interface BriefTeacher {
  id: string;
  name: string;
}

export function LibraryClient() {
  const todayIso = useMemo(() => getDhakaDateString(), []);
  const defaultDueIso = useMemo(() => {
    const dt = new Date(`${todayIso}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + 14);
    return dt.toISOString().slice(0, 10);
  }, [todayIso]);
  const [tab, setTab] = useState<"catalog" | "circulation">("catalog");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [books, setBooks] = useState<Book[]>([]);
  const [issues, setIssues] = useState<BookIssue[]>([]);
  const [students, setStudents] = useState<BriefStudent[]>([]);
  const [teachers, setTeachers] = useState<BriefTeacher[]>([]);

  // Add book modal
  const [bookOpen, setBookOpen] = useState(false);
  const [bTitle, setBTitle] = useState("");
  const [bAuthor, setBAuthor] = useState("");
  const [bIsbn, setBIsbn] = useState("");
  const [bCategory, setBCategory] = useState("Islamic Studies");
  const [bShelf, setBShelf] = useState("");
  const [bCopies, setBCopies] = useState("5");

  // Issue book modal
  const [issueOpen, setIssueOpen] = useState(false);
  const [iBookId, setIBookId] = useState("");
  const [iBorrowerType, setIBorrowerType] = useState<"student" | "teacher" | "staff">("student");
  const [iStudentId, setIStudentId] = useState("");
  const [iTeacherId, setITeacherId] = useState("");
  const [iBorrowerName, setIBorrowerName] = useState("");
  const [iDueDate, setIDueDate] = useState(defaultDueIso);

  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/library", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to load library");
      setBooks((json.books ?? []) as Book[]);
      setIssues((json.issues ?? []) as BookIssue[]);
      setStudents((json.students ?? []) as BriefStudent[]);
      setTeachers((json.teachers ?? []) as BriefTeacher[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load library");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.isbn.toLowerCase().includes(q)
    );
  }, [books, search]);

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return issues;
    return issues.filter(
      (i) =>
        i.borrower_name.toLowerCase().includes(q) ||
        (i.library_books?.title || "").toLowerCase().includes(q)
    );
  }, [issues, search]);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "book",
          title: bTitle.trim(),
          author: bAuthor.trim(),
          isbn: bIsbn.trim(),
          category: bCategory.trim(),
          shelf_code: bShelf.trim(),
          total_copies: Number(bCopies || 1),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to add book");
      toast.success("Book added to library catalog");
      setBookOpen(false);
      setBTitle("");
      setBAuthor("");
      setBIsbn("");
      setBShelf("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add book");
    } finally {
      setSaving(false);
    }
  };

  const handleIssueBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iBookId) {
      toast.error("Please select an available book");
      return;
    }
    let resolvedName = iBorrowerName.trim();
    if (iBorrowerType === "student" && iStudentId) {
      const st = students.find((s) => s.id === iStudentId);
      if (st) resolvedName = `${st.name} (Roll ${st.roll})`;
    } else if (iBorrowerType === "teacher" && iTeacherId) {
      const tc = teachers.find((t) => t.id === iTeacherId);
      if (tc) resolvedName = tc.name;
    }
    if (!resolvedName) {
      toast.error("Select or enter the borrower name");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "issue",
          book_id: iBookId,
          borrower_type: iBorrowerType,
          student_id: iBorrowerType === "student" ? iStudentId || null : null,
          teacher_id: iBorrowerType === "teacher" ? iTeacherId || null : null,
          borrower_name: resolvedName,
          due_date: iDueDate,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to issue book");
      toast.success("Book issued successfully");
      setIssueOpen(false);
      setIStudentId("");
      setITeacherId("");
      setIBorrowerName("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to issue book");
    } finally {
      setSaving(false);
    }
  };

  const handleReturn = async (issueId: string) => {
    try {
      const res = await fetch("/api/library", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issue_id: issueId, status: "returned", fine_amount: 0 }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Return failed");
      toast.success("Book marked as returned");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Return failed");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/library"].title}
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
              variant={books.length === 0 ? "default" : "outline"}
              size="sm"
              onClick={() => setBookOpen(true)}
              className={books.length === 0 ? SURFACE_MASTHEAD_PRIMARY : SURFACE_MASTHEAD_OUTLINE}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add book</span>
            </Button>
            {books.length > 0 && (
              <Button
                type="button"
                size="sm"
                onClick={() => setIssueOpen(true)}
                className={SURFACE_MASTHEAD_PRIMARY}
              >
                <BookMarked className="size-4" aria-hidden="true" />
                <span>Issue book</span>
              </Button>
            )}
          </>
        }
      />

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SegmentedControl<"catalog" | "circulation">
            ariaLabel="Library view mode"
            size="sm"
            value={tab}
            onValueChange={setTab}
            options={[
              { value: "catalog", label: "Book Catalog" },
              { value: "circulation", label: "Issued & Returned" },
            ]}
          />

          <div className="relative w-full sm:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, author, borrower"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : tab === "catalog" ? (
            filteredBooks.length === 0 ? (
              <div className="py-14 text-center px-6">
                <BookMarked className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-[15px] font-medium text-foreground">No books in catalog yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Title & Author</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Shelf / ISBN</th>
                      <th className="py-3 px-4 text-right">Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {filteredBooks.map((b) => (
                      <tr key={b.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{b.title}</div>
                          <div className="text-[12.5px] text-text-secondary">{b.author || "—"}</div>
                        </td>
                        <td className="py-3 px-4 text-text-secondary">{b.category}</td>
                        <td className="py-3 px-4 text-[13px] text-text-muted tabular-nums">
                          {[b.shelf_code ? `Shelf ${b.shelf_code}` : null, b.isbn].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums">
                          {b.available_copies} / {b.total_copies}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredIssues.length === 0 ? (
            <div className="py-14 text-center text-text-secondary">No book issue records found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Book</th>
                    <th className="py-3 px-4">Borrower</th>
                    <th className="py-3 px-4">Issue / Due Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {filteredIssues.map((iss) => {
                    const isOverdue = iss.status === "issued" && iss.due_date < todayIso;
                    return (
                      <tr key={iss.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4 font-medium text-foreground">
                          {iss.library_books?.title || "Book"}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground">{iss.borrower_name}</div>
                          <div className="text-[12px] text-text-muted capitalize">{iss.borrower_type}</div>
                        </td>
                        <td className="py-3 px-4 text-[13px] tabular-nums text-text-secondary">
                          {iss.issue_date} → {iss.due_date}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={
                              isOverdue
                                ? "destructive"
                                : iss.status === "returned"
                                  ? "success"
                                  : "secondary"
                            }
                            className="capitalize"
                          >
                            {isOverdue ? "Overdue" : iss.status}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {iss.status === "issued" ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => handleReturn(iss.id)}>
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              <span>Mark returned</span>
                            </Button>
                          ) : (
                            <span className="text-[12.5px] text-text-muted tabular-nums">
                              {iss.return_date || "Returned"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Book Dialog */}
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add book to library</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddBook} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="b-title">Book Title</Label>
              <Input id="b-title" value={bTitle} onChange={(e) => setBTitle(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="b-author">Author</Label>
                <Input id="b-author" value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-cat">Category</Label>
                <Input id="b-cat" value={bCategory} onChange={(e) => setBCategory(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="b-isbn">ISBN</Label>
                <Input id="b-isbn" value={bIsbn} onChange={(e) => setBIsbn(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-shelf">Shelf Code</Label>
                <Input id="b-shelf" value={bShelf} onChange={(e) => setBShelf(e.target.value)} placeholder="A-02" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-copies">Copies</Label>
                <Input
                  id="b-copies"
                  type="number"
                  min="1"
                  max="1000"
                  value={bCopies}
                  onChange={(e) => setBCopies(e.target.value)}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBookOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Save book</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Issue Book Dialog */}
      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Issue library book</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleIssueBook} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="i-book">Book</Label>
              <Select
                value={iBookId || undefined}
                onValueChange={setIBookId}
              >
                <SelectTrigger id="i-book" aria-label="Book">
                  <SelectValue placeholder="Select available book" />
                </SelectTrigger>
                <SelectContent>
                  {books
                    .filter((b) => b.available_copies > 0)
                    .map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.title} ({b.available_copies} available)
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="i-type">Borrower Type</Label>
                <Select
                  value={iBorrowerType}
                  onValueChange={(v) => setIBorrowerType(v as typeof iBorrowerType)}
                >
                  <SelectTrigger id="i-type" aria-label="Borrower Type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="student">Student</SelectItem>
                    <SelectItem value="teacher">Teacher</SelectItem>
                    <SelectItem value="staff">Office Staff</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="i-due">Return due date</Label>
                <DatePicker
                  id="i-due"
                  min={todayIso}
                  value={iDueDate}
                  onChange={setIDueDate}
                  required
                />
              </div>
            </div>
            {iBorrowerType === "student" ? (
              <div className="space-y-1.5">
                <Label htmlFor="i-stu">Student</Label>
                <Select
                  value={iStudentId || undefined}
                  onValueChange={setIStudentId}
                >
                  <SelectTrigger id="i-stu" aria-label="Student">
                    <SelectValue placeholder="Select student" />
                  </SelectTrigger>
                  <SelectContent>
                    {students.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.classes?.name || "Class"} · Roll {s.roll})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : iBorrowerType === "teacher" ? (
              <div className="space-y-1.5">
                <Label htmlFor="i-tch">Teacher</Label>
                <Select
                  value={iTeacherId || undefined}
                  onValueChange={setITeacherId}
                >
                  <SelectTrigger id="i-tch" aria-label="Teacher">
                    <SelectValue placeholder="Select teacher" />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="i-name">Borrower Name</Label>
                <Input
                  id="i-name"
                  value={iBorrowerName}
                  onChange={(e) => setIBorrowerName(e.target.value)}
                  required
                />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIssueOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Issue book</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
