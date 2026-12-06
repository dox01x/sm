'use client';

import { useCallback, useEffect, useState, useMemo } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, TrendingUp, TrendingDown, Filter, Wallet, Receipt, Download, Printer, AlertTriangle } from "lucide-react";
import { formatCurrency, formatTaka } from '@/lib/finance-utils';
import { getDhakaDateString, formatDhakaDate } from '@/lib/date-utils';
import { normalizeBengaliDigits, escapeHtml } from '@/lib/utils';
import { csvRow } from '@/lib/csv';
import { getCachedSchoolInfo } from '@/lib/cache/master-data-cache';
import { printHtml } from '@/lib/print-utils';
import {
  wrapInPrintHtml,
  renderFullHeader,
  renderDocTitle,
  renderMetaRow,
  renderSignatureBlocks,
  renderDocFooter,
} from '@/lib/print/core';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export interface LedgerCategoryOption {
  value: string;
  label: string;
}

export interface LedgerTransactionItem {
  id: string;
  category: string;
  amount: number | string;
  description: string;
  payment_method: string;
  date: string;
  party?: string | null;
}

interface RawLedgerApiItem {
  id: string;
  category?: string | null;
  amount?: number | string | null;
  description?: string | null;
  payment_method?: string | null;
  income_date?: string | null;
  expense_date?: string | null;
  received_from?: string | null;
  vendor?: string | null;
}

interface LedgerApiResponse {
  success?: boolean;
  data?: RawLedgerApiItem[];
  error?: string;
}

export interface LedgerTransactionWorkspaceProps {
  transactionType: 'income' | 'expense';
}

const INCOME_CATEGORIES: LedgerCategoryOption[] = [
  { value: 'donation', label: 'Donation' },
  { value: 'grant', label: 'Government Grant' },
  { value: 'rent', label: 'Facility Rental' },
  { value: 'exam_fee', label: 'Exam Center Fee' },
  { value: 'other', label: 'Other Inflow' },
];

const EXPENSE_CATEGORIES: LedgerCategoryOption[] = [
  { value: 'electricity', label: 'Electricity' },
  { value: 'water', label: 'Water' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'stationery', label: 'Stationery' },
  { value: 'sports', label: 'Sports' },
  { value: 'library', label: 'Library' },
  { value: 'cleaning', label: 'Cleaning' },
  { value: 'furniture', label: 'Furniture' },
  { value: 'transport', label: 'Transport' },
  { value: 'other', label: 'Other' },
];

export function LedgerTransactionWorkspace({ transactionType }: LedgerTransactionWorkspaceProps) {
  const isIncome = transactionType === 'income';
  const apiEndpoint = isIncome ? '/api/finance/income' : '/api/finance/expense';
  const categories = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const defaultCategory = isIncome ? 'donation' : 'other';
  const partyLabel = isIncome ? 'Received From' : 'Payee';
  const partyPlaceholder = isIncome ? 'Donor, organization or payer' : 'Vendor, store or contractor';

  const { role: userRole, userId } = useUserRole();
  const [records, setRecords] = useState<LedgerTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [open, setOpen] = useState(false);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: string | null; loading: boolean }>({
    open: false,
    id: null,
    loading: false,
  });

  const [form, setForm] = useState({
    category: defaultCategory,
    amount: '',
    description: '',
    party: '',
    payment_method: 'cash',
    date: getDhakaDateString(),
  });
  const [formErrors, setFormErrors] = useState<{
    description?: string;
    amount?: string;
    date?: string;
  }>({});

  useEffect(() => {
    setRecords([]);
    setFormErrors({});
    setForm((prev) => ({
      ...prev,
      category: defaultCategory,
    }));
  }, [defaultCategory, transactionType]);

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      const query = params.toString();
      const url = query ? `${apiEndpoint}?${query}` : apiEndpoint;
      const res = await fetch(url, { signal });
      let data: LedgerApiResponse = {};
      try {
        data = (await res.json()) as LedgerApiResponse;
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (signal?.aborted) return;
      if (res.ok && data.success && Array.isArray(data.data)) {
        const normalized: LedgerTransactionItem[] = data.data.map((item) => ({
          id: item.id,
          category: item.category || 'other',
          amount: Number(item.amount) || 0,
          description: item.description || '',
          payment_method: item.payment_method || 'cash',
          date: (isIncome ? item.income_date : item.expense_date) || '',
          party: isIncome ? item.received_from : item.vendor,
        }));
        setRecords(normalized);
      } else {
        const msg = data.error || `Failed to load ${isIncome ? 'income' : 'expense'} records (${res.status})`;
        setLoadError(msg);
        setRecords([]);
        toast.error(msg);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = `Failed to load ${isIncome ? 'income' : 'expense'} records`;
      setLoadError(msg);
      setRecords([]);
      toast.error(msg);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [apiEndpoint, dateFrom, dateTo, isIncome]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => controller.abort();
  }, [fetchData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const normalizedAmountStr = normalizeBengaliDigits(form.amount.trim());
    const parsedAmount = parseFloat(normalizedAmountStr);

    const nextErrors: { description?: string; amount?: string; date?: string } = {};
    if (!form.description.trim()) {
      nextErrors.description = 'Description is required.';
    }
    if (!normalizedAmountStr) {
      nextErrors.amount = 'Amount is required.';
    } else if (isNaN(parsedAmount) || parsedAmount <= 0) {
      nextErrors.amount = 'Amount must be greater than zero.';
    }
    if (!form.date) {
      nextErrors.date = 'Date is required.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      toast.error('Please correct the highlighted fields.');
      return;
    }
    setFormErrors({});

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        category: form.category,
        amount: parsedAmount,
        description: form.description.trim(),
        payment_method: form.payment_method,
      };

      if (isIncome) {
        payload.income_date = form.date;
        payload.received_from = form.party;
        payload.received_by = userId;
      } else {
        payload.expense_date = form.date;
        payload.vendor = form.party;
        payload.created_by = userId;
      }

      const res = await fetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      let data: { success?: boolean; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (res.ok && data.success) {
        toast.success(`${isIncome ? 'Income' : 'Expense'} entry recorded`);
        setOpen(false);
        setForm((prev) => ({ ...prev, amount: '', description: '', party: '' }));
        void fetchData();
      } else {
        toast.error(data.error || `Failed to record ${isIncome ? 'income' : 'expense'} (${res.status})`);
      }
    } catch {
      toast.error('An error occurred');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm.id) return;
    setDeleteConfirm((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch(`${apiEndpoint}?id=${encodeURIComponent(deleteConfirm.id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Failed to delete ${isIncome ? 'income' : 'expense'} entry`);
      }
      toast.success(`${isIncome ? 'Income' : 'Expense'} entry deleted`);
      setDeleteConfirm({ open: false, id: null, loading: false });
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : `Failed to delete ${isIncome ? 'income' : 'expense'} entry`);
      setDeleteConfirm((prev) => ({ ...prev, loading: false }));
    }
  };

  const totalAmount = useMemo(
    () => records.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [records]
  );

  const handleExportCsv = () => {
    if (records.length === 0) {
      toast.info(`No ${isIncome ? 'income' : 'expense'} records to export`);
      return;
    }
    const header = csvRow([
      'Date',
      'Category',
      'Description',
      'Payment Method',
      isIncome ? 'Received From' : 'Payee',
      'Amount (BDT)',
    ]);
    const rows = records.map((item) =>
      csvRow([
        item.date || '',
        item.category.replace(/_/g, ' '),
        item.description,
        item.payment_method.replace(/_/g, ' '),
        item.party || '',
        Number(item.amount || 0),
      ])
    );
    const csv = [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const rangeTag = dateFrom || dateTo ? `_${dateFrom || 'start'}_to_${dateTo || 'end'}` : '';
    link.download = `${isIncome ? 'income' : 'expense'}_ledger${rangeTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintStatement = async () => {
    if (records.length === 0) {
      toast.info(`No ${isIncome ? 'income' : 'expense'} records to print`);
      return;
    }
    const school = await getCachedSchoolInfo();
    const docTitle = isIncome ? 'Income Ledger Statement' : 'Expense Ledger Statement';
    const periodLabel =
      dateFrom || dateTo
        ? `Period: ${dateFrom || 'Beginning'} to ${dateTo || 'Present'}`
        : 'All Recorded Entries';

    const tableRows = records
      .map((item, idx) => {
        const amt = formatCurrency(Number(item.amount || 0), false);
        const dateStr = item.date ? formatDhakaDate(item.date) : '—';
        return `
          <tr>
            <td class="pd-text-center" style="color: var(--p-ink-3); width: 10mm;">${idx + 1}</td>
            <td class="pd-mono" style="white-space: nowrap; width: 24mm;">${escapeHtml(dateStr)}</td>
            <td style="text-transform: capitalize;">${escapeHtml(item.category.replace(/_/g, ' '))}</td>
            <td>${escapeHtml(item.description)}${item.party ? ` <span style="color: var(--p-ink-3); font-size: 8pt;">(${escapeHtml(item.party)})</span>` : ''}</td>
            <td style="text-transform: uppercase; font-size: 8pt; color: var(--p-ink-2);">${escapeHtml(item.payment_method.replace(/_/g, ' '))}</td>
            <td class="pd-text-right pd-mono" style="font-weight: 600;">${escapeHtml(amt)}</td>
          </tr>
        `;
      })
      .join('');

    const body = `
      ${renderFullHeader(school)}
      ${renderDocTitle(docTitle, periodLabel)}
      ${renderMetaRow({
        leftExtra: `<span>Entries:</span> <strong>${records.length}</strong> &nbsp;•&nbsp; <span>Total ${isIncome ? 'Income' : 'Expense'}:</span> <strong>${escapeHtml(formatTaka(totalAmount))}</strong>`,
        date: formatDhakaDate(new Date()),
      })}
      <table class="pd-table" style="margin-top: 3mm; margin-bottom: 4mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 10mm;">#</th>
            <th style="width: 24mm;">Date</th>
            <th>Category</th>
            <th>Description</th>
            <th>Method</th>
            <th class="pd-text-right">Amount (BDT)</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="5" class="pd-text-right" style="font-weight: 700;">Total (${records.length} Entries)</td>
            <td class="pd-text-right pd-mono" style="font-weight: 700;">${escapeHtml(formatTaka(totalAmount))}</td>
          </tr>
        </tfoot>
      </table>
      ${renderSignatureBlocks([
        { title: 'Accountant' },
        { title: 'Principal', name: school?.principal_name || undefined },
      ])}
      ${renderDocFooter({
        docNo: isIncome ? 'Ledger — Income Statement' : 'Ledger — Expense Statement',
        website: school?.website || undefined,
      })}
    `;

    const html = wrapInPrintHtml({
      title: docTitle,
      body,
      orientation: 'portrait',
      theme: 'minimal',
      school,
    });
    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={isIncome ? TrendingUp : TrendingDown}
        title={isIncome ? "Income Records" : "Expense Vouchers"}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={loading || records.length === 0}
              className="rounded-md gap-1.5 h-9 text-xs border-border bg-background hover:bg-muted text-foreground shadow-none"
            >
              <Download size={14} strokeWidth={1.75} /> Export CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handlePrintStatement()}
              disabled={loading || records.length === 0}
              className="rounded-md gap-1.5 h-9 text-xs border-border bg-background hover:bg-muted text-foreground shadow-none"
            >
              <Printer size={14} strokeWidth={1.75} /> Print
            </Button>
            <Dialog
              open={open}
              onOpenChange={(nextOpen) => {
                setOpen(nextOpen);
                if (!nextOpen) setFormErrors({});
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm" className="rounded-md gap-1.5 font-medium bg-primary text-primary-foreground h-9">
                  <Plus size={15} strokeWidth={2} /> Add {isIncome ? "Income" : "Expense"}
                </Button>
              </DialogTrigger>
            <DialogContent className="border-border sm:max-w-[440px]">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold text-foreground">
                  New {isIncome ? "Income" : "Expense"} Record
                </DialogTitle>
              </DialogHeader>
              <form noValidate onSubmit={handleSubmit} className="space-y-4 pt-2">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ledger-category" className="text-xs font-semibold text-muted-foreground">Category</Label>
                    <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                      <SelectTrigger id="ledger-category" className="h-9.5 bg-background border-border text-sm font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-border rounded-lg">
                        {categories.map((c) => (
                          <SelectItem key={c.value} value={c.value}>
                            {c.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ledger-date" className="text-xs font-semibold text-muted-foreground">Date *</Label>
                    <Input
                      id="ledger-date"
                      type="date"
                      value={form.date}
                      aria-invalid={Boolean(formErrors.date)}
                      className={`h-9.5 bg-background text-xs ${formErrors.date ? 'border-[var(--danger-border)] focus-visible:ring-[var(--danger)]' : 'border-border'}`}
                      onChange={(e) => {
                        if (formErrors.date) setFormErrors((p) => ({ ...p, date: undefined }));
                        setForm({ ...form, date: e.target.value });
                      }}
                    />
                    {formErrors.date && (
                      <p role="alert" className="text-xs text-[var(--danger-text)]">{formErrors.date}</p>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ledger-description" className="text-xs font-semibold text-muted-foreground">Description *</Label>
                  <Input
                    id="ledger-description"
                    value={form.description}
                    aria-invalid={Boolean(formErrors.description)}
                    aria-describedby={formErrors.description ? 'ledger-description-error' : undefined}
                    onChange={(e) => {
                      if (formErrors.description) setFormErrors((p) => ({ ...p, description: undefined }));
                      setForm({ ...form, description: e.target.value });
                    }}
                    placeholder={isIncome ? "Purpose or origin of funds" : "Purpose or item purchased"}
                    className={`h-9.5 bg-background text-xs ${formErrors.description ? 'border-[var(--danger-border)] focus-visible:ring-[var(--danger)]' : 'border-border'}`}
                  />
                  {formErrors.description && (
                    <p id="ledger-description-error" role="alert" className="text-xs text-[var(--danger-text)]">
                      {formErrors.description}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="ledger-amount" className="text-xs font-semibold text-muted-foreground">Amount (BDT) *</Label>
                    <Input
                      id="ledger-amount"
                      type="number"
                      min="1"
                      step="1"
                      placeholder="e.g. 2500"
                      value={form.amount}
                      aria-invalid={Boolean(formErrors.amount)}
                      aria-describedby={formErrors.amount ? 'ledger-amount-error' : undefined}
                      onChange={(e) => {
                        if (formErrors.amount) setFormErrors((p) => ({ ...p, amount: undefined }));
                        setForm({ ...form, amount: e.target.value });
                      }}
                      className={`h-9.5 bg-background font-mono text-xs font-semibold ${formErrors.amount ? 'border-[var(--danger-border)] focus-visible:ring-[var(--danger)]' : 'border-border'}`}
                    />
                    {formErrors.amount && (
                      <p id="ledger-amount-error" role="alert" className="text-xs text-[var(--danger-text)]">
                        {formErrors.amount}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ledger-method" className="text-xs font-semibold text-muted-foreground">Payment Method</Label>
                    <Select
                      value={form.payment_method}
                      onValueChange={(v) => setForm({ ...form, payment_method: v })}
                    >
                      <SelectTrigger id="ledger-method" className="h-9.5 bg-background border-border text-sm font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-border rounded-lg">
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="bank">Bank Transfer</SelectItem>
                        <SelectItem value="mobile_banking">Mobile Banking</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">{partyLabel}</Label>
                  <Input
                    value={form.party}
                    onChange={(e) => setForm({ ...form, party: e.target.value })}
                    placeholder={partyPlaceholder}
                    className="h-9 bg-background border-border text-xs"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)} className="rounded-md h-9 text-xs">
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting} className="rounded-md font-medium bg-primary text-primary-foreground h-9 text-xs">
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                    Save Record
                  </Button>
                </div>
              </form>
            </DialogContent>
            </Dialog>
          </div>
        }
      />

      {/* Metrics & Filter Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="rounded-lg border-border bg-card p-4 flex items-center">
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-lg border shrink-0 ${
                isIncome
                  ? 'bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)]'
                  : 'bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]'
              }`}
            >
              {isIncome ? <Wallet size={20} strokeWidth={2} /> : <Receipt size={20} strokeWidth={2} />}
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">
                Filtered Total {isIncome ? 'Income' : 'Expense'}
              </p>
              <p className="kpi-value text-xl font-bold text-foreground mt-0.5 tabular-nums">
                {formatTaka(totalAmount)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="md:col-span-2 rounded-lg border-border bg-card p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
            <Filter size={14} className="text-muted-foreground" />
            <span>Filter Period:</span>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-1 sm:justify-end">
            <Input
              type="date"
              aria-label="Filter from date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 text-xs md:text-xs w-full sm:w-[168px] px-2.5 sm:px-3 bg-card border-border text-foreground font-medium cursor-pointer shadow-none focus-visible:ring-1 focus-visible:ring-primary/20"
              placeholder="From date"
            />
            <span className="hidden sm:inline text-muted-foreground text-xs font-medium px-0.5 shrink-0">to</span>
            <Input
              type="date"
              aria-label="Filter to date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 text-xs md:text-xs w-full sm:w-[168px] px-2.5 sm:px-3 bg-card border-border text-foreground font-medium cursor-pointer shadow-none focus-visible:ring-1 focus-visible:ring-primary/20"
              placeholder="To date"
            />
            {(dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="col-span-2 sm:col-span-1 h-9 text-xs text-muted-foreground hover:text-foreground px-2.5 rounded-md"
              >
                Reset
              </Button>
            )}
          </div>
        </Card>
      </div>

      {/* Table Card */}
      <Card className="rounded-lg border-border bg-card overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="text-center py-12 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" />
            </div>
          ) : loadError ? (
            <div className="text-center py-12 px-4 space-y-3">
              <AlertTriangle className="w-8 h-8 mx-auto text-[var(--danger-text)] opacity-80" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Could not load {isIncome ? 'income' : 'expense'} records
                </p>
                <p className="text-xs text-muted-foreground">{loadError}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void fetchData()}>
                Retry
              </Button>
            </div>
          ) : records.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-xs font-medium px-4">
              No {isIncome ? 'income' : 'expense'} records found for the selected period.
            </div>
          ) : (
            <>
              {/* Mobile Stacked Card View */}
              <div className="md:hidden divide-y divide-border">
                {records.map((item) => (
                  <div key={item.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-foreground leading-snug">{item.description}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="capitalize text-[10px] font-semibold border-border text-muted-foreground shadow-none px-2 py-0">
                            {item.category.replace('_', ' ')}
                          </Badge>
                          <span className="bg-muted text-muted-foreground px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider">
                            {item.payment_method.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                      <p
                        className={`font-mono font-bold text-sm tabular-nums shrink-0 ${
                          isIncome ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]'
                        }`}
                      >
                        {isIncome ? `+${formatTaka(item.amount)}` : `-${formatTaka(item.amount)}`}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground pt-1">
                      <div className="min-w-0 truncate">
                        <span>{formatDhakaDate(item.date)}</span>
                        {item.party && (
                          <span className="ml-2">• {isIncome ? 'From' : 'Payee'}: {item.party}</span>
                        )}
                      </div>
                      {(userRole === 'admin' || userRole === 'super_admin') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="min-h-[44px] min-w-[44px] px-2.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                          onClick={() => setDeleteConfirm({ open: true, id: item.id, loading: false })}
                          title="Delete Record"
                          aria-label="Delete Record"
                        >
                          <Trash2 size={15} strokeWidth={1.8} />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                      <TableHead className="w-[120px]">Date</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Description</TableHead>
                      {isIncome && <TableHead>Source</TableHead>}
                      <TableHead>Method</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      {(userRole === 'admin' || userRole === 'super_admin') && (
                        <TableHead className="text-right w-16">Action</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((item) => (
                      <TableRow key={item.id} className="border-border hover:bg-muted/30">
                        <TableCell className="text-xs text-muted-foreground font-medium">
                          {formatDhakaDate(item.date)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="capitalize text-[10px] font-semibold border-border text-muted-foreground shadow-none px-2 py-0">
                            {item.category.replace('_', ' ')}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs font-medium text-foreground">
                          {item.description}
                          {!isIncome && item.party && (
                            <span className="text-[10.5px] text-muted-foreground block mt-0.5">Payee: {item.party}</span>
                          )}
                        </TableCell>
                        {isIncome && (
                          <TableCell className="text-xs text-muted-foreground">
                            {item.party || '—'}
                          </TableCell>
                        )}
                        <TableCell className="capitalize text-xs">
                          <span className="bg-muted text-muted-foreground px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider">
                            {item.payment_method.replace('_', ' ')}
                          </span>
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono font-bold text-xs tabular-nums ${
                            isIncome ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]'
                          }`}
                        >
                          {isIncome ? `+${formatTaka(item.amount)}` : `-${formatTaka(item.amount)}`}
                        </TableCell>
                        {(userRole === 'admin' || userRole === 'super_admin') && (
                          <TableCell className="text-right">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                              onClick={() => setDeleteConfirm({ open: true, id: item.id, loading: false })}
                              title="Delete Record"
                              aria-label="Delete Record"
                            >
                              <Trash2 size={13} strokeWidth={1.8} />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deleteConfirm.open}
        onOpenChange={(op) => setDeleteConfirm((prev) => ({ ...prev, open: op }))}
        title={`Delete ${isIncome ? 'Income' : 'Expense'} Entry`}
        description={`Are you sure you want to delete this ${isIncome ? 'income' : 'expense'} record? This will adjust your institutional ledger balances.`}
        confirmLabel="Delete Record"
        variant="destructive"
        loading={deleteConfirm.loading}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
