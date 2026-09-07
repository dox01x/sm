"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, User, Award, Receipt, Building2, Clock, School, Bus, Home, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Breadcrumbs } from "@/components/navigation/breadcrumbs";
import { createClient } from "@/lib/supabase/client";
import { formatDate } from "@/lib/utils";
import { formatCurrency } from "@/lib/finance-utils";
import type { Student } from "@/types/student";

export default function StudentDetailPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = use(params);
  const [student, setStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [payments, setPayments] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [marks, setMarks] = useState<any[]>([]);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const supabase = createClient();
        const { data: s } = await supabase
          .from("students")
          .select("*, classes(id, name), sections(id, name)")
          .eq("id", studentId)
          .maybeSingle();

        if (s) {
          const studentObj: Student = {
            ...(s as unknown as Student),
            roll_number: s.roll,
            guardian_name: s.father_name || s.mother_name || "",
            guardian_phone: s.phone || "",
          };
          setStudent(studentObj);

          const [{ data: p }, { data: m }] = await Promise.all([
            supabase.from("tuition_payments").select("*").eq("student_id", studentId).order("created_at", { ascending: false }),
            supabase.from("marks").select("*, subjects(name), exams(name)").eq("student_id", studentId),
          ]);
          setPayments(p || []);
          setMarks(m || []);
        }
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [studentId]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-muted animate-pulse rounded-md" />
        <div className="h-48 bg-muted animate-pulse rounded-xl" />
      </div>
    );
  }

  if (!student) {
    return (
      <div className="text-center py-16 space-y-4">
        <h2 className="text-xl font-bold">Student Not Found</h2>
        <p className="text-sm text-muted-foreground">The requested student profile does not exist.</p>
        <Button asChild variant="outline">
          <Link href="/students">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Students
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Students", href: "/students" },
          { label: student.name },
        ]}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold text-2xl border border-primary/20">
            {student.name ? student.name.charAt(0).toUpperCase() : "S"}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{student.name}</h1>
              <Badge variant="outline" className="capitalize">
                {student.status || "Active"}
              </Badge>

              {/* Residence Badge */}
              <Badge
                variant="secondary"
                className={`font-semibold text-xs flex items-center gap-1 ${
                  student.residence_type === "residential"
                    ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                    : student.residence_type === "day_care"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                    : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                }`}
              >
                {student.residence_type === "residential" ? (
                  <>
                    <Building2 size={12} /> Residential
                  </>
                ) : student.residence_type === "day_care" ? (
                  <>
                    <Clock size={12} /> Day Care
                  </>
                ) : (
                  <>
                    <School size={12} /> Non-Residential
                  </>
                )}
              </Badge>

              {/* Transport Badge */}
              {student.uses_transport && (
                <Badge variant="secondary" className="bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 font-semibold text-xs flex items-center gap-1">
                  <Bus size={12} /> Transport: {student.transport_route || "Yes"}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Roll: <span className="font-semibold text-foreground">{student.roll || student.roll_number}</span> • Class:{" "}
              <span className="font-semibold text-foreground">{student.classes?.name || "N/A"}</span> ({student.sections?.name || "N/A"})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/students">
              <ArrowLeft className="w-4 h-4 mr-1.5" /> All Students
            </Link>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList>
          <TabsTrigger value="profile" className="gap-1.5">
            <User className="w-4 h-4" /> Profile Info
          </TabsTrigger>
          <TabsTrigger value="academic" className="gap-1.5">
            <Award className="w-4 h-4" /> Academic & Marks
          </TabsTrigger>
          <TabsTrigger value="finance" className="gap-1.5">
            <Receipt className="w-4 h-4" /> Tuition & Fees
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Personal & Guardian Details</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground text-xs block">Father / Guardian Name</span>
                  <span className="font-medium">{student.father_name || student.guardian_name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Mother Name</span>
                  <span className="font-medium">{student.mother_name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Phone Number</span>
                  <span className="font-medium">{student.phone || student.guardian_phone || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Gender</span>
                  <span className="font-medium capitalize">{student.gender || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Date of Birth</span>
                  <span className="font-medium">{formatDate(student.date_of_birth)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Blood Group</span>
                  <span className="font-medium text-destructive">{student.blood_group || "—"}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground text-xs flex items-center gap-1 mb-1">
                    <MapPin size={12} className="text-primary" /> Full Address
                  </span>
                  <span className="font-medium leading-relaxed">{student.address || "No address provided"}</span>
                </div>
              </CardContent>
            </Card>

            {/* Residence & Transport Details Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Home size={16} className="text-primary" />
                  Residence & Transport Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex items-center justify-between border-b border-border/50 pb-3">
                  <span className="text-muted-foreground">Residence Type</span>
                  <Badge variant="outline" className="font-bold text-xs capitalize">
                    {student.residence_type === "residential"
                      ? "Residential"
                      : student.residence_type === "day_care"
                      ? "Day Care"
                      : "Non-Residential"}
                  </Badge>
                </div>

                {student.residence_type === "residential" ? (
                  <div className="space-y-1.5">
                    <span className="text-muted-foreground text-xs">Hostel / Dormitory & Room Details</span>
                    <p className="font-medium bg-muted/40 p-3 rounded-xl border border-border/50">
                      {student.dormitory_info || "No dormitory info provided"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">School Transport Service</span>
                      <Badge
                        variant="secondary"
                        className={
                          student.uses_transport
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-muted text-muted-foreground"
                        }
                      >
                        {student.uses_transport ? "Active (Yes)" : "Not Used (No)"}
                      </Badge>
                    </div>
                    {student.uses_transport && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/30 p-3 rounded-xl border border-border/50 text-xs">
                        <div>
                          <span className="text-muted-foreground text-[10px] uppercase font-bold block">Route</span>
                          <span className="font-semibold">{student.transport_route || "—"}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground text-[10px] uppercase font-bold block">Pickup Point</span>
                          <span className="font-semibold">{student.pickup_point || "—"}</span>
                        </div>
                        <div className="sm:col-span-2 pt-2 border-t border-border/40">
                          <span className="text-muted-foreground text-[10px] uppercase font-bold block">Vehicle / Bus No</span>
                          <span className="font-semibold">{student.vehicle_no || "—"}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="academic">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Marks & Performance History</CardTitle>
            </CardHeader>
            <CardContent>
              {marks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">No examination marks recorded yet.</p>
              ) : (
                <div className="divide-y divide-border/40">
                  {marks.map((m, idx) => (
                    <div key={idx} className="py-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-semibold text-foreground">{m.subjects?.name}</span>
                        <span className="text-xs text-muted-foreground block">{m.exams?.name}</span>
                      </div>
                      <div className="font-mono font-bold text-primary">
                        {m.total ?? m.total_marks ?? m.marks_obtained ?? "—"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="finance">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Fee & Tuition Payment History</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">No fee payments found for this student.</p>
              ) : (
                <div className="divide-y divide-border/40">
                  {payments.map((p, idx) => (
                    <div key={idx} className="py-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-semibold text-foreground">Receipt #{p.receipt_number}</span>
                        <span className="text-xs text-muted-foreground block">{formatDate(p.payment_date || p.created_at)}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-emerald-600 block">{formatCurrency(p.amount_paid)}</span>
                        <Badge variant="outline" className="text-[10px] uppercase">
                          {p.status || "Paid"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
