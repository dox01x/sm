"use client";

import React, { useEffect, useMemo, useState } from "react";
import { formatTaka } from "@/lib/finance-utils";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { PaymentStatusBadge } from "./PaymentStatusBadge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Printer, Search, Ban, Receipt } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { FeeDetailItem } from "@/types/finance";

export interface PaymentHistoryItem {
  id: string;
  receipt_number: string;
  student_name?: string;
  class_name: string;
  section?: string;
  roll?: string;
  fee_type: string;
  fee_details?: FeeDetailItem[] | null;
  month?: number | null;
  year?: number | null;
  amount_due: number;
  amount_paid: number;
  discount?: number;
  fine?: number;
  payment_method: string;
  payment_date: string;
  status: string;
  void_reason?: string | null;
  note?: string | null;
  collected_by?: string | null;
}

interface PaymentHistoryTableProps {
  payments: PaymentHistoryItem[];
  onViewReceipt: (payment: PaymentHistoryItem) => void;
  onVoidPayment?: (payment: PaymentHistoryItem) => void;
  showActions?: boolean;
}

function useIsDesktopViewport(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

interface RowProps {
  payment: PaymentHistoryItem;
  showActions: boolean;
  onViewReceipt: (payment: PaymentHistoryItem) => void;
  onVoidPayment?: (payment: PaymentHistoryItem) => void;
}

const PaymentDesktopRow = React.memo(function PaymentDesktopRow({
  payment: p,
  showActions,
  onViewReceipt,
  onVoidPayment,
}: RowProps) {
  const isVoid = p.status === "void" || p.status === "refunded";

  return (
    <TableRow
      className={`group transition-colors ${isVoid ? "opacity-60 bg-surface-sunken/50" : ""}`}
    >
      <TableCell className="font-mono font-medium text-foreground">
        {p.receipt_number}
      </TableCell>
      <TableCell>
        <div className="font-medium text-foreground group-hover:text-primary transition-colors">
          {p.student_name || "N/A"}
        </div>
        <div className="text-xs text-text-muted">
          {p.class_name} {p.section ? `(${p.section})` : ""}{" "}
          {p.roll ? `• Roll: ${p.roll}` : ""}
        </div>
      </TableCell>
      <TableCell className="capitalize text-text-secondary">
        {p.fee_type.replace(/_/g, " ")}
      </TableCell>
      <TableCell className="text-right font-semibold font-mono tabular-nums text-foreground">
        {formatTaka(p.amount_paid)}
      </TableCell>
      <TableCell className="capitalize text-xs text-text-muted">
        {p.payment_method.replace(/_/g, " ")}
      </TableCell>
      <TableCell className="text-xs text-text-muted font-mono">
        {p.payment_date
          ? new Date(p.payment_date).toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
          : "N/A"}
      </TableCell>
      <TableCell className="text-center">
        {isVoid ? (
          <Badge
            variant="neutral"
            className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium"
          >
            <Ban className="w-3 h-3 mr-1" />
            Voided
          </Badge>
        ) : (
          <PaymentStatusBadge status={p.status || "SUCCESS"} />
        )}
      </TableCell>
      {showActions && (
        <TableCell className="text-right sticky right-0 z-10 bg-card group-hover:bg-muted whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            <Button
              size="xs"
              variant="outline"
              className="gap-1.5 whitespace-nowrap shrink-0"
              onClick={() => onViewReceipt(p)}
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Receipt</span>
            </Button>
            {!isVoid && onVoidPayment && (
              <Button
                size="icon-xs"
                variant="ghost"
                className="shrink-0 text-text-muted hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                onClick={() => onVoidPayment(p)}
                title="Void Payment"
                aria-label="Void Payment"
              >
                <Ban className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </TableCell>
      )}
    </TableRow>
  );
});

const PaymentMobileCard = React.memo(function PaymentMobileCard({
  payment: p,
  showActions,
  onViewReceipt,
  onVoidPayment,
}: RowProps) {
  const isVoid = p.status === "void" || p.status === "refunded";

  return (
    <Card className={`rounded-xl border-border shadow-none ${isVoid ? "opacity-60" : ""}`}>
      <CardContent className="p-4 space-y-3">
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0">
            <div className="font-mono text-xs font-semibold text-primary truncate">
              {p.receipt_number}
            </div>
            <div className="font-semibold text-sm text-foreground truncate">
              {p.student_name || "N/A"}
            </div>
            <div className="text-xs text-text-muted truncate">
              {p.class_name} {p.section ? `(${p.section})` : ""}{" "}
              {p.roll ? `• Roll: ${p.roll}` : ""}
            </div>
          </div>
          {isVoid ? (
            <Badge
              variant="neutral"
              className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium shrink-0"
            >
              <Ban className="w-3 h-3 mr-1" />
              Voided
            </Badge>
          ) : (
            <PaymentStatusBadge status={p.status || "SUCCESS"} />
          )}
        </div>

        <div className="flex justify-between items-center text-sm pt-2 border-t border-border">
          <span className="text-xs text-text-muted capitalize">
            {p.fee_type.replace(/_/g, " ")} • {p.payment_method.replace(/_/g, " ")}
          </span>
          <span className="font-bold font-mono tabular-nums text-foreground">
            {formatTaka(p.amount_paid)}
          </span>
        </div>

        {showActions && (
          <div className="flex items-center gap-2 pt-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 min-h-[44px] rounded-lg text-xs gap-1.5"
              onClick={() => onViewReceipt(p)}
            >
              <Printer className="w-3.5 h-3.5" />
              View Receipt
            </Button>
            {!isVoid && onVoidPayment && (
              <Button
                size="sm"
                variant="ghost"
                className="min-h-[44px] min-w-[44px] rounded-lg text-xs text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                onClick={() => onVoidPayment(p)}
                aria-label="Void Payment"
              >
                <Ban className="w-4 h-4" />
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
});

export function PaymentHistoryTable({
  payments,
  onViewReceipt,
  onVoidPayment,
  showActions = true,
}: PaymentHistoryTableProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const debouncedSearch = useDebounce(search, 300);
  const isDesktop = useIsDesktopViewport();

  const filteredPayments = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return payments.filter((p) => {
      const matchesSearch =
        !query ||
        p.receipt_number.toLowerCase().includes(query) ||
        (p.student_name || "").toLowerCase().includes(query) ||
        (p.roll || "").toLowerCase().includes(query) ||
        p.class_name.toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "completed" &&
          p.status !== "void" &&
          p.status !== "refunded") ||
        (statusFilter === "void" &&
          (p.status === "void" || p.status === "refunded"));

      return matchesSearch && matchesStatus;
    });
  }, [payments, debouncedSearch, statusFilter]);

  return (
    <div className="space-y-4 font-sans">
      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
          <Input
            aria-label="Search payment receipts"
            placeholder="Search by receipt no, student, roll..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-[40px] sm:h-[38px] text-sm"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              size="sm"
              aria-label="Filter payment status"
              className="w-full sm:w-44 text-sm"
            >
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="void">Voided</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Single-branch responsive render (avoids double-mounting desktop + mobile rows) */}
      {filteredPayments.length === 0 ? (
        <EmptyState
          compact
          icons={[Receipt, Search]}
          title="No payment records found"
          description={
            debouncedSearch || statusFilter !== "all"
              ? "Try adjusting your search query or status filter."
              : "No tuition payment receipts have been recorded yet."
          }
          action={
            debouncedSearch || statusFilter !== "all"
              ? {
                  label: "Reset filters",
                  onClick: () => {
                    setSearch("");
                    setStatusFilter("all");
                  },
                }
              : undefined
          }
        />
      ) : isDesktop ? (
        <Table containerClassName="shadow-none overflow-x-auto">
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">Receipt No</TableHead>
              <TableHead className="whitespace-nowrap">Student</TableHead>
              <TableHead className="whitespace-nowrap">Fee Category</TableHead>
              <TableHead className="text-right whitespace-nowrap">Amount (BDT)</TableHead>
              <TableHead className="whitespace-nowrap">Method</TableHead>
              <TableHead className="whitespace-nowrap">Date</TableHead>
              <TableHead className="text-center whitespace-nowrap">Status</TableHead>
              {showActions && (
                <TableHead className="text-right sticky right-0 z-20 bg-[var(--surface-sunken)] whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                  Actions
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredPayments.map((p) => (
              <PaymentDesktopRow
                key={p.id || p.receipt_number}
                payment={p}
                showActions={showActions}
                onViewReceipt={onViewReceipt}
                onVoidPayment={onVoidPayment}
              />
            ))}
          </TableBody>
        </Table>
      ) : (
        <div className="space-y-3">
          {filteredPayments.map((p) => (
            <PaymentMobileCard
              key={p.id || p.receipt_number}
              payment={p}
              showActions={showActions}
              onViewReceipt={onViewReceipt}
              onVoidPayment={onVoidPayment}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default PaymentHistoryTable;
