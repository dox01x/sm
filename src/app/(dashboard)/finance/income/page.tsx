'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, TrendingUp, Filter, Wallet } from "lucide-react";
import { formatTaka } from '@/lib/finance-utils';
import { IncomeEntry } from '@/types/finance';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { createClient } from '@/lib/supabase/client';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export default function IncomePage() {
  const { role: userRole, userId } = useUserRole();
  const [incomes, setIncomes] = useState<IncomeEntry[]>([]);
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
    category: 'donation',
    amount: '',
    description: '',
    received_from: '',
    payment_method: 'cash',
    income_date: new Date().toISOString().split('T')[0]
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      let url = '/api/finance/income?';
      if (dateFrom) url += `from=${dateFrom}&`;
      if (dateTo) url += `to=${dateTo}&`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) setIncomes(data.data);
    } catch {
      toast.error('Failed to load income records');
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
      const res = await fetch('/api/finance/income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, amount: parseFloat(form.amount), received_by: userId })
      });
      const data = await res.json();
      if (data.success) {
        toast.success('Income entry recorded');
        setOpen(false);
        setForm(prev => ({ ...prev, amount: '', description: '', received_from: '' }));
        fetchData();
      } else toast.error(data.error || 'Failed to record income');
    } catch { toast.error('An error occurred'); }
    finally { setSubmitting(false); }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm.id) return;
    setDeleteConfirm(prev => ({ ...prev, loading: true }));
    try {
      const supabase = createClient();
      const { error } = await supabase.from('income_entries').delete().eq('id', deleteConfirm.id);
      if (error) throw error;
      toast.success('Income entry deleted');
      setDeleteConfirm({ open: false, id: null, loading: false });
      fetchData();
    } catch {
      toast.error('Failed to delete income entry');
      setDeleteConfirm(prev => ({ ...prev, loading: false }));
    }
  };

  const totalIncome = incomes.reduce((s, i) => s + Number(i.amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={TrendingUp}
        title="Income Records"
        subtitle="Track institutional revenues from government grants, donor contributions, and rentals."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="rounded-md gap-1.5 font-medium bg-primary text-primary-foreground shadow-xs h-9">
                <Plus size={15} strokeWidth={2} /> Add Income
              </Button>
            </DialogTrigger>
            <DialogContent className="border-border shadow-lg rounded-lg sm:max-w-[440px]">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold text-foreground">New Income Record</DialogTitle>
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
                        <SelectItem value="donation">Donation</SelectItem>
                        <SelectItem value="grant">Government Grant</SelectItem>
                        <SelectItem value="rent">Facility Rental</SelectItem>
                        <SelectItem value="exam_fee">Exam Center Fee</SelectItem>
                        <SelectItem value="other">Other Inflow</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Date</Label>
                    <Input type="date" value={form.income_date} onChange={e => setForm({...form, income_date: e.target.value})} className="h-9.5 rounded-md bg-background border-border text-xs" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Description *</Label>
                  <Input value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder="Purpose or origin of funds" className="h-9.5 rounded-md bg-background border-border text-xs" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-muted-foreground">Amount (BDT) *</Label>
                    <Input type="number" step="1" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} className="h-9.5 rounded-md bg-background border-border font-mono text-xs font-semibold" />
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
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Received From</Label>
                  <Input value={form.received_from} onChange={e => setForm({...form, received_from: e.target.value})} placeholder="Donor, organization or payer" className="h-9 rounded-md bg-background border-border text-xs" />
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

      {/* Metrics & Filter Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="rounded-xl border-border bg-card p-4 shadow-xs flex items-center">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
              <Wallet size={20} strokeWidth={2} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Filtered Total Income</p>
              <p className="text-xl font-bold text-foreground mt-0.5 tabular-nums">
                {formatTaka(totalIncome)}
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
                <TableHead className="text-xs font-semibold text-muted-foreground">Source</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground">Method</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-right">Amount</TableHead>
                {(userRole === 'admin' || userRole === 'super_admin') && (
                  <TableHead className="text-xs font-semibold text-muted-foreground text-right w-16">Action</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" /></TableCell></TableRow>
              ) : incomes.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground text-xs font-medium">No income records found for the selected period.</TableCell></TableRow>
              ) : (
                incomes.map(inc => (
                  <TableRow key={inc.id} className="border-border hover:bg-muted/30">
                    <TableCell className="text-xs text-muted-foreground font-medium">{new Date(inc.income_date).toLocaleDateString('en-GB')}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize text-[10px] font-semibold border-border text-muted-foreground shadow-none px-2 py-0">
                        {inc.category.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">{inc.description}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{inc.received_from || '—'}</TableCell>
                    <TableCell className="capitalize text-xs">
                      <span className="bg-muted text-muted-foreground px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider">
                        {inc.payment_method.replace('_', ' ')}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                      +{formatTaka(inc.amount)}
                    </TableCell>
                    {(userRole === 'admin' || userRole === 'super_admin') && (
                      <TableCell className="text-right">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                          onClick={() => setDeleteConfirm({ open: true, id: inc.id, loading: false })}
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
        title="Delete Income Entry"
        description="Are you sure you want to delete this income record? This will adjust your institutional ledger balances."
        confirmLabel="Delete Record"
        variant="destructive"
        loading={deleteConfirm.loading}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
