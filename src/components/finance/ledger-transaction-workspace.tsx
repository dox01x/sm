'use client';

import { useEffect, useState, useMemo } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, TrendingUp, TrendingDown, Filter, Wallet, Receipt } from "lucide-react";
import { formatTaka } from '@/lib/finance-utils';
import { normalizeBengaliDigits } from '@/lib/utils';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createClient } from '@/lib/supabase/client';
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
  const tableName = isIncome ? 'income_entries' : 'expense_entries';
  const categories = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const defaultCategory = isIncome ? 'donation' : 'other';
  const partyLabel = isIncome ? 'Received From' : 'Vendor / Payee';
  const partyPlaceholder = isIncome ? 'Donor, organization or payer' : 'Vendor, store or contractor';

  const { role: userRole, userId } = useUserRole();
  const [records, setRecords] = useState<LedgerTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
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
    date: new Date().toISOString().split('T')[0],
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      let url = `${apiEndpoint}?`;
      if (dateFrom) url += `from=${encodeURIComponent(dateFrom)}&`;
      if (dateTo) url += `to=${encodeURIComponent(dateTo)}&`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const normalized = data.data.map((item: any) => ({
          id: item.id,
          category: item.category || 'other',
          amount: Number(item.amount) || 0,
          description: item.description || '',
          payment_method: item.payment_method || 'cash',
          date: isIncome ? item.income_date : item.expense_date,
          party: isIncome ? item.received_from : item.vendor,
        }));
        setRecords(normalized);
      }
    } catch {
      toast.error(`Failed to load ${isIncome ? 'income' : 'expense'} records`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFrom, dateTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const normalizedAmountStr = normalizeBengaliDigits(form.amount.trim());
    const parsedAmount = parseFloat(normalizedAmountStr);

    if (!normalizedAmountStr || !form.description.trim()) {
      toast.error('Amount and Description are required');
      return;
    }

    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      toast.error('Amount must be a valid number greater than zero');
      return;
    }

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
      const data = await res.json();
      if (data.success) {
        toast.success(`${isIncome ? 'Income' : 'Expense'} entry recorded`);
        setOpen(false);
        setForm((prev) => ({ ...prev, amount: '', description: '', party: '' }));
        fetchData();
      } else {
        toast.error(data.error || `Failed to record ${isIncome ? 'income' : 'expense'}`);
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
      const supabase = createClient();
      const { error } = await supabase.from(tableName).delete().eq('id', deleteConfirm.id);
      if (error) throw error;
      toast.success(`${isIncome ? 'Income' : 'Expense'} entry deleted`);
      setDeleteConfirm({ open: false, id: null, loading: false });
      fetchData();
    } catch {
      toast.error(`Failed to delete ${isIncome ? 'income' : 'expense'} entry`);
      setDeleteConfirm((prev) => ({ ...prev, loading: false }));
    }
  };

  const totalAmount = useMemo(
    () => records.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [records]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={isIncome ? TrendingUp : TrendingDown}
        title={isIncome ? "Income Records" : "Expense Records"}
        subtitle={
          isIncome
            ? "Track institutional revenues from government grants, donor contributions, and rentals."
            : "Record institutional operational costs, utility bills, maintenance, and supplies."
        }
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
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
              <form onSubmit={handleSubmit} className="space-y-4 pt-2">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Category</Label>
                    <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                      <SelectTrigger className="h-9.5 bg-background border-border text-sm font-medium">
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
                    <Label className="text-xs font-semibold text-muted-foreground">Date</Label>
                    <Input
                      type="date"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                      className="h-9.5 bg-background border-border text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Description *</Label>
                  <Input
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder={isIncome ? "Purpose or origin of funds" : "Purpose or item purchased"}
                    className="h-9.5 bg-background border-border text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Amount (BDT) *</Label>
                    <Input
                      type="number"
                      step="1"
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      className="h-9.5 bg-background border-border font-mono text-xs font-semibold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Payment Method</Label>
                    <Select
                      value={form.payment_method}
                      onValueChange={(v) => setForm({ ...form, payment_method: v })}
                    >
                      <SelectTrigger className="h-9.5 bg-background border-border text-sm font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-border rounded-lg">
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="bank">Bank Transfer</SelectItem>
                        <SelectItem value="cheque">Cheque</SelectItem>
                        <SelectItem value="bkash">bKash</SelectItem>
                        <SelectItem value="nagad">Nagad</SelectItem>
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
        }
      />

      {/* Metrics & Filter Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="rounded-lg border-border bg-card p-4 flex items-center">
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-lg border shrink-0 ${
                isIncome
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
              }`}
            >
              {isIncome ? <Wallet size={20} strokeWidth={2} /> : <Receipt size={20} strokeWidth={2} />}
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">
                Filtered Total {isIncome ? 'Income' : 'Expense'}
              </p>
              <p className="text-xl font-bold text-foreground mt-0.5 tabular-nums">
                {formatTaka(totalAmount)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="md:col-span-2 rounded-lg border-border bg-card p-4 flex flex-col sm:flex-row items-start sm:items-center gap-3 justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
            <Filter size={14} className="text-muted-foreground" />
            <span>Filter Period:</span>
          </div>
          <div className="flex items-center gap-2 flex-1 sm:justify-end flex-wrap">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 text-xs w-[150px] sm:w-[158px] pl-3 pr-2 bg-white border-border text-foreground font-medium cursor-pointer shadow-none focus-visible:ring-1 focus-visible:ring-primary/20"
              placeholder="From"
            />
            <span className="text-muted-foreground text-xs font-medium px-0.5 shrink-0">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 text-xs w-[150px] sm:w-[158px] pl-3 pr-2 bg-white border-border text-foreground font-medium cursor-pointer shadow-none focus-visible:ring-1 focus-visible:ring-primary/20"
              placeholder="To"
            />
            {(dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
                className="h-9 text-xs text-muted-foreground hover:text-foreground px-2.5 rounded-md"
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
              {loading ? (
                <TableRow>
                  <TableCell colSpan={isIncome ? 7 : 6} className="text-center py-12 text-muted-foreground">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" />
                  </TableCell>
                </TableRow>
              ) : records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isIncome ? 7 : 6} className="text-center py-12 text-muted-foreground text-xs font-medium">
                    No {isIncome ? 'income' : 'expense'} records found for the selected period.
                  </TableCell>
                </TableRow>
              ) : (
                records.map((item) => (
                  <TableRow key={item.id} className="border-border hover:bg-muted/30">
                    <TableCell className="text-xs text-muted-foreground font-medium">
                      {new Date(item.date).toLocaleDateString('en-GB')}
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
                      className={`text-right font-mono font-bold text-xs ${
                        isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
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
                        >
                          <Trash2 size={13} strokeWidth={1.8} />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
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
