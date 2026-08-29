"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Award, BarChart2, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";
import { TableSkeleton } from "@/components/feedback/table-skeleton";

export default function ResultsReportsPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const supabase = createClient();
        const { data } = await supabase.from("exams").select("*").order("created_at", { ascending: false });
        setExams(data || []);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart2}
        title="Examination Result Analytics"
        subtitle="Pass rates, GPA distribution curves, and cohort performance summaries by term."
        actions={
          <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5 font-semibold">
            <Link href="/reports">
              <ArrowLeft className="w-4 h-4" /> All Reports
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
          <div className="col-span-full py-16 text-center text-xs font-medium text-muted-foreground bg-card rounded-xl border border-border">
            No examination records found.
          </div>
        ) : (
          exams.map((exam) => (
            <Card key={exam.id} className="border-border shadow-xs rounded-xl hover:border-primary/40 transition-colors">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <Award className="w-4 h-4 text-primary" /> {exam.name}
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Term {exam.term} • Type: {exam.exam_type || "General Examination"}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-border">
                  <span>Weightage: {exam.weightage ? `${exam.weightage}%` : "Standard (100%)"}</span>
                  <Button asChild variant="ghost" size="sm" className="h-7 text-xs font-semibold text-primary">
                    <Link href={`/results`}>
                      Tabulation Sheet <ChevronRight className="w-3.5 h-3.5 ml-1" />
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
