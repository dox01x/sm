"use client";

import Link from "next/link";
import { ArrowLeft, Check, X, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";

const PERMISSION_MATRIX = [
  { module: "Dashboard Overview", super_admin: true, admin: true, exam_controller: true, class_teacher: true, accountant: true, viewer: true },
  { module: "Student Management & Admissions", super_admin: true, admin: true, exam_controller: false, class_teacher: true, accountant: false, viewer: false },
  { module: "Classes & Sections Setup", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false, viewer: false },
  { module: "Exam Setup & Term Weightage", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false, viewer: false },
  { module: "Marks Entry & Bulk Import", super_admin: true, admin: true, exam_controller: true, class_teacher: true, accountant: false, viewer: false },
  { module: "Results Publication & Marksheets", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false, viewer: false },
  { module: "Fee Collection & Tuition", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: true, viewer: false },
  { module: "Salary, Expense & Daily Closing", super_admin: true, admin: true, exam_controller: false, class_teacher: false, accountant: true, viewer: false },
  { module: "Routine & Duty Timetable", super_admin: true, admin: true, exam_controller: true, class_teacher: false, accountant: false, viewer: false },
  { module: "User Accounts & Role Assignment", super_admin: true, admin: false, exam_controller: false, class_teacher: false, accountant: false, viewer: false },
];

export default function PermissionsMatrixPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        icon={SlidersHorizontal}
        title="Role-Based Permissions Matrix"
        subtitle="Security boundaries, data access restrictions, and administrative privileges for each operational role."
        actions={
          <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5 font-semibold">
            <Link href="/settings">
              <ArrowLeft className="w-4 h-4" /> All Settings
            </Link>
          </Button>
        }
      />

      <Card className="rounded-xl border-border shadow-xs overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                <TableHead className="text-xs font-semibold text-muted-foreground p-3.5">Module / Feature Area</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center p-3.5">Super Admin</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center p-3.5">Admin</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center p-3.5">Exam Controller</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center p-3.5">Class Teacher</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center p-3.5">Accountant</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center p-3.5">Viewer</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PERMISSION_MATRIX.map((row, idx) => (
                <TableRow key={idx} className="border-border hover:bg-muted/30">
                  <TableCell className="font-semibold text-foreground text-xs p-3.5">{row.module}</TableCell>
                  <TableCell className="p-3.5 text-center">
                    {row.super_admin ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-red-500 dark:text-red-400 mx-auto" />}
                  </TableCell>
                  <TableCell className="p-3.5 text-center">
                    {row.admin ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-red-500 dark:text-red-400 mx-auto" />}
                  </TableCell>
                  <TableCell className="p-3.5 text-center">
                    {row.exam_controller ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-red-500 dark:text-red-400 mx-auto" />}
                  </TableCell>
                  <TableCell className="p-3.5 text-center">
                    {row.class_teacher ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-red-500 dark:text-red-400 mx-auto" />}
                  </TableCell>
                  <TableCell className="p-3.5 text-center">
                    {row.accountant ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-red-500 dark:text-red-400 mx-auto" />}
                  </TableCell>
                  <TableCell className="p-3.5 text-center">
                    {row.viewer ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <X className="w-4 h-4 text-red-500 dark:text-red-400 mx-auto" />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
