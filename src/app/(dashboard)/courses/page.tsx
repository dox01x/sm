"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BookMarked, Loader2, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { SURFACE_CARD } from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { compareStudentRoll } from "@/lib/class-normalization";
import { createClient } from "@/lib/supabase/client";
import { getDhakaDateString } from "@/lib/date-utils";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { cn } from "@/lib/utils";

const COURSE_TABS: Tab[] = [
  { id: "courses", label: "Courses" },
  { id: "enroll", label: "Course enrollment" },
  { id: "fees", label: "Generate course fees" },
  { id: "attendance", label: "Course attendance" },
  { id: "exams", label: "Exams & results" },
];

interface CourseRow {
  id: string;
  name: string;
  code: string | null;
  admission_fee: number;
  monthly_fee: number;
  status: string;
  active_students: number;
}

interface EnrollmentRow {
  id: string;
  course_id: string;
  student_id: string;
  start_date: string;
  fees_start_month: number;
  courses?: { name: string } | null;
  students?: { name: string; student_id?: string | null; roll?: string | null } | null;
}

interface CourseExamRow {
  id: string;
  name: string;
  exam_date: string | null;
  full_marks: number;
  pass_marks: number;
  courses?: { name: string } | null;
}

export default function CoursesPage() {
  const supabase = useMemo(() => createClient(), []);
  const { role } = useUserRole();
  const canManageCourses = role === "super_admin" || role === "admin";
  const visibleTabs = useMemo(
    () => (canManageCourses ? COURSE_TABS : COURSE_TABS.filter((t) => t.id !== "fees")),
    [canManageCourses]
  );
  const [tab, setTab] = useState("courses");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  const [exams, setExams] = useState<CourseExamRow[]>([]);
  const [students, setStudents] = useState<Array<{ id: string; name: string; student_id: string | null; roll: string }>>([]);

  // Create Course dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [cName, setCName] = useState("");
  const [cCode, setCCode] = useState("");
  const [cAdmFee, setCAdmFee] = useState("0");
  const [cMonFee, setCMonFee] = useState("0");

  // Enroll form
  const [enrollCourseId, setEnrollCourseId] = useState("");
  const [enrollStudentId, setEnrollStudentId] = useState("");
  const [enrollStartDate, setEnrollStartDate] = useState(getDhakaDateString());
  const [enrollStartMonth, setEnrollStartMonth] = useState("1");

  // Fee generation form
  const [feeCourseId, setFeeCourseId] = useState("");
  const [feeKind, setFeeKind] = useState<"monthly" | "admission">("monthly");
  const [feeMonth, setFeeMonth] = useState(String(new Date().getMonth() + 1));

  // Attendance form
  const [attCourseId, setAttCourseId] = useState("");
  const [attDate, setAttDate] = useState(getDhakaDateString());
  const [attStatus, setAttStatus] = useState<Record<string, "P" | "A" | "L" | "LV">>({});

  // Exam form
  const [examCourseId, setExamCourseId] = useState("");
  const [examName, setExamName] = useState("");
  const [examDate, setExamDate] = useState(getDhakaDateString());
  const [examFull, setExamFull] = useState("100");
  const [examPass, setExamPass] = useState("33");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, eRes, xRes] = await Promise.all([
        fetch("/api/courses"),
        fetch("/api/courses?view=enrollments"),
        fetch("/api/courses?view=exams"),
      ]);
      const [cJson, eJson, xJson] = (await Promise.all([
        cRes.json().catch(() => ({})),
        eRes.json().catch(() => ({})),
        xRes.json().catch(() => ({})),
      ])) as [
        { courses?: CourseRow[]; error?: string },
        { enrollments?: EnrollmentRow[]; error?: string },
        { exams?: CourseExamRow[]; error?: string },
      ];
      if (!cRes.ok || !eRes.ok || !xRes.ok) {
        const msg =
          cJson.error ||
          eJson.error ||
          xJson.error ||
          "Failed to load course records.";
        toast.error(msg);
      }
      if (cRes.ok) {
        const list = cJson.courses ?? [];
        setCourses(list);
        if (list[0]?.id) {
          setEnrollCourseId((p) => p || list[0].id);
          setFeeCourseId((p) => p || list[0].id);
          setAttCourseId((p) => p || list[0].id);
          setExamCourseId((p) => p || list[0].id);
        }
      }
      if (eRes.ok) {
        setEnrollments(eJson.enrollments ?? []);
      }
      if (xRes.ok) {
        setExams(xJson.exams ?? []);
      }
    } catch {
      toast.error("Failed to load courses. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    void (async () => {
      try {
        const { data, error } = await supabase
          .from("students")
          .select("id, name, student_id, roll")
          .order("name")
          .limit(500);
        if (error) {
          toast.error("Failed to load students list.");
          return;
        }
        setStudents(
          (((data as Array<{ id: string; name: string; student_id: string | null; roll: string }>) ?? []).sort(
            (a, b) => compareStudentRoll(a.roll, b.roll)
          ))
        );
      } catch {
        toast.error("Failed to load students list.");
      }
    })();
  }, [loadAll, supabase]);

  const handleCreateCourse = async () => {
    if (submitting) return;
    if (!cName.trim()) {
      toast.error("Enter a course name");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_course",
          name: cName.trim(),
          code: cCode.trim() || null,
          admission_fee: Number(cAdmFee) || 0,
          monthly_fee: Number(cMonFee) || 0,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to create course");
        return;
      }
      toast.success("Course created");
      setCreateOpen(false);
      setCName("");
      setCCode("");
      await loadAll();
    } catch {
      toast.error("Failed to create course. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnroll = async () => {
    if (submitting) return;
    if (!enrollCourseId || !enrollStudentId) {
      toast.error("Select both course and student");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enroll",
          course_id: enrollCourseId,
          student_id: enrollStudentId,
          start_date: enrollStartDate,
          fees_start_month: Number(enrollStartMonth) || 1,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to enroll");
        return;
      }
      toast.success("Student enrolled in course");
      setEnrollStudentId("");
      await loadAll();
    } catch {
      toast.error("Failed to enroll student. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateFees = async () => {
    if (submitting || !feeCourseId) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_fees",
          course_id: feeCourseId,
          fee_kind: feeKind,
          month: Number(feeMonth) || 1,
          year: new Date().getFullYear(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; created?: number; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Fee generation failed");
        return;
      }
      toast.success(`Generated ${json.created ?? 0} course fee due(s)`);
    } catch {
      toast.error("Fee generation failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const attEnrolled = enrollments.filter((e) => e.course_id === attCourseId);

  const handleSaveAttendance = async () => {
    if (submitting || !attCourseId || attEnrolled.length === 0) return;
    setSubmitting(true);
    try {
      const records = attEnrolled.map((e) => ({
        student_id: e.student_id,
        status: attStatus[e.student_id] || "P",
      }));
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_attendance", course_id: attCourseId, att_date: attDate, records }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; saved?: number; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to save attendance");
        return;
      }
      toast.success(`Saved attendance for ${json.saved ?? 0} student(s)`);
    } catch {
      toast.error("Failed to save attendance. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateExam = async () => {
    if (submitting) return;
    if (!examCourseId || !examName.trim()) {
      toast.error("Select a course and enter an exam name");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_exam",
          course_id: examCourseId,
          name: examName.trim(),
          exam_date: examDate,
          full_marks: Number(examFull) || 100,
          pass_marks: Number(examPass) || 33,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to create exam");
        return;
      }
      toast.success("Course exam created");
      setExamName("");
      await loadAll();
    } catch {
      toast.error("Failed to create exam. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BookMarked}
        title={ROUTE_TERMINOLOGY["/courses"].title}
        actions={
          canManageCourses ? (
            <Button type="button" onClick={() => setCreateOpen(true)} className="gap-1.5">
              <Plus className="size-4" /> New course
            </Button>
          ) : undefined
        }
      />

      <VercelTabs tabs={visibleTabs} activeTab={tab} onTabChange={setTab} />

      {tab === "courses" && (
        loading ? (
          <div className={cn(SURFACE_CARD, "p-5 space-y-3")} aria-busy="true">
            <Skeleton className="h-9 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ) : courses.length === 0 ? (
          <EmptyState icon={BookMarked} title="No courses added yet" description="Create courses like Hifz ul-Quran, Spoken English, or Computer Literacy." />
        ) : (
          <div className={cn(SURFACE_CARD, "overflow-hidden")}>
            <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
              <TableHeader>
                <TableRow>
                  <TableHead>Course</TableHead>
                  <TableHead className="text-right">Admission fee</TableHead>
                  <TableHead className="text-right">Monthly fee</TableHead>
                  <TableHead className="text-right">Active students</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {courses.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <p className="font-semibold text-foreground">{c.name}</p>
                      {c.code && <p className="text-xs text-text-muted">{c.code}</p>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">BDT {Number(c.admission_fee).toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">BDT {Number(c.monthly_fee).toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">{c.active_students}</TableCell>
                    <TableCell><Badge variant="secondary" className="capitalize">{c.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )
      )}

      {tab === "enroll" && (
        <div className="space-y-4">
          <div className={cn(SURFACE_CARD, "p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end")}>
            <div className="space-y-1.5">
              <Label>Course</Label>
              <Select value={enrollCourseId} onValueChange={setEnrollCourseId}>
                <SelectTrigger><SelectValue placeholder="Select course" /></SelectTrigger>
                <SelectContent>{courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Student</Label>
              <Select value={enrollStudentId} onValueChange={setEnrollStudentId}>
                <SelectTrigger><SelectValue placeholder="Select student" /></SelectTrigger>
                <SelectContent>{students.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} ({s.roll})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Start date</Label>
              <DatePicker value={enrollStartDate} onChange={(v) => setEnrollStartDate(v || enrollStartDate)} />
            </div>
            <div className="space-y-1.5">
              <Label>Monthly fees start from</Label>
              <Select value={enrollStartMonth} onValueChange={setEnrollStartMonth}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <SelectItem key={m} value={String(m)}>Month {m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="button" onClick={() => void handleEnroll()} disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Enroll student
            </Button>
          </div>

          <div className={cn(SURFACE_CARD, "overflow-hidden")}>
            <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Course</TableHead>
                  <TableHead>Start date</TableHead>
                  <TableHead>Fees start from</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {enrollments.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-medium">{e.students?.name || "-"}</TableCell>
                    <TableCell>{e.courses?.name || "-"}</TableCell>
                    <TableCell className="tabular-nums text-sm">{e.start_date}</TableCell>
                    <TableCell className="tabular-nums text-sm">Month {e.fees_start_month}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {tab === "fees" && (
        <div className={cn(SURFACE_CARD, "p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end")}>
          <div className="space-y-1.5">
            <Label>Course</Label>
            <Select value={feeCourseId} onValueChange={setFeeCourseId}>
              <SelectTrigger><SelectValue placeholder="Course" /></SelectTrigger>
              <SelectContent>{courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Fee kind</Label>
            <Select value={feeKind} onValueChange={(v) => setFeeKind(v as "monthly" | "admission")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Monthly tuition</SelectItem>
                <SelectItem value="admission">Admission (yearly)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {feeKind === "monthly" && (
            <div className="space-y-1.5">
              <Label>Month</Label>
              <Select value={feeMonth} onValueChange={setFeeMonth}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <SelectItem key={m} value={String(m)}>Month {m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="button" onClick={() => void handleGenerateFees()} disabled={submitting || !feeCourseId}>
            {submitting && <Loader2 className="size-4 animate-spin mr-1.5" />}
            Generate dues
          </Button>
        </div>
      )}

      {tab === "attendance" && (
        <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5 w-52">
              <Label>Course</Label>
              <Select value={attCourseId} onValueChange={setAttCourseId}>
                <SelectTrigger><SelectValue placeholder="Course" /></SelectTrigger>
                <SelectContent>{courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 w-44">
              <Label>Date</Label>
              <DatePicker value={attDate} onChange={(v) => setAttDate(v || attDate)} />
            </div>
            <Button type="button" onClick={() => void handleSaveAttendance()} disabled={submitting || attEnrolled.length === 0}>
              {submitting && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Save attendance
            </Button>
          </div>
          <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {attEnrolled.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="font-medium">{e.students?.name || "-"}</TableCell>
                  <TableCell>
                    <div className="inline-flex gap-1">
                      {(["P", "A", "L", "LV"] as const).map((code) => (
                        <Button
                          key={code}
                          type="button"
                          size="sm"
                          variant={(attStatus[e.student_id] || "P") === code ? "default" : "outline"}
                          className="h-8 w-10"
                          onClick={() => setAttStatus((prev) => ({ ...prev, [e.student_id]: code }))}
                        >
                          {code}
                        </Button>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {tab === "exams" && (
        <div className="space-y-4">
          <div className={cn(SURFACE_CARD, "p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end")}>
            <div className="space-y-1.5 lg:col-span-2">
              <Label>Course</Label>
              <Select value={examCourseId} onValueChange={setExamCourseId}>
                <SelectTrigger><SelectValue placeholder="Course" /></SelectTrigger>
                <SelectContent>{courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Exam name</Label>
              <Input value={examName} onChange={(e) => setExamName(e.target.value)} placeholder="e.g. Monthly Assessment" />
            </div>
            <div className="space-y-1.5">
              <Label>Exam date</Label>
              <DatePicker value={examDate} onChange={(v) => setExamDate(v || examDate)} />
            </div>
            <div className="space-y-1.5">
              <Label>Full marks</Label>
              <Input type="number" value={examFull} onChange={(e) => setExamFull(e.target.value)} className="tabular-nums" />
            </div>
            <div className="space-y-1.5">
              <Label>Pass marks</Label>
              <Input type="number" value={examPass} onChange={(e) => setExamPass(e.target.value)} className="tabular-nums" />
            </div>
            <Button type="button" onClick={() => void handleCreateExam()} disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Create exam
            </Button>
          </div>
          <div className={cn(SURFACE_CARD, "overflow-hidden")}>
            <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
              <TableHeader>
                <TableRow>
                  <TableHead>Exam</TableHead>
                  <TableHead>Course</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Full / Pass marks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exams.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="font-medium">{x.name}</TableCell>
                    <TableCell>{x.courses?.name || "-"}</TableCell>
                    <TableCell className="tabular-nums text-sm">{x.exam_date || "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">{x.full_marks} / {x.pass_marks}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create course</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5"><Label>Course name</Label><Input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="e.g. Hifz ul-Quran" /></div>
            <div className="space-y-1.5"><Label>Code (optional)</Label><Input value={cCode} onChange={(e) => setCCode(e.target.value)} placeholder="e.g. HIFZ-01" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Admission fee (BDT)</Label><Input type="number" value={cAdmFee} onChange={(e) => setCAdmFee(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Monthly fee (BDT)</Label><Input type="number" value={cMonFee} onChange={(e) => setCMonFee(e.target.value)} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button type="button" onClick={() => void handleCreateCourse()} disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin mr-1.5" />}
              Create course
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
