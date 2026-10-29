"use client";

import Link from "next/link";
import { ArrowLeft, Check, X, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { CANONICAL_PERMISSION_MATRIX } from "@/lib/rbac/permissions-map";

const PERMISSION_MATRIX = CANONICAL_PERMISSION_MATRIX;

export default function PermissionsMatrixPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        icon={SlidersHorizontal}
        title="Role-Based Permissions Matrix"
        subtitle="Security boundaries, data access restrictions, and administrative privileges for each operational role."
        actions={
          <Button asChild variant="outline" size="sm" className=" gap-1.5 ">
            <Link href="/settings">
              <ArrowLeft className="w-4 h-4" /> All Settings
            </Link>
          </Button>
        }
      />

      <Card className="rounded-lg border-border overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                <TableHead className=" p-3.5">Module / Feature Area</TableHead>
                <TableHead className=" text-center p-3.5">Super Admin</TableHead>
                <TableHead className=" text-center p-3.5">Admin</TableHead>
                <TableHead className=" text-center p-3.5">Exam Controller</TableHead>
                <TableHead className=" text-center p-3.5">Class Teacher</TableHead>
                <TableHead className=" text-center p-3.5">Accountant</TableHead>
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
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
