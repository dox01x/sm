"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Printer, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  FINAL_RESULT_ID,
  FINAL_RESULT_LABEL,
} from "@/lib/certificates-merit-engine";
import type { CertRow, InstitutionProfile, MeritCandidateRow } from "./types";

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export interface MeritExamOption {
  id: string;
  name: string;
  exam_type?: string | null;
  term?: number | null;
}

interface MeritBatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exams: MeritExamOption[];
  classes: Array<{ id: string; name: string }>;
  sections: Array<{ id: string; name: string; class_id: string }>;
  institution: InstitutionProfile | null;
  onBatchIssued: (certificates: CertRow[]) => void;
}

export function MeritBatchDialog({
  open,
  onOpenChange,
  exams,
  classes,
  sections,
  institution,
  onBatchIssued,
}: MeritBatchDialogProps) {
  const orderedExamOptions = useMemo(() => {
    const hasSemesters = exams.some((e) => e.exam_type === "semester");
    const sorted = exams.slice().sort((a, b) => {
      const weight = (t?: string | null) =>
        t === "semester" ? 1 : t === "standalone" ? 2 : 3;
      const wDiff = weight(a.exam_type) - weight(b.exam_type);
      if (wDiff !== 0) return wDiff;
      return (a.term ?? 99) - (b.term ?? 99);
    });
    const list: Array<{ id: string; label: string }> = [];
    if (hasSemesters) {
      list.push({ id: FINAL_RESULT_ID, label: FINAL_RESULT_LABEL });
    }
    for (const ex of sorted) {
      list.push({ id: ex.id, label: ex.name });
    }
    return list;
  }, [exams]);

  const [examId, setExamId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("ALL");
  const [topCount, setTopCount] = useState("3");
  const [loading, setLoading] = useState(false);
  const [examName, setExamName] = useState("");
  const [candidates, setCandidates] = useState<MeritCandidateRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [issuing, setIssuing] = useState(false);

  const classSections = useMemo(
    () => sections.filter((s) => s.class_id === classId),
    [sections, classId]
  );

  const handleClassChange = (nextClassId: string) => {
    setClassId(nextClassId);
    setSectionId("ALL");
  };

  useEffect(() => {
    if (!open) return;
    if ((!examId || !orderedExamOptions.some((o) => o.id === examId)) && orderedExamOptions.length > 0) {
      setExamId(orderedExamOptions[0].id);
    }
    if ((!classId || !classes.some((c) => c.id === classId)) && classes.length > 0) {
      setClassId(classes[0].id);
      setSectionId("ALL");
    }
  }, [open, orderedExamOptions, classes, examId, classId]);

  useEffect(() => {
    if (!open || !examId || !classId) {
      setCandidates([]);
      setSelectedIds(new Set());
      return;
    }

    let cancelled = false;
    setLoading(true);
    setCandidates([]);
    setSelectedIds(new Set());
    setExamName("");
    void (async () => {
      try {
        const params = new URLSearchParams({
          exam_id: examId,
          class_id: classId,
          top: topCount,
        });
        if (sectionId && sectionId !== "ALL") {
          params.set("section_id", sectionId);
        }
        if (institution?.current_academic_year) {
          params.set("academic_year", institution.current_academic_year);
        }
        const res = await fetch(`/api/certificates/merit-candidates?${params.toString()}`);
        const json = (await res.json()) as {
          success?: boolean;
          exam_name?: string;
          candidates?: MeritCandidateRow[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Failed to load top merit students");
        }
        const rows = json.candidates ?? [];
        setExamName(json.exam_name || "Examination");
        setCandidates(rows);
        setSelectedIds(
          new Set(
            rows
              .filter((r) => !r.already_issued_serial)
              .map((r) => r.student_id)
          )
        );
      } catch (err) {
        if (!cancelled) {
          setCandidates([]);
          setSelectedIds(new Set());
          setExamName("");
          toast.error(err instanceof Error ? err.message : "Could not load candidates");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, examId, classId, sectionId, topCount, institution?.current_academic_year]);

  const toggleCandidate = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const selectAllEligible = () => {
    setSelectedIds(
      new Set(
        candidates
          .filter((c) => !c.already_issued_serial)
          .map((c) => c.student_id)
      )
    );
  };

  const handleBatchIssue = async () => {
    const chosen = candidates.filter((c) => selectedIds.has(c.student_id));
    if (chosen.length === 0) {
      toast.error("Select at least one student to issue merit certificates.");
      return;
    }

    setIssuing(true);
    try {
      const items = chosen.map((c) => ({
        certificate_type: "MERIT" as const,
        student_id: c.student_id,
        academic_year:
          c.academic_year ||
          institution?.current_academic_year ||
          String(new Date().getFullYear()),
        details: {
          exam_id: examId,
          exam_name: examName,
          merit_position: c.merit_position,
          gpa: c.gpa,
          grade: c.grade,
          total_marks: c.total_marks,
          total_full_marks: c.total_full_marks,
          badge_line_1: "MERIT",
          badge_line_2: `${formatOrdinal(c.merit_position)} PLACE`,
          left_signatory_title: "Controller of Examinations",
          right_signatory_name: institution?.principal_name || undefined,
          right_signatory_title: "Principal",
        },
      }));

      const res = await fetch("/api/certificates/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        certificates?: CertRow[];
        error?: string;
      };
      if (!res.ok || !json.success || !json.certificates) {
        throw new Error(json.error || "Batch merit issuance failed");
      }

      toast.success(
        `Issued ${json.certificates.length} Merit Certificate${json.certificates.length === 1 ? "" : "s"}`
      );
      onOpenChange(false);
      onBatchIssued(json.certificates);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Batch issuance failed");
    } finally {
      setIssuing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-2xl sm:max-w-2xl max-h-[90dvh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 sm:px-6 py-4 border-b border-border bg-card shrink-0">
          <DialogTitle className="text-lg font-semibold flex items-center gap-2">
            <Trophy className="size-5 text-primary" strokeWidth={1.75} />
            <span>Auto-issue Merit Certificates from results</span>
          </DialogTitle>
          <DialogDescription className="text-[13.5px]">
            Pull top-ranked students from Final (Annual) or term examination results and issue QR-verified Merit Certificates in one batch.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="batch-exam" className="text-xs font-semibold">
                Examination
              </Label>
              <Select value={examId} onValueChange={setExamId}>
                <SelectTrigger id="batch-exam" className="h-10 rounded-lg border-border-strong bg-background">
                  <SelectValue placeholder="Choose examination" />
                </SelectTrigger>
                <SelectContent>
                  {orderedExamOptions.map((ex) => (
                    <SelectItem key={ex.id} value={ex.id}>
                      {ex.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch-class" className="text-xs font-semibold">
                Class
              </Label>
              <Select value={classId} onValueChange={handleClassChange}>
                <SelectTrigger id="batch-class" className="h-10 rounded-lg border-border-strong bg-background">
                  <SelectValue placeholder="Choose class" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((cls) => (
                    <SelectItem key={cls.id} value={cls.id}>
                      {cls.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch-section" className="text-xs font-semibold">
                Section
              </Label>
              <Select value={sectionId} onValueChange={setSectionId}>
                <SelectTrigger id="batch-section" className="h-10 rounded-lg border-border-strong bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All sections</SelectItem>
                  {classSections.map((sec) => (
                    <SelectItem key={sec.id} value={sec.id}>
                      {sec.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch-top" className="text-xs font-semibold">
                Merit list cutoff
              </Label>
              <Select value={topCount} onValueChange={setTopCount}>
                <SelectTrigger id="batch-top" className="h-10 rounded-lg border-border-strong bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">Top 3 students</SelectItem>
                  <SelectItem value="5">Top 5 students</SelectItem>
                  <SelectItem value="10">Top 10 students</SelectItem>
                  <SelectItem value="20">Top 20 students</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {candidates.length > 0 && !loading && (
            <div className="flex items-center justify-between text-xs text-text-muted px-0.5">
              <span className="tabular-nums">
                {candidates.length} passing candidate{candidates.length === 1 ? "" : "s"} ranked for {examName}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={selectAllEligible}
                  className="font-medium text-[var(--link)] hover:underline"
                >
                  Select unissued
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="font-medium text-text-secondary hover:text-foreground"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-border overflow-hidden bg-card">
            {loading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-text-muted">
                <Loader2 className="size-4 animate-spin text-primary" />
                <span>Calculating merit positions...</span>
              </div>
            ) : candidates.length === 0 ? (
              <div className="py-10 px-4 text-center text-sm text-text-muted">
                No passing results or marks found for the selected examination and class.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {candidates.map((c) => {
                  const checked = selectedIds.has(c.student_id);
                  return (
                    <label
                      key={c.student_id}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--primary-pale)]/50 dark:hover:bg-[var(--accent)]/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleCandidate(c.student_id)}
                        />
                        <div className="size-8 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold text-xs flex items-center justify-center shrink-0 tabular-nums">
                          {formatOrdinal(c.merit_position)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground truncate">
                            {c.student_name}
                          </div>
                          <div className="text-xs text-text-secondary tabular-nums">
                            Roll {c.roll || "—"}
                            {c.section_name ? ` · ${c.section_name}` : ""} · Marks{" "}
                            {c.total_marks}
                            {c.total_full_marks ? ` / ${c.total_full_marks}` : ""}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="secondary" className="font-mono tabular-nums">
                          GPA {c.gpa.toFixed(2)} ({c.grade || "Pass"})
                        </Badge>
                        {c.already_issued_serial && (
                          <Badge variant="success" className="gap-1">
                            <CheckCircle2 className="size-3" /> Issued
                          </Badge>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="px-5 sm:px-6 py-3.5 border-t border-border bg-card shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-10 rounded-lg border-border-strong"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={issuing || selectedIds.size === 0}
            onClick={handleBatchIssue}
            className="h-10 rounded-lg gap-1.5 font-semibold"
          >
            {issuing ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Issuing batch...</span>
              </>
            ) : (
              <>
                <Printer className="size-4" />
                <span>
                  Issue &amp; print {selectedIds.size} Merit Certificate
                  {selectedIds.size === 1 ? "" : "s"}
                </span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
