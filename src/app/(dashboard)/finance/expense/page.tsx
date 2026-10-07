'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, TrendingDown, Filter, Receipt } from "lucide-react";
import { formatTaka } from '@/lib/finance-utils';
import { ExpenseEntry } from '@/types/finance';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createClient } from '@/lib/supabase/client';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function ExpensePage() {
  const { role: userRole, userId } = useUserRole();
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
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
    category: 'other',
    amount: '',
    description: '',
    vendor: '',
    payment_method: 'cash',
    expense_date: new Date().toISOString().split('T')[0]
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      let url = '/api/finance/expense?';
      if (dateFrom) url += `from=${dateFrom}&`;
      if (dateTo) url += `to=${dateTo}&`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) setExpenses(data.data);
    } catch {
      toast.error('Failed to load expense data');
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchData(); }, [dateFrom, dateTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.amount || !form.description) { toast.error('Amount and Description are required'); return; }
    setSubmitting(true);
    try {
      const res = await fetch('/api/finance/expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, amount: parseFloat(form.amount), paid_by: userId })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Expense recorded successfully');
        setOpen(false);
        setForm(prev => ({ ...prev, amount: '', description: '', vendor: '' }));
        fetchData();
      } else toast.error(data.error || 'Failed to record expense');
    } catch { toast.error('An error occurred'); }
    finally { setSubmitting(false); }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm.id) return;
    setDeleteConfirm(prev => ({ ...prev, loading: true }));
    try {
      const supabase = createClient();
      const { error } = await supabase.from('expense_entries').delete().eq('id', deleteConfirm.id);
      if (error) throw error;
      toast.success('Expense entry deleted');
      setDeleteConfirm({ open: false, id: null, loading: false });
      fetchData();
    } catch {
      toast.error('Failed to delete expense entry');
      setDeleteConfirm(prev => ({ ...prev, loading: false }));
    }
  };

  const totalExpense = expenses.reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={TrendingDown}
        title="Expense Tracker"
        subtitle="Record and monitor institutional operating expenses, utilities, and disbursements."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="rounded-md gap-1.5 font-medium bg-primary text-primary-foreground shadow-xs h-9">
                <Plus size={15} strokeWidth={2} /> Record Expense
              </Button>
            </DialogTrigger>
            <DialogContent className="border-border shadow-lg rounded-lg sm:max-w-[440px]">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold text-foreground">New Expense Record</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 pt-2">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Category</Label>
                    <Select value={form.category} onValueChange={v => setForm({...form, category: v})}>
                      <SelectTrigger className="h-9.5 rounded-md bg-background border-border text-sm font-medium">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-border rounded-lg">
                        <SelectItem value="electricity">Electricity</SelectItem>
                        <SelectItem value="water">Water</SelectItem>
                        <SelectItem value="maintenance">Maintenance</SelectItem>
                        <SelectItem value="stationery">Stationery</SelectItem>
                        <SelectItem value="sports">Sports</SelectItem>
                        <SelectItem value="library">Library</SelectItem>
                        <SelectItem value="cleaning">Cleaning</SelectItem>
                        <SelectItem value="furniture">Furniture</SelectItem>
                        <SelectItem value="transport">Transport</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Date</Label>
                    <Input type="date" value={form.expense_date} onChange={e => setForm({...form, expense_date: e.target.value})} className="h-9.5 rounded-md bg-background border-border text-xs" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Description *</Label>
                  <Input value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder="Purpose or items purchased" className="h-9.5 rounded-md bg-background border-border text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Amount (BDT) *</Label>
                    <Input type="number" step="1" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} className="h-9.5 rounded-md bg-background border-border font-mono text-xs font-semibold" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Vendor / Payee</Label>
                    <Input value={form.vendor} onChange={e => setForm({...form, vendor: e.target.value})} placeholder="Vendor or payee name" className="h-9.5 rounded-md bg-background border-border text-xs" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Payment Method</Label>
                  <Select value={form.payment_method} onValueChange={v => setForm({...form, payment_method: v})}>
                    <SelectTrigger className="h-9.5 rounded-md bg-background border-border text-sm font-medium">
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
                <div className="pt-2 flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)} className="rounded-md h-9 text-xs">Cancel</Button>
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

      {/* Summary Card & Filters */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="rounded-xl border-border bg-card p-4 shadow-xs flex items-center">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 shrink-0">
              <Receipt size={20} strokeWidth={2} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Filtered Total Expense</p>
              <p className="text-xl font-bold text-foreground mt-0.5 tabular-nums">
                {formatTaka(totalExpense)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="md:col-span-2 rounded-xl border-border bg-card p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-3 justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
            <Filter size={14} className="text-muted-foreground" />
            <span>Filter Period:</span>
          </div>
          <div className="flex items-center gap-2 flex-1 sm:justify-end flex-wrap">
            <Input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="h-9 text-xs rounded-md w-[150px] sm:w-[158px] pl-3 pr-2 bg-white border-border text-foreground font-medium cursor-pointer shadow-none focus-visible:ring-1 focus-visible:ring-primary/20"
              placeholder="From"
            />
            <span className="text-muted-foreground text-xs font-medium px-0.5 shrink-0">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="h-9 text-xs rounded-md w-[150px] sm:w-[158px] pl-3 pr-2 bg-white border-border text-foreground font-medium cursor-pointer shadow-none focus-visible:ring-1 focus-visible:ring-primary/20"
              placeholder="To"
            />
            {(dateFrom || dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setDateFrom(''); setDateTo(''); }}
                className="h-9 text-xs text-muted-foreground hover:text-foreground px-2.5 rounded-md"
              >
                Reset
              </Button>
            )}
          </div>
        </Card>
      </div>

      {/* Table Card */}
      <Card className="rounded-xl border-border bg-card shadow-xs overflow-hidden">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                <TableHead className="text-xs font-semibold text-muted-foreground w-[120px]">Date</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">Category</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">Description</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">Method</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-right">Amount</TableHead>
                {(userRole === 'admin' || userRole === 'super_admin') && (
                  <TableHead className="text-xs font-semibold text-muted-foreground text-right w-16">Action</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" /></TableCell></TableRow>
              ) : expenses.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground text-xs font-medium">No expense records found for the selected period.</TableCell></TableRow>
              ) : (
                expenses.map(exp => (
                  <TableRow key={exp.id} className="border-border hover:bg-muted/30">
                    <TableCell className="text-xs text-muted-foreground font-medium">{new Date(exp.expense_date).toLocaleDateString('en-GB')}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize text-[10px] font-semibold border-border text-muted-foreground shadow-none px-2 py-0">
                        {exp.category.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">
                      {exp.description}
                      {exp.vendor && <span className="text-[10.5px] text-muted-foreground block mt-0.5">Payee: {exp.vendor}</span>}
                    </TableCell>
                    <TableCell className="capitalize text-xs">
                      <span className="bg-muted text-muted-foreground px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider">
                        {exp.payment_method.replace('_', ' ')}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-xs text-rose-600 dark:text-rose-400">
                      -{formatTaka(exp.amount)}
                    </TableCell>
                    {(userRole === 'admin' || userRole === 'super_admin') && (
                      <TableCell className="text-right">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                          onClick={() => setDeleteConfirm({ open: true, id: exp.id, loading: false })}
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
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, open }))}
        title="Delete Expense Entry"
        description="Are you sure you want to delete this expense record? This action will permanently remove it from the ledger."
        confirmLabel="Delete Record"
        variant="destructive"
        loading={deleteConfirm.loading}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
