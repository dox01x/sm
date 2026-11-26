"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Breadcrumbs } from "@/components/navigation/breadcrumbs";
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
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);
  const [confirmExam, setConfirmExam] = useState<Exam | null>(null);

  useEffect(() => {
    loadExams();
  }, []);

  async function loadExams() {
    try {
      setLoading(true);
      const supabase = createClient();
      const { data } = await supabase.from("exams").select(EXAM_COLUMNS).order("created_at", { ascending: false });
      setExams((data as unknown as Exam[]) || []);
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
        body: JSON.stringify({ exam_id: exam.id, is_published: nextStatus }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to update publication status.");
      }

      invalidateMasterCache("exams");
      toast.success(nextStatus ? `Published results for ${exam.name}!` : `Unpublished ${exam.name}`);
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
      <Breadcrumbs
        items={[
          { label: "Results Overview", href: "/results" },
          { label: "Publish Results" },
        ]}
      />

      <PageHeader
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
                <Badge variant={exam.is_published ? "default" : "secondary"} className="text-xs">
                  {exam.is_published ? "Live & Published" : "Draft / Unpublished"}
                </Badge>
              </CardHeader>
              <CardContent className="pt-2 flex items-center justify-end">
                <Button size="sm" variant={exam.is_published ? "outline" : "default"} onClick={() => setConfirmExam(exam)}
 disabled={toggling === exam.id}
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
