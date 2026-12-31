"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { formatTaka } from "@/lib/finance-utils";
import { cn } from "@/lib/utils";

interface DiscountRecord {
  id: string;
  student_id: string;
  fee_type_code: string;
  academic_year: string;
  discount_type: "fixed" | "percentage";
  discount_value: number;
  reason: string;
  given_by_name?: string | null;
  status: "active" | "cancelled";
  cancel_reason?: string | null;
  created_at: string;
  students?: {
    name?: string | null;
    roll?: string | null;
    student_id?: string | null;
    classes?: { name?: string | null } | null;
    sections?: { name?: string | null } | null;
  } | null;
}

interface StudentOption {
  id: string;
  name: string;
  roll: string;
  student_code: string;
  class_name: string;
  section_name: string;
}

const FEE_HEAD_OPTIONS = [
  { value: "all", label: "All Monthly Fees" },
  { value: "tuition_fee", label: "Tuition Fee" },
  { value: "hostel_fee", label: "Hostel / Boarding Fee" },
  { value: "transport_fee", label: "Transport Fee" },
  { value: "exam_fee", label: "Examination Fee" },
  { value: "admission_fee", label: "Admission Fee" },
] as const;

const WAIVER_PRESETS = [
  { label: "Orphan Waiver (100%)", type: "percentage" as const, value: "100", reason: "Orphan (Yatim) full tuition waiver" },
  { label: "Merit Scholarship (50%)", type: "percentage" as const, value: "50", reason: "Merit scholarship (50% tuition concession)" },
  { label: "Sibling Discount (25%)", type: "percentage" as const, value: "25", reason: "Sibling concession policy" },
  { label: "Fixed Aid (BDT 500)", type: "fixed" as const, value: "500", reason: "Financial assistance concession" },
] as const;

export function DiscountsClient({
  students,
  currentAcademicYear,
}: {
  students: StudentOption[];
  currentAcademicYear: string;
}) {
  const [discounts, setDiscounts] = useState<DiscountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"active" | "cancelled" | "all">("active");
  const [searchQuery, setSearchQuery] = useState("");

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [feeHead, setFeeHead] = useState("all");
  const [academicYear, setAcademicYear] = useState(currentAcademicYear);
  const [discountType, setDiscountType] = useState<"fixed" | "percentage">("percentage");
  const [discountValue, setDiscountValue] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<DiscountRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const loadDiscounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/finance/discounts", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load discounts");
      }
      setDiscounts((json.discounts ?? []) as DiscountRecord[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load discounts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiscounts();
  }, [loadDiscounts]);

  const filteredDiscounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return discounts.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (d.students?.name || "").toLowerCase().includes(q) ||
        (d.students?.roll || "").toLowerCase().includes(q) ||
        (d.students?.classes?.name || "").toLowerCase().includes(q) ||
        d.reason.toLowerCase().includes(q) ||
        d.fee_type_code.toLowerCase().includes(q)
      );
    });
  }, [discounts, statusFilter, searchQuery]);

  const filteredStudentOptions = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students.slice(0, 80);
    return students
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.roll.toLowerCase().includes(q) ||
          s.class_name.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [students, studentSearch]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = Number(discountValue);
    if (!selectedStudentId) {
      toast.error("Please select a student");
      return;
    }
    if (!Number.isFinite(numVal) || numVal <= 0) {
      toast.error("Enter a valid positive discount amount or percentage");
      return;
    }
    if (discountType === "percentage" && numVal > 100) {
      toast.error("Percentage discount cannot exceed 100%");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/finance/discounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: selectedStudentId,
          fee_type_code: feeHead,
          academic_year: academicYear.trim() || currentAcademicYear,
          discount_type: discountType,
          discount_value: numVal,
          reason: reason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save discount");
      }
      toast.success("Permanent fee discount assigned");
      setCreateOpen(false);
      setSelectedStudentId("");
      setDiscountValue("");
      setReason("");
      await loadDiscounts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save discount");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget || cancelReason.trim().length < 3) {
      toast.error("Provide a cancellation reason (at least 3 characters)");
      return;
    }
    setCancelling(true);
    try {
      const res = await fetch("/api/finance/discounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: cancelTarget.id,
          cancel_reason: cancelReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to revoke discount");
      }
      toast.success("Fee discount revoked");
      setCancelTarget(null);
      setCancelReason("");
      await loadDiscounts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke discount");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/finance/discounts"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadDiscounts}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              className={SURFACE_MASTHEAD_PRIMARY}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Assign discount</span>
            </Button>
          </>
        }
      />

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SegmentedControl<"active" | "cancelled" | "all">
            ariaLabel="Filter discounts by status"
            size="sm"
            value={statusFilter}
            onValueChange={setStatusFilter}
            options={[
              { value: "active", label: "Active" },
              { value: "cancelled", label: "Cancelled" },
              { value: "all", label: "All" },
            ]}
          />

          <div className="relative w-full sm:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, class, reason"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={6} />
            </div>
          ) : filteredDiscounts.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <Percent className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No fee discounts found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Fee Head & Session</th>
                    <th className="py-3 px-4 text-right">Concession</th>
                    <th className="py-3 px-4">Reason & Approved By</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {filteredDiscounts.map((d) => (
                    <tr key={d.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">{d.students?.name || "Student"}</div>
                        <div className="text-[12.5px] text-text-secondary tabular-nums">
                          {[d.students?.classes?.name, d.students?.sections?.name, d.students?.roll ? `Roll ${d.students.roll}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-foreground capitalize">
                          {d.fee_type_code === "all"
                            ? "All Monthly Fees"
                            : d.fee_type_code.replace(/_/g, " ")}
                        </div>
                        <div className="text-[12.5px] text-text-muted tabular-nums">
                          Session {d.academic_year}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-foreground">
                        {d.discount_type === "percentage"
                          ? `${Number(d.discount_value)}%`
                          : formatTaka(Number(d.discount_value))}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-foreground line-clamp-2">{d.reason}</div>
                        <div className="text-[12px] text-text-muted">
                          By {d.given_by_name || "Administrator"}
                          {d.cancel_reason ? ` · Revoked: ${d.cancel_reason}` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          variant={d.status === "active" ? "success" : "neutral"}
                          className="capitalize"
                        >
                          {d.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {d.status === "active" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCancelTarget(d);
                              setCancelReason("");
                            }}
                          >
                            <Ban className="size-3.5" aria-hidden="true" />
                            <span>Revoke</span>
                          </Button>
                        ) : (
                          <span className="text-[12.5px] text-text-muted">Revoked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Assign Discount Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign permanent fee discount</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 py-1">
            <div className="flex flex-wrap gap-1.5">
              {WAIVER_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setDiscountType(preset.type);
                    setDiscountValue(preset.value);
                    setReason(preset.reason);
                  }}
                  className="px-2.5 py-1 rounded-md border border-border-strong bg-card hover:border-primary hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] text-[12px] font-medium text-foreground transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="discount-student-search">Find Student</Label>
              <Input
                id="discount-student-search"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Filter by student name, roll, or class"
                className="h-9"
              />
              <Select
                value={selectedStudentId || undefined}
                onValueChange={setSelectedStudentId}
              >
                <SelectTrigger aria-label="Select student">
                  <SelectValue placeholder={`Select student (${filteredStudentOptions.length} shown)`} />
                </SelectTrigger>
                <SelectContent>
                  {filteredStudentOptions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} — {s.class_name}
                      {s.section_name ? ` (${s.section_name})` : ""} · Roll {s.roll}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="discount-fee-head">Applies To</Label>
                <Select value={feeHead} onValueChange={setFeeHead}>
                  <SelectTrigger id="discount-fee-head" aria-label="Applies To">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FEE_HEAD_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="discount-year">Academic Year</Label>
                <Input
                  id="discount-year"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="discount-type">Discount Type</Label>
                <Select
                  value={discountType}
                  onValueChange={(v) => setDiscountType(v as "fixed" | "percentage")}
                >
                  <SelectTrigger id="discount-type" aria-label="Discount Type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage (%)</SelectItem>
                    <SelectItem value="fixed">Fixed Amount (BDT)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="discount-value">
                  {discountType === "percentage" ? "Percentage (1–100)" : "Amount (BDT)"}
                </Label>
                <Input
                  id="discount-value"
                  type="number"
                  min="1"
                  max={discountType === "percentage" ? "100" : undefined}
                  step="any"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="discount-reason">Approval Reason</Label>
              <Input
                id="discount-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                minLength={3}
                placeholder="e.g. Orphan waiver approved by Principal"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                Save Concession
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Revoke Discount Dialog */}
      <Dialog open={!!cancelTarget} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke Fee Discount</DialogTitle>
            <DialogDescription>
              Revoking removes this ongoing concession for {cancelTarget?.students?.name || "this student"} on future fee bills.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="revoke-reason">Reason for Revocation</Label>
            <Input
              id="revoke-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Scholarship period ended"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)} disabled={cancelling}>
              Keep Active
            </Button>
            <Button
              variant="destructive"
              disabled={cancelling || cancelReason.trim().length < 3}
              onClick={handleCancelConfirm}
            >
              {cancelling && <Loader2 className="size-4 mr-1.5 animate-spin" />}
              Confirm Revoke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
