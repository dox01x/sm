"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Copy, CreditCard, Loader2, Printer, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PartitionBar } from "@/components/ui/stat-card-group";
import { formatTaka } from "@/lib/finance-utils";
import { formatDhakaDate } from "@/lib/date-utils";
import { generateIdempotencyKey } from "@/lib/payment/idempotency";
import type { PortalDuesSummary, PortalPayment } from "@/lib/portal/types";

interface PortalDuesTabProps {
  studentId: string;
  dues: PortalDuesSummary;
  payments: PortalPayment[];
  onPrintReceipt: (payment: PortalPayment, format: "standard" | "dual") => void;
  onPaymentComplete?: () => void;
}

/**
 * Student & Guardian fee ledger featuring a PartitionBar settlement overview,
 * 12-month schedule grid, institutional fees, online gateway pay, and printable payment receipts.
 */
export function PortalDuesTab({
  studentId,
  dues,
  payments,
  onPrintReceipt,
  onPaymentComplete,
}: PortalDuesTabProps) {
  const [paying, setPaying] = useState(false);
  const [gateway, setGateway] = useState<"sslcommerz" | "bkash">("sslcommerz");
  const paidAmount = Math.max(0, dues.totalPaid);
  const outstandingAmount = Math.max(0, dues.totalOutstanding);

  const handlePayOnline = async () => {
    if (paying || outstandingAmount <= 0) return;
    const yearNum = Number(dues.academicYear) || new Date().getFullYear();

    const monthlyItems = dues.months
      .filter((m) => (m.status === "overdue" || m.status === "due" || m.status === "partial") && m.remaining > 0)
      .map((m) => ({
        type: "tuition",
        amount: m.remaining,
        month: m.month,
        year: yearNum,
      }));

    const nonMonthlyItems =
      monthlyItems.length > 0
        ? []
        : dues.nonMonthlyFees
            .filter((f) => !f.isPaid && f.amount > 0)
            .map((f) => ({
              type: f.feeType,
              amount: f.amount,
              year: yearNum,
              description: f.description || undefined,
            }));

    const feeDetails = monthlyItems.length > 0 ? monthlyItems : nonMonthlyItems;
    if (feeDetails.length === 0) {
      toast.error("No payable fee items found for online checkout.");
      return;
    }

    setPaying(true);
    try {
      const res = await fetch("/api/finance/payment/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": generateIdempotencyKey("portal_pay"),
        },
        body: JSON.stringify({
          student_id: studentId,
          fee_details: feeDetails,
          year: yearNum,
          gateway,
          payment_method: gateway,
          client_redirect_url: `${window.location.origin}/portal`,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        redirect_url?: string;
        error?: string;
      };

      if (!res.ok || !json.success) {
        toast.error(json.error || "Online payment gateway is currently unavailable.");
        return;
      }

      if (json.redirect_url) {
        window.location.href = json.redirect_url;
        return;
      }

      toast.success("Payment initiated successfully.");
      onPaymentComplete?.();
    } catch {
      toast.error("Failed to connect to online payment gateway.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="space-y-5">
      {dues.totalOutstanding > 0 ? (
        <div
          role="status"
          className="bg-[var(--danger-bg)] border border-[var(--danger-border)] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[var(--danger-text)]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="size-5 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                Outstanding Tuition Dues: {formatTaka(dues.totalOutstanding)}
              </h2>
              <p className="text-xs sm:text-sm opacity-90 mt-0.5">
                Please settle tuition dues for Academic Year {dues.academicYear} at
                the school accounts desk or via official payment channels.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
            <Select
              value={gateway}
              onValueChange={(val) => setGateway(val as "sslcommerz" | "bkash")}
              disabled={paying}
            >
              <SelectTrigger
                aria-label="Select payment gateway"
                className="w-[116px] border-[var(--danger-border)]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sslcommerz">Card</SelectItem>
                <SelectItem value="bkash">bKash</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              onClick={() => void handlePayOnline()}
              disabled={paying}
              className="gap-1.5"
            >
              {paying ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
              {paying ? "Redirecting..." : "Pay Online"}
            </Button>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="bg-[var(--success-bg)] border border-[var(--success-border)] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[var(--success-text)]"
        >
          <div className="flex items-center gap-3">
            <CheckCircle2 className="size-5 shrink-0" strokeWidth={1.75} />
            <div>
              <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                Tuition Account Cleared
              </h2>
              <p className="text-xs sm:text-sm opacity-90">
                All scheduled tuition fees up to the current month have been settled.
              </p>
            </div>
          </div>
          <Badge variant="success" dot className="self-start sm:self-auto font-mono">
            Cleared
          </Badge>
        </div>
      )}

      {/* Tuition Progress Partition Bar + Monthly Breakdown */}
      <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
              Academic Year {dues.academicYear} Tuition Schedule
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Monthly rate:{" "}
              <strong className="text-foreground font-mono">
                {formatTaka(dues.monthlyTuitionRate)}
              </strong>{" "}
              / month
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="neutral" className="font-mono h-7 px-2.5">
              Scheduled: {formatTaka(dues.totalScheduled)}
            </Badge>
            <Badge variant="success" className="font-mono h-7 px-2.5">
              Paid: {formatTaka(dues.totalPaid)}
            </Badge>
          </div>
        </div>

        {(paidAmount > 0 || outstandingAmount > 0) && (
          <div className="px-4 sm:px-5 pt-4 pb-1">
            <PartitionBar
              segments={[
                {
                  id: "paid",
                  label: "Paid Tuition",
                  value: paidAmount,
                  displayValue: formatTaka(paidAmount),
                  colorVar: "var(--success)",
                },
                {
                  id: "outstanding",
                  label: "Outstanding Balance",
                  value: outstandingAmount,
                  displayValue: formatTaka(outstandingAmount),
                  colorVar: "var(--danger)",
                },
              ]}
            />
          </div>
        )}

        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {dues.months.map((m) => (
              <div
                key={m.month}
                className="p-3.5 rounded-lg border border-border bg-background/55 flex flex-col justify-between hover:border-border-strong transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="font-semibold text-[13px] text-foreground">
                    {m.monthName}
                  </span>
                  <Badge
                    variant={
                      m.status === "paid"
                        ? "success"
                        : m.status === "partial"
                          ? "warning"
                          : m.status === "overdue"
                            ? "destructive"
                            : m.status === "due"
                              ? "info"
                              : "neutral"
                    }
                    className="text-[13px] font-mono h-5 px-1.5 shrink-0"
                  >
                    {m.status}
                  </Badge>
                </div>

                <div className="text-xs space-y-1">
                  <div className="flex justify-between gap-3 text-text-secondary">
                    <span className="shrink-0">Scheduled</span>
                    <span className="font-mono text-foreground tabular-nums text-right shrink-0">
                      {formatTaka(m.scheduled)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-text-secondary">
                    <span className="shrink-0">Paid</span>
                    <span className="font-mono font-semibold text-[var(--success-text)] tabular-nums text-right shrink-0">
                      {formatTaka(m.paid)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 pt-1.5 border-t border-border">
                    <span className="font-medium text-foreground shrink-0">Balance</span>
                    <span
                      className={`font-mono font-semibold tabular-nums text-right shrink-0 ${
                        m.remaining > 0
                          ? "text-[var(--danger-text)]"
                          : "text-[var(--success-text)]"
                      }`}
                    >
                      {formatTaka(m.remaining)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Annual & Institutional Fees */}
      {dues.nonMonthlyFees.length > 0 && (
        <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
              Annual &amp; Institutional Fees
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Session admission, term exam fees, and facility charges.
            </p>
          </div>
          <div className="divide-y divide-border">
            {dues.nonMonthlyFees.map((fee) => {
              const formattedType = fee.feeType
                .replace(/_/g, " ")
                .replace(/\bmct\b/gi, "MCT")
                .replace(/\b\w/g, (c) => c.toUpperCase());
              const displayTitle = fee.description?.trim() || `${formattedType} Fee`;
              return (
              <div
                key={fee.id}
                className="p-3.5 sm:px-5 flex items-center justify-between gap-3 text-[13px]"
              >
                <div>
                  <span className="font-semibold text-foreground block">
                    {displayTitle}
                  </span>
                  <span className="text-[13px] text-text-muted">
                    {formattedType}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatTaka(fee.amount)}
                  </span>
                  <Badge
                    variant={fee.isPaid ? "success" : "warning"}
                    dot
                    className="text-[13px] font-mono"
                  >
                    {fee.isPaid ? "PAID" : "PENDING"}
                  </Badge>
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Verified Payment Receipts */}
      <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
            Verified Payment Receipts
          </h2>
          <p className="text-xs text-text-secondary mt-0.5">
            Official payment transactions recorded on student account.
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="p-5">
            <EmptyState
              compact
              icons={[Receipt, CreditCard]}
              title="No payment receipts yet"
              description="Official tuition and fee receipts will appear here once transactions are processed."
            />
          </div>
        ) : (
          <div className="divide-y divide-border">
            {payments.map((pay) => (
              <div
                key={pay.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-xs text-primary">
                      {pay.receipt_number}
                    </span>
                    <span className="text-xs text-text-muted">
                      · {formatDhakaDate(pay.payment_date)}
                    </span>
                  </div>
                  <p className="text-[13.5px] font-semibold text-foreground">
                    {pay.fee_type || "Tuition Fee"}{" "}
                    {pay.month ? `(Month ${pay.month}/${pay.year || ""})` : ""}
                  </p>
                  <p className="text-xs text-text-muted capitalize">
                    Method: {pay.payment_method || "Cash"}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                  <span className="font-mono font-semibold text-sm text-foreground tabular-nums mr-1">
                    {formatTaka(pay.amount_paid)}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="default"
                        className="px-3.5 font-medium gap-1.5"
                      >
                        <Printer className="size-3.5 text-primary" />
                        <span>Print Receipt</span>
                        <ChevronDown className="size-3.5 text-text-muted" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onPrintReceipt(pay, "standard")}>
                        <Printer className="size-4" />
                        <span>Standard Receipt</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => onPrintReceipt(pay, "dual")}>
                        <Copy className="size-4" />
                        <span>Dual Copy (Student + Office)</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
