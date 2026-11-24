"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, Users, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";

interface ClassDetail {
  id: string;
  name: string;
  numeric_value?: number | null;
}

interface SectionDetail {
  id: string;
  name: string;
  class_id: string;
}

interface StudentDetail {
  id: string;
  name: string;
  roll: string;
  roll_number?: string | number;
  phone?: string | null;
  guardian_phone?: string | null;
}

export default function ClassDetailPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}) {
  const { classId } = use(params);
  const [cls, setCls] = useState<ClassDetail | null>(null);
  const [sections, setSections] = useState<SectionDetail[]>([]);
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        setErrorMessage(null);
        const supabase = createClient();
        const { data: c, error: classErr } = await supabase
          .from("classes")
          .select("*")
          .eq("id", classId)
          .maybeSingle();
        if (classErr) {
          throw new Error(classErr.message || "Failed to load class details");
        }
        if (c) {
          setCls(c);
          const [secRes, stdRes] = await Promise.all([
            supabase.from("sections").select("*").eq("class_id", classId),
            supabase
              .from("students")
              .select("*")
              .eq("class_id", classId)
              .order("roll", { ascending: true }),
          ]);
          if (secRes.error) {
            throw new Error(secRes.error.message || "Failed to load class sections");
          }
          if (stdRes.error) {
            throw new Error(stdRes.error.message || "Failed to load enrolled students");
          }
          setSections(secRes.data || []);

          const sortedStudents = ((stdRes.data || []) as StudentDetail[]).sort((a, b) => {
            const ra = parseInt(String(a.roll), 10) || 0;
            const rb = parseInt(String(b.roll), 10) || 0;
            return ra - rb;
          });
          setStudents(sortedStudents);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to load class details";
        console.error("[ClassDetailPage] loadData error:", err);
        setErrorMessage(msg);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [classId]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-48 bg-muted animate-pulse rounded-lg" />
        <div className="h-48 bg-muted animate-pulse rounded-lg" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="text-center py-16 space-y-4" role="alert">
        <h2 className="text-lg font-bold text-destructive">Failed to Load Class</h2>
        <p className="text-sm text-muted-foreground">{errorMessage}</p>
        <Button asChild variant="outline">
          <Link href="/classes">
            <ArrowLeft className="w-4 h-4 mr-2" /> Return to Classes
          </Link>
        </Button>
      </div>
    );
  }

  if (!cls) {
    return (
      <div className="text-center py-16 space-y-4">
        <h2 className="text-lg font-bold text-foreground">Class Record Not Found</h2>
        <Button asChild variant="outline">
          <Link href="/classes">
            <ArrowLeft className="w-4 h-4 mr-2" /> Return to Classes
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Building2}
        title={cls.name}
        badge={
          cls.numeric_value ? (
            <Badge variant="secondary">Grade {cls.numeric_value}</Badge>
          ) : undefined
        }
        actions={
          <Button asChild variant="outline" size="sm" className=" gap-1.5 ">
            <Link href="/classes">
              <ArrowLeft className="w-4 h-4" /> All Classes
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Sections Card */}
        <Card className="md:col-span-1 rounded-lg border-border overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border py-3 px-4">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" /> Active Sections ({sections.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            {sections.length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-3 text-center">No sections configured.</p>
            ) : (
              sections.map((sec) => (
                <div key={sec.id} className="p-2.5 rounded-lg border border-border/80 bg-background flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">Section {sec.name}</span>
                  <Badge variant="outline" className="text-[10px] border-border text-muted-foreground">
                    Active
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Enrolled Students */}
        <Card className="md:col-span-2 rounded-lg border-border overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border py-3 px-5 flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" /> Enrolled Students ({students.length})
            </CardTitle>
            <Button asChild variant="ghost" size="sm" className="text-xs text-primary h-7">
              <Link href={`/students?classId=${cls.id}`}>
                Manage in Directory →
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {students.length === 0 ? (
              <p className="text-xs text-muted-foreground py-10 text-center italic">
                No students enrolled in this class yet.
              </p>
            ) : (
              <div className="divide-y divide-border/60 max-h-[480px] overflow-y-auto">
                {students.map((st) => (
                  <div key={st.id} className="px-5 py-2.5 flex items-center justify-between text-xs hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center font-mono text-[11px] font-bold text-foreground shrink-0">
                        {st.roll || st.roll_number || "—"}
                      </span>
                      <div>
                        <span className="font-semibold text-foreground">{st.name}</span>
                      </div>
                    </div>
                    <span className="text-[11px] text-muted-foreground font-mono">
                      {st.phone || st.guardian_phone || "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
