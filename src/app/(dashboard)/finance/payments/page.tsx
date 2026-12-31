"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  PaymentHistoryTable,
  type PaymentHistoryItem,
} from "@/components/finance/PaymentHistoryTable";
import { createClient } from "@/lib/supabase/client";
import {
  getCachedAccountantName,
  getCachedSchoolInfo,
} from "@/lib/cache/master-data-cache";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import { formatTaka, getMonthName, roundCurrency } from "@/lib/finance-utils";
import type { ReceiptFormat } from "@/lib/finance-receipt-template";
import { printHtmlDirectly } from "@/lib/print-utils";

const PrintReceipt = dynamic(
  () => import("@/components/finance/PrintReceipt"),
  { ssr: false }
);
import type { FeeDetailItem, TuitionReceiptData } from "@/types/finance";
import {
  Banknote,
  RotateCcw,
  AlertCircle,
  RefreshCw,
  PlusCircle,
  Loader2,
  Printer,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Credenza,
  CredenzaContent,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaDescription,
  CredenzaFooter,
} from "@/components/ui/credenza";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

const PAGE_SIZE = 50;
const PAYMENT_STATS_FALLBACK_PAGE_SIZE = 1000;

type BrowserSupabase = ReturnType<typeof createClient>;

interface PaymentStats {
  totalCollected: number;
  totalCompletedCount: number;
  totalVoidCount: number;
}

interface SchoolHeaderInfo {
  name: string;
  address: string;
  phone: string;
  email?: string;
  established_year?: string | number;
  logo_url?: string;
  website?: string;
  principal_name?: string;
  accountant_name?: string;
}

interface UnsettledOrderRow {
  id: string;
  status: string;
  created_at: string;
}

interface RawTuitionPaymentRow {
  id: string;
  receipt_number: string;
  student_name?: string | null;
  class_name?: string | null;
  section?: string | null;
  roll?: string | null;
  fee_type?: string | null;
  fee_details?: FeeDetailItem[] | null;
  month?: number | null;
  year?: number | null;
  amount_due?: number | null;
  amount_paid?: number | null;
  discount?: number | null;
  fine?: number | null;
  payment_method?: string | null;
  payment_date?: string | null;
  status?: string | null;
  void_reason?: string | null;
  note?: string | null;
  collected_by?: string | null;
  students?:
  | {
    name?: string | null;
    roll?: string | null;
    student_id?: string | null;
    classes?: { name?: string | null } | null;
    sections?: { name?: string | null } | null;
  }
  | null;
}

interface FinanceSummaryRpcPayload {
  tuition_total_paid?: number | string | null;
  tuition_count?: number | string | null;
  tuition_void_count?: number | string | null;
}

async function fetchPaymentStatsFallback(
  supabase: BrowserSupabase
): Promise<PaymentStats> {
  const { count, error: countError } = await supabase
    .from("tuition_payments")
    .select("id", { count: "exact", head: true });

  if (countError) throw countError;

  const pages = Math.ceil((count || 0) / PAYMENT_STATS_FALLBACK_PAGE_SIZE);
  const pageResults = await Promise.all(
    Array.from({ length: pages }, (_, idx) =>
      supabase
        .from("tuition_payments")
        .select("status, amount_paid")
        .order("id", { ascending: true })
        .range(
          idx * PAYMENT_STATS_FALLBACK_PAGE_SIZE,
          idx * PAYMENT_STATS_FALLBACK_PAGE_SIZE + PAYMENT_STATS_FALLBACK_PAGE_SIZE - 1
        )
    )
  );

  let totalCollected = 0;
  let totalCompletedCount = 0;
  let totalVoidCount = 0;

  for (const { data, error } of pageResults) {
    if (error) throw error;

    for (const payment of data || []) {
      if (payment.status === "void" || payment.status === "refunded") {
        totalVoidCount++;
      } else {
        totalCompletedCount++;
        totalCollected = roundCurrency(
          totalCollected + Number(payment.amount_paid || 0)
        );
      }
    }
  }

  return { totalCollected, totalCompletedCount, totalVoidCount };
}

async function fetchPaymentStats(
  supabase: BrowserSupabase
): Promise<PaymentStats> {
  const { data, error } = await supabase.rpc("get_finance_summary_stats");

  if (!error && data && typeof data === "object" && !Array.isArray(data)) {
    const payload = data as FinanceSummaryRpcPayload;
    return {
      totalCollected: roundCurrency(Number(payload.tuition_total_paid ?? 0)),
      totalCompletedCount: Number(payload.tuition_count ?? 0),
      totalVoidCount: Number(payload.tuition_void_count ?? 0),
    };
  }

  return fetchPaymentStatsFallback(supabase);
}

const RECEIPT_FORMAT_OPTIONS: Array<{ id: ReceiptFormat; label: string }> = [
  { id: "standard", label: "Standard (A4)" },
  { id: "dual", label: "Dual Copy (A4)" },
  { id: "pos", label: "POS Thermal (80mm)" },
];

export default function PaymentsPage() {
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentHistoryItem[]>([]);
  const [unsettledOrders, setUnsettledOrders] = useState<UnsettledOrderRow[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolHeaderInfo | null>(null);

  // Pagination state
  const [page, setPage] = useState(1);
  const [totalPaymentsCount, setTotalPaymentsCount] = useState(0);

  // Statistics
  const [stats, setStats] = useState({
    totalCollected: 0,
    totalCompletedCount: 0,
    totalVoidCount: 0,
    totalPendingCount: 0,
  });

  // Receipt Modal State
  const [selectedReceipt, setSelectedReceipt] = useState<TuitionReceiptData | null>(null);
  const [selectedReceiptPaymentId, setSelectedReceiptPaymentId] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptFormat, setReceiptFormat] = useState<ReceiptFormat>("standard");
  const [printingReceipt, setPrintingReceipt] = useState(false);

  // Voiding Dialog State
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [paymentToVoid, setPaymentToVoid] = useState<PaymentHistoryItem | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);

  // Refund Dialog State
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [paymentToRefund, setPaymentToRefund] = useState<PaymentHistoryItem | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refunding, setRefunding] = useState(false);

  // Reconciliation Scan State
  const [reconciling, setReconciling] = useState(false);
  const allTimeStatsRef = useRef<PaymentStats | null>(null);
  const schoolInfoLoadedRef = useRef(false);

  const loadData = useCallback(
    async (targetPage: number, options?: { refreshStats?: boolean }) => {
      try {
        setLoading(true);
        setLoadError(null);
        const from = (targetPage - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        const shouldFetchStats =
          options?.refreshStats || allTimeStatsRef.current === null;
        const shouldFetchSchool = !schoolInfoLoadedRef.current;

        const [paymentsRes, ordersRes, cachedSchool, allTimeStats, accountantName] =
          await Promise.all([
            supabase
              .from("tuition_payments")
              .select("*, students(name, roll, student_id, classes(name), sections(name))", {
                count: "exact",
              })
              .order("payment_date", { ascending: false })
              .range(from, to),
            supabase
              .from("payment_orders")
              .select("id, status, created_at")
              .in("status", [
                "PENDING",
                "PROCESSING",
                "VERIFICATION_REQUIRED",
                "INITIATED",
              ])
              .order("created_at", { ascending: false })
              .limit(20),
            shouldFetchSchool ? getCachedSchoolInfo() : Promise.resolve(null),
            shouldFetchStats
              ? fetchPaymentStats(supabase).catch(() => null)
              : Promise.resolve(allTimeStatsRef.current),
            shouldFetchSchool ? getCachedAccountantName() : Promise.resolve(null),
          ]);

        if (paymentsRes.error) throw paymentsRes.error;
        if (ordersRes.error) throw ordersRes.error;

        if (allTimeStats) {
          allTimeStatsRef.current = allTimeStats;
        }

        const rawPayments = (paymentsRes.data ?? []) as unknown as RawTuitionPaymentRow[];
        const formattedPayments: PaymentHistoryItem[] = rawPayments.map((p) => ({
          id: p.id,
          receipt_number: p.receipt_number,
          student_name: p.student_name || p.students?.name || "Student",
          class_name: p.class_name || p.students?.classes?.name || "N/A",
          section: p.section || p.students?.sections?.name || "",
          roll: p.roll || p.students?.roll || "",
          student_code: p.students?.student_id || undefined,
          fee_type: p.fee_type || "tuition",
          fee_details: Array.isArray(p.fee_details) ? p.fee_details : undefined,
          month: p.month ?? undefined,
          year: p.year ?? undefined,
          amount_due: Number(p.amount_due ?? 0),
          amount_paid: Number(p.amount_paid ?? 0),
          discount: Number(p.discount ?? 0),
          fine: Number(p.fine ?? 0),
          payment_method: p.payment_method || "cash",
          payment_date: p.payment_date || "",
          status: p.status || "completed",
          void_reason: p.void_reason ?? undefined,
          note: p.note ?? undefined,
          collected_by: p.collected_by ?? undefined,
        }));

        setPayments(formattedPayments);
        setTotalPaymentsCount(paymentsRes.count ?? formattedPayments.length);
        setUnsettledOrders((ordersRes.data ?? []) as UnsettledOrderRow[]);

        if (shouldFetchSchool && cachedSchool) {
          schoolInfoLoadedRef.current = true;
          setSchoolInfo({
            name: cachedSchool.name || INSTITUTION_DEFAULTS.name,
            address: cachedSchool.address || INSTITUTION_DEFAULTS.address,
            phone: sanitizeInstitutionalPhone(cachedSchool.phone),
            email: cachedSchool.email || undefined,
            established_year: cachedSchool.established_year || undefined,
            logo_url: cachedSchool.logo_url || undefined,
            website: cachedSchool.website || undefined,
            principal_name: cachedSchool.principal_name || undefined,
            accountant_name: accountantName || undefined,
          });
        }

        // Fallback to current page totals only if both RPC & fallback failed
        let collected = 0;
        let completedCount = 0;
        let voidCount = 0;

        formattedPayments.forEach((p) => {
          const isVoid = p.status === "void" || p.status === "refunded";
          if (isVoid) {
            voidCount++;
          } else {
            completedCount++;
            collected = roundCurrency(collected + Number(p.amount_paid || 0));
          }
        });

        setStats({
          totalCollected: allTimeStats?.totalCollected ?? collected,
          totalCompletedCount: allTimeStats?.totalCompletedCount ?? completedCount,
          totalVoidCount: allTimeStats?.totalVoidCount ?? voidCount,
          totalPendingCount: (ordersRes.data || []).length,
        });
      } catch (err: unknown) {
        console.error("Error loading payments:", err);
        const msg =
          err instanceof Error ? err.message : "Failed to load payment records.";
        setLoadError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    void loadData(page);
  }, [loadData, page]);

  // View Receipt
  const handleViewReceipt = useCallback(
    (p: PaymentHistoryItem) => {
      const isVoid = p.status === "void" || p.status === "refunded";
      const receiptData: TuitionReceiptData = {
        school: schoolInfo || {
          name: INSTITUTION_DEFAULTS.name,
          address: INSTITUTION_DEFAULTS.address,
          phone: "",
        },
        receipt_number: p.receipt_number,
        student: {
          name: p.student_name || "Student",
          class_name: p.class_name,
          section: p.section ?? "",
          roll: p.roll,
          student_id: p.student_code,
        },
        fee_type: p.fee_type,
        fee_details: p.fee_details ?? undefined,
        month_name: p.month ? getMonthName(p.month) : undefined,
        year: p.year ?? new Date().getFullYear(),
        amount_due: p.amount_due,
        discount: p.discount || 0,
        fine: p.fine || 0,
        amount_paid: p.amount_paid,
        payment_method: p.payment_method || "cash",
        payment_date: p.payment_date || "",
        collected_by: "Accounts Office",
        status: isVoid ? "void" : "completed",
        note: p.note ?? undefined,
        is_computer_generated: true,
      };

      setSelectedReceipt(receiptData);
      setSelectedReceiptPaymentId(p.id);
      setShowReceiptModal(true);
    },
    [schoolInfo]
  );

  const handlePrintReceipt = useCallback(async () => {
    if (!selectedReceipt) return;
    setPrintingReceipt(true);
    try {
      if (selectedReceiptPaymentId) {
        const auditRes = await fetch("/api/finance/tuition/receipt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ payment_id: selectedReceiptPaymentId }),
        }).catch((err: unknown) => {
          console.warn("[Payments] Receipt print audit request failed:", err);
          return null;
        });
        if (auditRes && !auditRes.ok) {
          console.warn("[Payments] Receipt print audit returned HTTP", auditRes.status);
        }
      }
      const { generateTuitionReceiptHtml } = await import(
        "@/lib/finance-receipt-template"
      );
      const html = generateTuitionReceiptHtml(selectedReceipt, {
        format: receiptFormat,
      });
      printHtmlDirectly(html);
    } catch (err) {
      console.error("[Payments] Failed to prepare receipt for print:", err);
      toast.error("Unable to prepare receipt for printing. Please try again.");
    } finally {
      setPrintingReceipt(false);
    }
  }, [selectedReceipt, selectedReceiptPaymentId, receiptFormat]);

  // Void / Refund Action
  const handleOpenVoidDialog = useCallback((payment: PaymentHistoryItem) => {
    setPaymentToVoid(payment);
    setVoidReason("");
    setVoidDialogOpen(true);
  }, []);

  const handleOpenRefundDialog = useCallback((payment: PaymentHistoryItem) => {
    setPaymentToRefund(payment);
    setRefundAmount(String(payment.amount_paid || ""));
    setRefundReason("");
    setRefundDialogOpen(true);
  }, []);

  const handleConfirmRefund = async () => {
    if (!paymentToRefund) return;
    const numericAmount = roundCurrency(Number(refundAmount));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Enter a valid positive refund amount.");
      return;
    }
    if (numericAmount > Number(paymentToRefund.amount_paid || 0)) {
      toast.error("Refund amount cannot exceed the paid amount.");
      return;
    }
    if (refundReason.trim().length < 3) {
      toast.error("Please provide a refund reason (minimum 3 characters).");
      return;
    }

    setRefunding(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `ref-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await fetch("/api/finance/payment/refund", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          tuition_payment_id: paymentToRefund.id,
          amount: numericAmount,
          reason: refundReason.trim(),
        }),
      });
      let result: { success?: boolean; message?: string; error?: string } = {};
      try {
        result = (await res.json()) as {
          success?: boolean;
          message?: string;
          error?: string;
        };
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && result.success) {
        toast.success(result.message || "Refund processed successfully.");
        setRefundDialogOpen(false);
        setPaymentToRefund(null);
        void loadData(page, { refreshStats: true });
      } else {
        toast.error(result.error || `Refund failed (${res.status}).`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Network error occurred.");
    } finally {
      setRefunding(false);
    }
  };

  const handleConfirmVoid = async () => {
    if (!paymentToVoid || !voidReason.trim() || voidReason.trim().length < 3) {
      toast.error("Please provide a reason for voiding (minimum 3 characters).");
      return;
    }

    setVoiding(true);
    try {
      const res = await fetch("/api/finance/tuition/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment_id: paymentToVoid.id,
          reason: voidReason.trim(),
        }),
      });
      let result: { success?: boolean; error?: string } = {};
      try {
        result = (await res.json()) as { success?: boolean; error?: string };
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && result.success) {
        toast.success("Payment voided successfully.");
        setVoidDialogOpen(false);
        setPaymentToVoid(null);
        void loadData(page, { refreshStats: true });
      } else {
        toast.error(result.error || `Failed to void payment (${res.status}).`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Network error occurred.");
    } finally {
      setVoiding(false);
    }
  };

  // Reconciliation Scan
  const handleRunReconciliation = async () => {
    setReconciling(true);
    try {
      const res = await fetch("/api/finance/payment/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ older_than_minutes: 0 }),
      });
      let result: {
        success?: boolean;
        message?: string;
        error?: string;
      } = {};
      try {
        result = (await res.json()) as {
          success?: boolean;
          message?: string;
          error?: string;
        };
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && result.success) {
        toast.success(result.message || "Payment check done.");
        void loadData(page, { refreshStats: true });
      } else {
        toast.error(result.error || `Payment check failed (${res.status}).`);
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Payment check failed."
      );
    } finally {
      setReconciling(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalPaymentsCount / PAGE_SIZE));
  const rangeStart = totalPaymentsCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, totalPaymentsCount);

  return (
    <div className="space-y-6 font-sans">
      <PageHeader
        icon={Banknote}
        title="Payment Receipts"
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="flex-auto sm:flex-none min-w-fit gap-1.5"
              onClick={handleRunReconciliation}
              disabled={reconciling}
            >
              {reconciling ? (
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
              ) : (
                <RefreshCw className="w-4 h-4 text-primary" />
              )}
              Check Payments
            </Button>
            <Button asChild size="sm" className="flex-auto sm:flex-none min-w-fit gap-1.5">
              <Link href="/finance/tuition/collect">
                <PlusCircle className="w-4 h-4" />
                Collect Fees
              </Link>
            </Button>
          </div>
        }
      />

      {/* Inline Summary */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-text-secondary tabular-nums px-0.5">
        <span>
          Collected: <strong className="font-semibold font-mono text-foreground">{formatTaka(stats.totalCollected)}</strong>
        </span>
        <span aria-hidden="true" className="text-text-muted">·</span>
        <span>
          <strong className="font-semibold text-foreground">{stats.totalCompletedCount.toLocaleString()}</strong> {stats.totalCompletedCount === 1 ? "receipt" : "receipts"}
        </span>
        {stats.totalPendingCount > 0 && (
          <>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span>
              <strong className="font-semibold text-foreground">{stats.totalPendingCount.toLocaleString()}</strong> pending
            </span>
          </>
        )}
        {stats.totalVoidCount > 0 && (
          <>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span>
              <strong className="font-semibold text-foreground">{stats.totalVoidCount.toLocaleString()}</strong> voided
            </span>
          </>
        )}
      </div>

      {/* Unsettled Orders Banner (if any) */}
      {unsettledOrders.length > 0 && (
        <Card className="border-[var(--warning-border)] bg-warning-soft p-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-warning shrink-0" />
              <h2 className="font-semibold text-[15px] text-[var(--warning-text)]">
                {unsettledOrders.length} online payments need checking
              </h2>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="border-[var(--warning-border)] text-[var(--warning-text)] hover:bg-warning/10"
              onClick={handleRunReconciliation}
              disabled={reconciling}
            >
              Check Now
            </Button>
          </div>
        </Card>
      )}

      {/* Payment History Section */}
      <Card className="border-border bg-card overflow-hidden">
        <CardHeader className="p-5 pb-3.5 border-b border-border flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base font-semibold">
            Receipts
          </CardTitle>
          {totalPaymentsCount > 0 && (
            <span className="text-xs font-mono text-muted-foreground tabular-nums">
              {totalPaymentsCount.toLocaleString()} {totalPaymentsCount === 1 ? "record" : "records"}
            </span>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-5">
              <TableSkeleton rows={6} columns={5} />
            </div>
          ) : loadError ? (
            <div className="py-12 px-4 text-center space-y-3">
              <AlertCircle className="w-8 h-8 mx-auto text-[var(--danger-text)] opacity-80" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Could not load payment records
                </p>
                <p className="text-xs text-muted-foreground">{loadError}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadData(page)}
              >
                Retry
              </Button>
            </div>
          ) : (
            <>
              <PaymentHistoryTable
                payments={payments}
                onViewReceipt={handleViewReceipt}
                onVoidPayment={handleOpenVoidDialog}
                onRefundPayment={handleOpenRefundDialog}
              />

              {/* Server-Side Pagination Controls */}
              {totalPaymentsCount > PAGE_SIZE && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3.5 border-t border-border">
                  <p className="text-xs text-muted-foreground font-medium tabular-nums">
                    Showing {rangeStart}–{rangeEnd} of{" "}
                    {totalPaymentsCount.toLocaleString()} receipts · Page {page}{" "}
                    of {totalPages}
                  </p>
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="w-full sm:w-auto gap-1 min-h-[36px]"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages || loading}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="w-full sm:w-auto gap-1 min-h-[36px]"
                    >
                      Next
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Print Receipt Dialog */}
      <Dialog open={showReceiptModal} onOpenChange={setShowReceiptModal}>
        <DialogContent className="w-[96vw] max-w-4xl sm:max-w-4xl max-h-[92vh] overflow-y-auto p-6 border-border bg-card">
          <DialogHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pr-8">
              <DialogTitle className="text-lg font-semibold">
                Payment Receipt Preview
              </DialogTitle>
              <DialogDescription className="sr-only">
                Review the payment receipt layout and choose a print format.
              </DialogDescription>
              <div
                className="inline-flex items-center rounded-md bg-surface-sunken p-0.5 self-start sm:self-auto"
                role="group"
                aria-label="Receipt print format"
              >
                {RECEIPT_FORMAT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setReceiptFormat(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer ${receiptFormat === opt.id
                      ? "bg-card text-foreground border border-border font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </DialogHeader>
          {selectedReceipt && (
            <div className="space-y-4">
              <div className="rounded-lg p-3 sm:p-4 bg-surface-sunken overflow-x-auto">
                <PrintReceipt data={selectedReceipt} format={receiptFormat} />
              </div>
              <DialogFooter className="flex gap-2 sm:justify-end">
                <Button
                  onClick={() => void handlePrintReceipt()}
                  disabled={printingReceipt}
                  className="gap-1.5"
                >
                  {printingReceipt ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Printer className="w-4 h-4" />
                  )}
                  Print Receipt
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Voiding / Refund Confirmation Dialog */}
      <Credenza open={voidDialogOpen} onOpenChange={setVoidDialogOpen}>
        <CredenzaContent className="max-w-md border-border">
          <CredenzaHeader>
            <CredenzaTitle className="text-lg font-semibold text-destructive">
              Void Payment Confirmation
            </CredenzaTitle>
            <CredenzaDescription className="text-sm text-muted-foreground">
              Receipt No: {paymentToVoid?.receipt_number} (
              {formatTaka(paymentToVoid?.amount_paid)})
            </CredenzaDescription>
          </CredenzaHeader>

          <div className="space-y-4 my-2 px-4 sm:px-0">
            <div className="space-y-1.5">
              <Label className="font-semibold">
                Reason for Voiding *
              </Label>
              <Input
                placeholder="Duplicate entry or wrong student"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground bg-surface-sunken p-2.5 rounded-lg border">
              Warning: Voiding this payment will mark the receipt as void and
              automatically reverse the corresponding income entry.
            </p>
          </div>

          <CredenzaFooter className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setVoidDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleConfirmVoid()}
              disabled={voiding || voidReason.trim().length < 3}
            >
              {voiding ? (
                <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
              ) : null}
              Confirm Void
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>

      {/* Online / Counter Payment Refund Dialog */}
      <Credenza open={refundDialogOpen} onOpenChange={setRefundDialogOpen}>
        <CredenzaContent className="max-w-md border-border">
          <CredenzaHeader>
            <CredenzaTitle className="text-lg font-semibold text-foreground">
              Process Payment Refund
            </CredenzaTitle>
            <CredenzaDescription className="text-sm text-muted-foreground">
              Receipt No: {paymentToRefund?.receipt_number} · Paid:{" "}
              {formatTaka(paymentToRefund?.amount_paid)} via{" "}
              {(paymentToRefund?.payment_method || "cash").replace(/_/g, " ")}
            </CredenzaDescription>
          </CredenzaHeader>

          <div className="space-y-4 my-2 px-4 sm:px-0">
            <div className="space-y-1.5">
              <Label htmlFor="refund-amount-input" className="font-semibold">
                Refund Amount (BDT) *
              </Label>
              <Input
                id="refund-amount-input"
                type="number"
                min="1"
                max={paymentToRefund?.amount_paid || undefined}
                step="any"
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
              />
              <p className="text-xs text-muted-foreground tabular-nums">
                Enter full amount ({formatTaka(paymentToRefund?.amount_paid)}) for a full refund or a smaller amount for a partial refund.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="refund-reason-input" className="font-semibold">
                Refund Reason *
              </Label>
              <Input
                id="refund-reason-input"
                placeholder="Duplicate online payment or fee adjustment"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground bg-surface-sunken p-2.5 rounded-lg border">
              Online payments (bKash / SSLCommerz) are refunded through the payment gateway and atomically recorded as a refund reversal in the institution ledger.
            </p>
          </div>

          <CredenzaFooter className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setRefundDialogOpen(false)}
              disabled={refunding}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleConfirmRefund()}
              disabled={
                refunding ||
                refundReason.trim().length < 3 ||
                Number(refundAmount) <= 0
              }
            >
              {refunding ? (
                <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
              ) : (
                <RotateCcw className="w-4 h-4 mr-1.5" />
              )}
              Confirm Refund
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>
    </div>
  );
}
