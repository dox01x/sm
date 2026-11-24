"use client";

import Link from "next/link";
import { ArrowLeft, Check, X, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { CANONICAL_PERMISSION_MATRIX } from "@/lib/rbac/permissions-map";
import type { UserRole } from "@/lib/rbac";

const ROLE_COLUMNS: { key: UserRole; label: string }[] = [
  { key: "super_admin", label: "Super Admin" },
  { key: "admin", label: "Admin" },
  { key: "exam_controller", label: "Exam Controller" },
  { key: "class_teacher", label: "Class Teacher" },
  { key: "accountant", label: "Accountant" },
];

export default function PermissionsMatrixPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        icon={SlidersHorizontal}
        title="Role-Based Permissions Matrix"
        actions={
          <Button
            asChild
            variant="outline"
            size="sm"
            className="min-h-[44px] sm:min-h-0 gap-1.5"
          >
            <Link href="/settings">
              <ArrowLeft className="w-4 h-4" /> All Settings
            </Link>
          </Button>
        }
      />

      {/* Mobile Stacked Card Layout (< 768px) */}
      <div className="md:hidden space-y-3">
        {CANONICAL_PERMISSION_MATRIX.map((row) => (
          <Card
            key={row.module}
            className="rounded-lg border border-border overflow-hidden bg-card"
          >
            <CardContent className="p-4 space-y-3">
              <h2 className="text-sm font-semibold text-foreground leading-snug">
                {row.module}
              </h2>
              <div className="grid grid-cols-1 gap-1.5">
                {ROLE_COLUMNS.map((col) => {
                  const allowed = row[col.key];
                  return (
                    <div
                      key={col.key}
                      className="flex items-center justify-between py-1.5 px-2.5 rounded-[var(--r-sm)] bg-surface-sunken/70 border border-border/60"
                    >
                      <span className="text-xs font-medium text-text-secondary">
                        {col.label}
                      </span>
                      {allowed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--success-text)]">
                          <Check className="size-3.5" strokeWidth={2.25} />
                          Allowed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
                          <X className="size-3.5 text-destructive/80" strokeWidth={2} />
                          Restricted
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Desktop Matrix Table (>= 768px) */}
      <Card className="hidden md:block rounded-lg border-border overflow-hidden">
        <CardContent className="p-0">
          <Table containerClassName="border-0 rounded-none bg-transparent">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                <TableHead className="p-3.5">Module / Feature Area</TableHead>
                {ROLE_COLUMNS.map((col) => (
                  <TableHead key={col.key} className="text-center p-3.5">
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {CANONICAL_PERMISSION_MATRIX.map((row) => (
                <TableRow
                  key={row.module}
                  className="border-border hover:bg-muted/30"
                >
                  <TableCell className="font-semibold text-foreground text-xs p-3.5">
                    {row.module}
                  </TableCell>
                  {ROLE_COLUMNS.map((col) => (
                    <TableCell key={col.key} className="p-3.5 text-center">
                      {row[col.key] ? (
                        <Check
                          className="w-4 h-4 text-[var(--success-text)] mx-auto"
                          aria-label="Allowed"
                        />
                      ) : (
                        <X
                          className="w-4 h-4 text-destructive/75 mx-auto"
                          aria-label="Restricted"
                        />
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
