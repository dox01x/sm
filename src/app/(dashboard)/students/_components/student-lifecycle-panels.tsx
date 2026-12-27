"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Lock, Save, Upload } from "lucide-react";
import Papa from "papaparse";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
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
import { SURFACE_CARD } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

interface ClassOpt { id: string; name: string }
interface SectionOpt { id: string; name: string; class_id: string }

/* 1. Optional Subjects Manager (single 4th subject + lock on marks/exam attendance) */
export function OptionalSubjectsPanel({ classes, academicYear }: { classes: ClassOpt[]; academicYear: string }) {
  const [classId, setClassId] = useState(classes[0]?.id || "");
  const [loading, setLoading] = useState(false);
  const [students, setStudents] = useState<Array<{ id: string; name: string; roll: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [assignments, setAssignments] = useState<Array<{ student_id: string; subject_id: string; is_fourth_subject: boolean }>>([]);
  const [lockedPairs, setLockedPairs] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!classId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/students/optional-subjects?class_id=${classId}&academic_year=${encodeURIComponent(academicYear)}`);
      const json = (await res.json()) as {
        success?: boolean;
        students?: Array<{ id: string; name: string; roll: string }>;
        subjects?: Array<{ id: string; name: string }>;
        assignments?: Array<{ student_id: string; subject_id: string; is_fourth_subject: boolean }>;
        lockedPairs?: string[];
      };
      if (json.success) {
        setStudents(json.students ?? []);
        setSubjects(json.subjects ?? []);
        setAssignments(json.assignments ?? []);
        setLockedPairs(new Set(json.lockedPairs ?? []));
      }
    } catch {
      toast.error("Failed to load optional subjects");
    } finally {
      setLoading(false);
    }
  }, [classId, academicYear]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (studentId: string, subjectId: string, checked: boolean) => {
    const res = await fetch("/api/students/optional-subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        student_id: studentId,
        subject_id: subjectId,
        academic_year: academicYear,
        is_fourth_subject: true,
        assigned: checked,
      }),
    });
    const json = (await res.json()) as { success?: boolean; error?: string };
    if (!res.ok || !json.success) {
      toast.error(json.error || "Unable to update optional subject");
      return;
    }
    toast.success(checked ? "Assigned 4th subject" : "Removed optional subject");
    await load();
  };

  return (
    <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Optional / 4th subjects manager</h3>
          <p className="text-xs text-text-muted">
            Each student may have at most one 4th subject. Subjects with existing marks or exam attendance are locked.
          </p>
        </div>
        <Select value={classId} onValueChange={setClassId}>
          <SelectTrigger className="w-48"><SelectValue placeholder="Select class" /></SelectTrigger>
          <SelectContent>
            {classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto">
        <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">Roll</TableHead>
              <TableHead>Student</TableHead>
              {subjects.map((s) => (
                <TableHead key={s.id} className="text-center">{s.name}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={subjects.length + 2} className="py-8 text-center text-sm text-text-muted">Loading...</TableCell></TableRow>
            ) : students.length === 0 || subjects.length === 0 ? (
              <TableRow><TableCell colSpan={subjects.length + 2} className="py-8 text-center text-sm text-text-muted">No students or optional subjects found for this class.</TableCell></TableRow>
            ) : (
              students.map((stu) => (
                <TableRow key={stu.id}>
                  <TableCell className="tabular-nums font-medium">{stu.roll}</TableCell>
                  <TableCell className="font-medium">{stu.name}</TableCell>
                  {subjects.map((sub) => {
                    const isChecked = assignments.some((a) => a.student_id === stu.id && a.subject_id === sub.id);
                    const isLocked = lockedPairs.has(`${stu.id}:${sub.id}`);
                    return (
                      <TableCell key={sub.id} className="text-center">
                        <div className="inline-flex items-center gap-1.5 justify-center">
                          <Checkbox
                            checked={isChecked}
                            disabled={isChecked && isLocked}
                            onCheckedChange={(v) => void toggle(stu.id, sub.id, v === true)}
                            aria-label={`${stu.name} - ${sub.name}`}
                          />
                          {isChecked && isLocked && <Lock className="size-3 text-text-muted" aria-label="Locked due to existing marks or exam attendance" />}
                        </div>
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/* 2. Roll Arrangement Panel */
export function RollArrangementPanel({
  classes,
  sections,
  students,
  onSaved,
}: {
  classes: ClassOpt[];
  sections: SectionOpt[];
  students: Array<{ id: string; name: string; roll: string; class_id: string; section_id: string | null }>;
  onSaved: () => void;
}) {
  const [classId, setClassId] = useState(classes[0]?.id || "");
  const [sectionId, setSectionId] = useState("all");
  const [order, setOrder] = useState<Array<{ id: string; name: string; roll: string }>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const filtered = students
      .filter((s) => s.class_id === classId && (sectionId === "all" || s.section_id === sectionId))
      .sort((a, b) => Number(a.roll) - Number(b.roll) || a.name.localeCompare(b.name))
      .map((s) => ({ id: s.id, name: s.name, roll: s.roll }));
    setOrder(filtered);
  }, [classId, sectionId, students]);

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= order.length) return;
    const copy = [...order];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setOrder(copy.map((item, i) => ({ ...item, roll: String(i + 1) })));
  };

  const sortAlpha = () => {
    const copy = [...order].sort((a, b) => a.name.localeCompare(b.name));
    setOrder(copy.map((item, i) => ({ ...item, roll: String(i + 1) })));
  };

  const saveRolls = async () => {
    if (!classId || order.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/students/rolls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          class_id: classId,
          section_id: sectionId !== "all" ? sectionId : null,
          rolls: order.map((o) => ({ student_id: o.id, roll: o.roll })),
        }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save rolls");
      toast.success("Roll numbers updated");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save rolls");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Roll arrangement</h3>
          <p className="text-xs text-text-muted">Reorder students inline or alphabetically, then save atomically.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={classId} onValueChange={(v) => { setClassId(v); setSectionId("all"); }}>
            <SelectTrigger className="w-40"><SelectValue placeholder="Class" /></SelectTrigger>
            <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={sectionId} onValueChange={setSectionId}>
            <SelectTrigger className="w-36"><SelectValue placeholder="Section" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sections</SelectItem>
              {sections.filter((s) => s.class_id === classId).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" size="sm" onClick={sortAlpha}>Sort A–Z</Button>
          <Button type="button" size="sm" onClick={saveRolls} disabled={saving || order.length === 0} className="gap-1.5">
            <Save className="size-4" /> {saving ? "Saving..." : "Save rolls"}
          </Button>
        </div>
      </div>

      <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
        <TableHeader>
          <TableRow>
            <TableHead className="w-28">New roll</TableHead>
            <TableHead>Student name</TableHead>
            <TableHead className="text-right w-28">Reorder</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {order.map((item, idx) => (
            <TableRow key={item.id}>
              <TableCell>
                <Input
                  value={item.roll}
                  onChange={(e) => setOrder((prev) => prev.map((x, i) => (i === idx ? { ...x, roll: e.target.value } : x)))}
                  className="w-20 h-8 tabular-nums"
                />
              </TableCell>
              <TableCell className="font-medium">{item.name}</TableCell>
              <TableCell className="text-right">
                <div className="inline-flex items-center gap-1">
                  <Button type="button" variant="outline" size="icon" className="size-11 sm:size-8" disabled={idx === 0} onClick={() => move(idx, -1)} aria-label="Move up">
                    <ArrowUp className="size-3.5" />
                  </Button>
                  <Button type="button" variant="outline" size="icon" className="size-11 sm:size-8" disabled={idx === order.length - 1} onClick={() => move(idx, 1)} aria-label="Move down">
                    <ArrowDown className="size-3.5" />
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/* 3. Bulk CSV Import Panel */
export function BulkCsvImportPanel({
  classes,
  academicYear,
  onImported,
}: {
  classes: ClassOpt[];
  academicYear: string;
  onImported: () => void;
}) {
  const [previewRows, setPreviewRows] = useState<Array<{
    name: string; class_name: string; section_name: string; roll: string;
    gender: "male" | "female" | "other"; father_name: string; mother_name: string; phone: string;
    academic_year: string; fees_start_month: number; valid: boolean; issue?: string;
  }>>([]);
  const [importing, setImporting] = useState(false);

  const downloadTemplate = () => {
    const csv = `name,class_name,section_name,roll,gender,father_name,mother_name,phone,academic_year,fees_start_month\nSample Student,${classes[0]?.name || "Class 1"},A,1,Male,Father Name,Mother Name,,${academicYear},1\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "student-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const classSet = new Set(classes.map((c) => c.name.trim().toLowerCase()));
        const parsed = res.data.map((row) => {
          const cname = (row.class_name || "").trim();
          const name = (row.name || "").trim();
          const roll = (row.roll || "").trim();
          let issue = "";
          if (!name) issue = "Missing name";
          else if (!classSet.has(cname.toLowerCase())) issue = `Unknown class "${cname}"`;
          else if (!roll) issue = "Missing roll";
          const g = (row.gender || "male").trim().toLowerCase();
          return {
            name,
            class_name: cname,
            section_name: (row.section_name || "A").trim(),
            roll,
            gender: (g === "female" ? "female" : g === "other" ? "other" : "male") as "male" | "female" | "other",
            father_name: (row.father_name || "").trim(),
            mother_name: (row.mother_name || "").trim(),
            phone: (row.phone || "").trim(),
            academic_year: (row.academic_year || academicYear).trim(),
            fees_start_month: Math.min(12, Math.max(1, Number(row.fees_start_month || 1) || 1)),
            valid: !issue,
            issue,
          };
        });
        setPreviewRows(parsed);
      },
    });
  };

  const commitImport = async () => {
    const validRows = previewRows.filter((r) => r.valid);
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      const res = await fetch("/api/students/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: validRows }),
      });
      const json = (await res.json()) as { success?: boolean; imported_count?: number; failed_count?: number; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Import failed");
      toast.success(`Imported ${json.imported_count ?? 0} students (${json.failed_count ?? 0} failed)`);
      setPreviewRows([]);
      onImported();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className={cn(SURFACE_CARD, "p-5 space-y-4")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Bulk CSV import</h3>
          <p className="text-xs text-text-muted">Download the template, fill exact class names, preview validation, then commit.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>Download template</Button>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong px-3 h-9 text-sm font-medium cursor-pointer hover:bg-[var(--primary-pale)]">
            <Upload className="size-4" /> Choose CSV
            <input type="file" accept=".csv" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
          </label>
          {previewRows.some((r) => r.valid) && (
            <Button type="button" size="sm" onClick={commitImport} disabled={importing}>
              {importing ? "Importing..." : `Import ${previewRows.filter((r) => r.valid).length} valid`}
            </Button>
          )}
        </div>
      </div>

      {previewRows.length > 0 && (
        <div className="overflow-x-auto">
          <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Class</TableHead>
                <TableHead>Roll</TableHead>
                <TableHead>Fees start</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {previewRows.slice(0, 50).map((r, i) => (
                <TableRow key={i}>
                  <TableCell>
                    {r.valid ? <Badge variant="secondary">Valid</Badge> : <Badge variant="destructive">{r.issue}</Badge>}
                  </TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell>{r.class_name} ({r.section_name})</TableCell>
                  <TableCell className="tabular-nums">{r.roll}</TableCell>
                  <TableCell className="tabular-nums">Month {r.fees_start_month}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
