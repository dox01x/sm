"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { EXAM_COLUMNS } from "@/lib/supabase/select-columns";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { validatePublishPayload } from "@/features/results/validation";
import type { Exam } from "@/types/exam";

export default function PublishResultsPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [resultCounts, setResultCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);
  const [confirmExam, setConfirmExam] = useState<Exam | null>(null);
  const [autoPostNotice, setAutoPostNotice] = useState(true);
  const [sendResultSms, setSendResultSms] = useState(false);

  useEffect(() => {
    loadExams();
  }, []);

  async function loadExams() {
    try {
      setLoading(true);
      const supabase = createClient();
      const examRes = await supabase
        .from("exams")
        .select(EXAM_COLUMNS)
        .order("created_at", { ascending: false });
      const loadedExams = (examRes.data as unknown as Exam[]) || [];
      setExams(loadedExams);

      // Query exact per-exam result counts (head-only, immune to PostgREST 1,000-row cap)
      const countEntries = await Promise.all(
        loadedExams.map(async (exam) => {
          const { count } = await supabase
            .from("results")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id);
          return [exam.id, count ?? 0] as const;
        })
      );
      setResultCounts(Object.fromEntries(countEntries));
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
          is_published: nextStatus,
          autoPostNotice: nextStatus ? autoPostNotice : false,
          sendResultSms: nextStatus ? sendResultSms : false,
        }),
      });
      const json = (await res.json()) as { success?: boolean; noticeCreated?: boolean; smsQueued?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update publication status.");
      }

      invalidateMasterCache("exams");
      if (nextStatus) {
        const extras = [
          json.noticeCreated ? "Notice posted" : "",
          json.smsQueued ? "Guardian SMS queued" : "",
        ].filter(Boolean).join(" & ");
        toast.success(`Published results for ${exam.name}!${extras ? ` (${extras})` : ""}`);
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
        title="Publish Exam Results"
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/results">
              <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Results
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-full">
            <TableSkeleton rows={4} columns={3} />
          </div>
        ) : exams.length === 0 ? (
          <div className="col-span-full py-16 text-center text-muted-foreground">No exams found.</div>
        ) : (
          exams.map((exam) => (
            <Card key={exam.id} className="border-border hover:border-border-strong transition-colors">
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold">{exam.name}</CardTitle>
                  <span className="text-xs text-muted-foreground mt-0.5 block">
                    {exam.term
                      ? `Term ${String(exam.term).replace("_", " ")}`
                      : exam.exam_type
                        ? String(exam.exam_type).replace("_", " ").toUpperCase()
                        : "Exam"}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {resultCounts[exam.id] ? `${resultCounts[exam.id]} computed ${resultCounts[exam.id] === 1 ? "result" : "results"}` : "No computed results yet"}
                    </span>
                    <Badge variant={exam.is_published ? "default" : "secondary"} className="text-xs">
                      {exam.is_published ? "Live & Published" : "Draft"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-2 flex items-center justify-between gap-3 flex-wrap">
                {!exam.is_published ? (
                  <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoPostNotice}
                        onChange={(e) => setAutoPostNotice(e.target.checked)}
                        className="rounded border-border accent-primary"
                      />
                      Auto-post announcement notice
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sendResultSms}
                        onChange={(e) => setSendResultSms(e.target.checked)}
                        className="rounded border-border accent-primary"
                      />
                      Send Guardian SMS alert
                    </label>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Visible in Student Portal</span>
                )}
                <Button
                  size="sm"
                  variant={exam.is_published ? "outline" : "default"}
                  onClick={() => setConfirmExam(exam)}
                  disabled={toggling === exam.id || (!exam.is_published && !(resultCounts[exam.id] > 0))}
                  title={!exam.is_published && !(resultCounts[exam.id] > 0) ? "Compute or enter exam results before publishing" : undefined}
                >
                  {exam.is_published ? "Unpublish" : "Publish Live"}
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <ConfirmDialog
        open={confirmExam !== null}
        onOpenChange={(open) => { if (!open) setConfirmExam(null); }}
        title={confirmExam?.is_published ? `Unpublish "${confirmExam?.name}"?` : `Publish "${confirmExam?.name}" Live?`}
        description={
          confirmExam?.is_published
            ? "Scorecards, transcripts, and merit lists will be hidden from students and parents."
            : "This will make all computed grades, GPA, and student report cards immediately accessible to students and parents."
        }
        confirmLabel={confirmExam?.is_published ? "Unpublish" : "Publish Live"}
        variant={confirmExam?.is_published ? "destructive" : "default"}
        loading={toggling !== null}
        onConfirm={async () => {
          if (!confirmExam) return;
          const target = confirmExam;
          setConfirmExam(null);
          await handleTogglePublish(target);
        }}
      />
    </div>
  );
}
