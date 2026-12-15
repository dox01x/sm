"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ROLE_LABELS_EN, type UserRole } from "@/lib/rbac";
import { CANONICAL_PERMISSION_MATRIX } from "@/lib/rbac/permissions-map";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  SURFACE_CARD,
  SURFACE_LINK,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";

const ROLE_ORDER: UserRole[] = [
  "super_admin",
  "admin",
  "exam_controller",
  "class_teacher",
  "accountant",
];

export interface AccessSecurityTabProps {
  role: UserRole | null;
}

export function AccessSecurityTab({ role }: AccessSecurityTabProps) {
  const totalModules = CANONICAL_PERMISSION_MATRIX.length;

  return (
    <div className="space-y-6">
      {/* Section 1: Access management */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={SURFACE_SECTION_TITLE}>Access management</h2>
          <p className="text-[13.5px] text-text-secondary mt-1">
            Server route guards and database row-level security enforce all role boundaries.
          </p>
        </div>

        <div className="divide-y divide-border">
          {role === "super_admin" && (
            <div className="px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-semibold text-foreground">
                    User accounts and role assignments
                  </h3>
                  <Badge variant="default">Super Admin</Badge>
                </div>
                <p className="text-[13.5px] text-text-secondary leading-relaxed">
                  Supported roles: {Object.values(ROLE_LABELS_EN).join(", ")}. Class Teacher accounts can be scoped to specific classes and sections.
                </p>
              </div>
              <Button
                asChild
                className={`${SURFACE_MASTHEAD_PRIMARY} shrink-0 w-full sm:w-auto`}
              >
                <Link href="/settings/users">
                  Manage users
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            </div>
          )}

          <div className="px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-semibold text-foreground">
                  Role permissions matrix
                </h3>
                <Badge variant="neutral" className="tabular-nums">
                  {totalModules} modules
                </Badge>
              </div>
              <p className="text-[13.5px] text-text-secondary leading-relaxed">
                Read-only verification of server- and client-enforced access across every module and administrative workflow.
              </p>
            </div>
            <Button
              asChild
              variant="outline"
              className={`${SURFACE_MASTHEAD_OUTLINE} shrink-0 w-full sm:w-auto`}
            >
              <Link href="/settings/permissions">
                View permissions matrix
                <ArrowUpRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Section 2: Role capability overview */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div>
            <h2 className={SURFACE_SECTION_TITLE}>Role capability overview</h2>
            <p className="text-[13.5px] text-text-secondary mt-1">
              Module coverage derived from the canonical role-based permission matrix.
            </p>
          </div>
          <Link href="/settings/permissions" className={`${SURFACE_LINK} self-start sm:self-auto`}>
            Open full matrix
          </Link>
        </div>

        <Table variant="plain" density="compact">
          <TableHeader>
            <TableRow>
              <TableHead>Staff role</TableHead>
              <TableHead className="text-right sm:text-left sm:w-48">
                Permitted modules
              </TableHead>
              <TableHead className="hidden sm:table-cell">Coverage</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ROLE_ORDER.map((roleKey) => {
              const allowedCount = CANONICAL_PERMISSION_MATRIX.filter(
                (row) => Boolean(row[roleKey])
              ).length;
              const pct =
                totalModules > 0
                  ? Math.round((allowedCount / totalModules) * 100)
                  : 0;
              const isCurrent = role === roleKey;

              return (
                <TableRow key={roleKey}>
                  <TableCell className="font-semibold text-foreground whitespace-normal">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{ROLE_LABELS_EN[roleKey]}</span>
                      {isCurrent && <Badge variant="default">Your role</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="tabular-nums text-text-secondary text-right sm:text-left">
                    <span className="font-semibold text-foreground">
                      {allowedCount}
                    </span>{" "}
                    of {totalModules} ({pct}%)
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div
                      role="progressbar"
                      aria-label={`${ROLE_LABELS_EN[roleKey]} module coverage`}
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1.5 w-full max-w-xs rounded-full bg-secondary overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
