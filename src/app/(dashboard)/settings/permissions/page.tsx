"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, X, SlidersHorizontal, ShieldCheck, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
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
  const [search, setSearch] = useState("");

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return CANONICAL_PERMISSION_MATRIX;
    return CANONICAL_PERMISSION_MATRIX.filter(
      (row) =>
        row.module.toLowerCase().includes(q) ||
        (row.category || "").toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={SlidersHorizontal}
        title={ROUTE_TERMINOLOGY["/settings/permissions"].title}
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

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-surface-sunken/60 px-4 py-3">
        <div className="flex items-start gap-2.5 text-xs text-text-secondary">
          <ShieldCheck className="size-4 text-primary shrink-0 mt-0.5" />
          <p>
            <strong className="text-foreground">System-Enforced Policy (Read-Only):</strong>{" "}
            Module access across all {CANONICAL_PERMISSION_MATRIX.length} modules is enforced by server route guards and database Row-Level Security. To change a staff member&apos;s access, update their assigned role in{" "}
            <Link href="/settings/users" className="font-medium text-[var(--link)] hover:underline">
              User Management
            </Link>
            .
          </p>
        </div>
        <div className="relative w-full sm:w-56 shrink-0">
          <Search className="size-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter modules..."
            aria-label="Filter permission modules"
            className="h-8 pl-8 text-xs bg-card"
          />
        </div>
      </div>

      {/* Mobile Stacked Card Layout (< 768px) */}
      <div className="md:hidden space-y-3">
        {filteredRows.map((row) => (
          <Card
            key={row.module}
            className="rounded-lg border border-border overflow-hidden bg-card"
          >
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground leading-snug">
                  {row.module}
                </h2>
                {row.category && (
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {row.category}
                  </Badge>
                )}
              </div>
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
                <TableHead>Module</TableHead>
                {ROLE_COLUMNS.map((col) => (
                  <TableHead key={col.key} className="text-center">
                    {col.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => (
                <TableRow
                  key={row.module}
                  className="border-border hover:bg-muted/30"
                >
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground text-xs">
                        {row.module}
                      </span>
                      {row.category && (
                        <Badge variant="outline" className="text-[10px] font-medium">
                          {row.category}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  {ROLE_COLUMNS.map((col) => (
                    <TableCell key={col.key} className="text-center">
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
              {filteredRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={ROLE_COLUMNS.length + 1} className="py-8 text-center text-xs text-text-muted">
                    No modules match &quot;{search}&quot;.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
