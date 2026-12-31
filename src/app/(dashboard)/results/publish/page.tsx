"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { AlertCircle, ArrowLeft, Loader2, Megaphone, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { EXAM_COLUMNS } from "@/lib/supabase/select-columns";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { validatePublishPayload } from "@/features/results/validation";
import type { Exam } from "@/types/exam";

export default function PublishResultsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [resultCounts, setResultCounts] = useState<Record<string, number>>({});
  const [currentAcademicYear, setCurrentAcademicYear] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [confirmExam, setConfirmExam] = useState<Exam | null>(null);
  const [focusedExamId, setFocusedExamId] = useState<string>("");
  const [autoPostNoticeByExam, setAutoPostNoticeByExam] = useState<Record<string, boolean>>({});

  const isAutoPostEnabled = (examId: string) => autoPostNoticeByExam[examId] ?? true;

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const id = sp.get("examId");
      if (id) setFocusedExamId(id);
    }
    loadExams();
  }, []);

  async function loadExams() {
    try {
      setLoading(true);
      setLoadError(null);
      const supabase = createClient();
      const [examRes, schoolRes] = await Promise.all([
        supabase
          .from("exams")
          .select(EXAM_COLUMNS)
          .order("created_at", { ascending: false }),
        supabase
          .from("school_info")
          .select("current_academic_year")
          .limit(1)
          .maybeSingle(),
      ]);
      if (examRes.error) {
        throw new Error(examRes.error.message || "Failed to load exams.");
      }
      const loadedExams = (examRes.data as unknown as Exam[]) || [];
      const activeYear =
        (schoolRes.data as { current_academic_year?: string | null } | null)
          ?.current_academic_year?.trim() || "";
      setCurrentAcademicYear(activeYear);
      setExams(loadedExams);

      const examIds = loadedExams.map((exam) => exam.id);
      if (examIds.length === 0) {
        setResultCounts({});
        return;
      }

      // Single batched query across all loaded exams scoped to active academic year (paginated for >1,000 rows)
      const { data: resultRows, error: countErr } = await fetchAllPages<{ exam_id: string }>(
        (from, to) => {
          let q = supabase
            .from("results")
            .select("exam_id")
            .in("exam_id", examIds)
            .order("id", { ascending: true })
            .range(from, to);
          if (activeYear) q = q.eq("academic_year", activeYear);
          return q as unknown as PromiseLike<{
            data: { exam_id: string }[] | null;
            error: PostgrestError | null;
          }>;
        }
      );
      if (countErr) {
        throw new Error(countErr.message || "Failed to load exam result counts.");
      }

      const counts: Record<string, number> = {};
      for (const id of examIds) {
        counts[id] = 0;
      }
      for (const row of resultRows ?? []) {
        if (row.exam_id) {
          counts[row.exam_id] = (counts[row.exam_id] ?? 0) + 1;
        }
      }
      setResultCounts(counts);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load examination data.";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleTogglePublish(exam: Exam) {
    const nextStatus = !exam.is_published;
    const validation = validatePublishPayload({
      exam_id: exam.id,
      is_published: nextStatus,
    });
    if (!validation.valid) {
      toast.error(validation.errors.join(" "));
      return;
    }

    setToggling(exam.id);
    try {
      const res = await fetch("/api/results/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exam_id: exam.id,
          academic_year: currentAcademicYear || undefined,
          is_published: nextStatus,
          autoPostNotice: nextStatus ? isAutoPostEnabled(exam.id) : false,
          sendResultSms: false,
        }),
      });
      if (!res.ok) {
        let errorMsg = `Failed to update publication status (${res.status}).`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) errorMsg = errJson.error;
        } catch {
          // Ignore non-JSON error body
        }
        throw new Error(errorMsg);
      }
      const json = (await res.json()) as { success?: boolean; noticeCreated?: boolean; smsQueued?: boolean; error?: string };
      if (!json.success) {
        throw new Error(json.error || "Failed to update publication status.");
      }

      invalidateMasterCache("exams");
      if (nextStatus) {
        const extras = [
          json.noticeCreated ? "Notice posted" : "",
          json.smsQueued ? "Guardian SMS queued" : "",
        ].filter(Boolean).join(" & ");
        toast.success(`Published results for ${exam.name}${extras ? ` (${extras})` : ""}`);
      } else {
        toast.success(`Unpublished ${exam.name}`);
      }
      setExams((prev) =>
        prev.map((e) => (e.id === exam.id ? { ...e, is_published: nextStatus } : e))
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to update publication status.";
      toast.error(message);
    } finally {
      setToggling(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Megaphone}
        title={ROUTE_TERMINOLOGY["/results/publish"].title}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={focusedExamId ? `/results?examId=${encodeURIComponent(focusedExamId)}` : "/results"}>
              <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to results
            </Link>
          </Button>
        }
      />

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>{loadError}</span>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadExams()} className="shrink-0">
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-full">
            <TableSkeleton rows={4} columns={3} />
          </div>
        ) : loadError && exams.length === 0 ? null : exams.length === 0 ? (
          <div className="col-span-full py-16 text-center text-muted-foreground">No exams found.</div>
        ) : (
          exams.map((exam) => (
            <Card key={exam.id} className="border-border hover:border-border-strong transition-colors">
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold">
                    {exam.name.replace(/\bSEMESTER\b/g, "Semester")}
                  </CardTitle>
                  <span className="text-xs text-muted-foreground mt-0.5 block capitalize">
                    {exam.term
                      ? `Term ${String(exam.term).replace("_", " ")}`
                      : exam.exam_type
                        ? String(exam.exam_type).replace("_", " ").toLowerCase()
                        : "Exam"}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {resultCounts[exam.id] ? `${resultCounts[exam.id]} computed ${resultCounts[exam.id] === 1 ? "result" : "results"}` : "No computed results yet"}
                    </span>
                    <Badge variant={exam.is_published ? "default" : "secondary"}>
                      {exam.is_published ? "Live & published" : "Draft"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-2 flex items-center justify-between gap-3 flex-wrap">
                {!exam.is_published ? (
                  (() => {
                    const isPublishDisabled =
                      toggling === exam.id || !(resultCounts[exam.id] > 0);
                    return (
                      <div
                        className={`flex flex-col gap-1 text-xs text-muted-foreground ${
                          isPublishDisabled ? "opacity-50" : ""
                        }`}
                      >
                        <label
                          className={`inline-flex items-center gap-2 ${
                            isPublishDisabled ? "cursor-not-allowed" : "cursor-pointer"
                          }`}
                        >
                          <Checkbox
                            disabled={isPublishDisabled}
                            checked={isAutoPostEnabled(exam.id)}
                            onCheckedChange={(checked) =>
                              setAutoPostNoticeByExam((prev) => ({
                                ...prev,
                                [exam.id]: Boolean(checked),
                              }))
                            }
                          />
                          <span>Auto-post announcement notice</span>
                        </label>
                      </div>
                    );
                  })()
                ) : (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>Visible in Guardian Portal</span>
                    <Link
                      href="/administration/messages?tab=alerts&section=results"
                      className="font-medium text-primary hover:underline underline-offset-4"
                    >
                      Send result SMS in Messages
                    </Link>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  {!exam.is_published && !(resultCounts[exam.id] > 0) && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/results?examId=${encodeURIComponent(exam.id)}`}>
                        Finalize results
                      </Link>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant={exam.is_published ? "outline" : "default"}
                    onClick={() => setConfirmExam(exam)}
                    disabled={toggling === exam.id || (!exam.is_published && !(resultCounts[exam.id] > 0))}
                    title={!exam.is_published && !(resultCounts[exam.id] > 0) ? "Save & finalize exam results before publishing" : undefined}
                  >
                    {exam.is_published ? "Unpublish" : "Publish live"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <AlertDialog
        open={confirmExam !== null}
        onOpenChange={(open) => {
          if (!open && toggling === null) {
            setConfirmExam(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmExam?.is_published
                ? `Unpublish "${confirmExam?.name}"?`
                : `Publish "${confirmExam?.name}" live?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmExam?.is_published
                ? "Scorecards, transcripts, and merit lists will be hidden from students and parents."
                : "This will make all computed grades, GPA, and student report cards immediately accessible to students and parents."}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {confirmExam && (
            <div className="rounded-lg bg-surface-sunken p-3.5 space-y-2 text-xs">
              <div className="flex items-start sm:items-center justify-between gap-3">
                <span className="text-muted-foreground font-medium">Computed results</span>
                <Badge variant="outline" className="font-mono font-semibold tabular-nums shrink-0">
                  {resultCounts[confirmExam.id] ?? 0}{" "}
                  {(resultCounts[confirmExam.id] ?? 0) === 1 ? "result" : "results"}
                </Badge>
              </div>
              {!confirmExam.is_published && (
                <div className="flex items-start sm:items-center justify-between gap-3 pt-1.5 border-t border-border">
                  <span className="text-muted-foreground font-medium">
                    Auto-post announcement notice
                  </span>
                  <Badge variant={isAutoPostEnabled(confirmExam.id) ? "success" : "secondary"} className="shrink-0">
                    {isAutoPostEnabled(confirmExam.id) ? "Enabled" : "Off"}
                  </Badge>
                </div>
              )}
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggling !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmExam?.is_published ? "destructive" : "default"}
              disabled={toggling !== null}
              onClick={async (e) => {
                e.preventDefault();
                if (!confirmExam || toggling !== null) return;
                const target = confirmExam;
                try {
                  await handleTogglePublish(target);
                } finally {
                  setConfirmExam(null);
                }
              }}
            >
              {toggling !== null ? (
                <>
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                  {confirmExam?.is_published ? "Unpublishing..." : "Publishing..."}
                </>
              ) : confirmExam?.is_published ? (
                "Unpublish"
              ) : (
                "Publish live"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
