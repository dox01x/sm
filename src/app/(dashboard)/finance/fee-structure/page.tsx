'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { FeeStructure, FeeType } from '@/types/finance';
import { createClient } from '@/lib/supabase/client';
import { CLASS_COLUMNS } from '@/lib/supabase/select-columns';
import { Plus, Loader2, Trash2, Pencil, Check, X, Calendar, ClipboardList, CircleDollarSign, Printer, Copy } from "lucide-react";
import { formatTaka, formatFeeLabel } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { getCachedSchoolInfo } from '@/lib/cache/master-data-cache';
import { printHtml } from '@/lib/print-utils';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { Class } from '@/lib/database.types';

const MONTHLY_TYPES = ['tuition', 'hostel', 'transport', 'boarding'];
const PER_EXAM_TYPES = ['mct_exam', 'semester_exam'];

function isMonthly(type: string) {
  return MONTHLY_TYPES.includes(type.toLowerCase().trim());
}

function isPerExam(type: string) {
  return PER_EXAM_TYPES.includes(type.toLowerCase().trim());
}

interface FeeStructureApiResponse {
  success?: boolean;
  data?: FeeStructure[];
  error?: string;
}

export default function FeeStructurePage() {
  const { role: userRole } = useUserRole();
  const [fees, setFees] = useState<FeeStructure[]>([]);
  const [classes, setClasses] = useState<Pick<Class, 'id' | 'name' | 'numeric_value'>[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cloningYear, setCloningYear] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState('');

  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; id: string | null; loading: boolean }>({
    open: false,
    id: null,
    loading: false,
  });

  const [form, setForm] = useState({
    class_name: '',
    fee_type: '' as FeeType | '',
    amount: '',
    description: '',
    academic_year: getDhakaYearMonth().year.toString()
  });

  const supabase = useMemo(() => createClient(), []);
  const canManage = userRole === 'admin' || userRole === 'super_admin';

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const { data: classData } = await supabase.from('classes').select(CLASS_COLUMNS).order('numeric_value');
      if (signal?.aborted) return;
      if (classData) setClasses(classData);

      const res = await fetch(
        `/api/finance/fee-structure?academic_year=${encodeURIComponent(form.academic_year)}`,
        { signal }
      );
      const data: FeeStructureApiResponse = await res.json();
      if (signal?.aborted) return;
      if (data.success && Array.isArray(data.data)) {
        setFees(data.data);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast.error('Failed to load fee structure data.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [supabase, form.academic_year]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => controller.abort();
  }, [fetchData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.class_name || !form.fee_type || !form.amount || !form.academic_year) {
      toast.error("Please fill all required fields");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/finance/fee-structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, amount: parseFloat(form.amount) })
      });
      const data: { success?: boolean; error?: string } = await res.json();
      if (data.success) {
        toast.success("Fee structure configuration saved");
        setForm(prev => ({ ...prev, amount: '', description: '', fee_type: '' }));
        void fetchData();
      } else {
        toast.error(data.error || "Failed to add fee");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm.id) return;
    setDeleteConfirm(prev => ({ ...prev, loading: true }));
    try {
      const res = await fetch(`/api/finance/fee-structure?id=${encodeURIComponent(deleteConfirm.id)}`, { method: 'DELETE' });
      const data: { success?: boolean; error?: string } = await res.json();
      if (data.success) {
        toast.success("Fee structure item deleted");
        setDeleteConfirm({ open: false, id: null, loading: false });
        void fetchData();
      } else {
        toast.error(data.error || "Failed to delete fee item");
        setDeleteConfirm(prev => ({ ...prev, loading: false }));
      }
    } catch {
      toast.error("An error occurred while deleting");
      setDeleteConfirm(prev => ({ ...prev, loading: false }));
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editAmount || Number.isNaN(Number(editAmount))) {
      toast.error("Please enter a valid amount");
      return;
    }
    try {
      const res = await fetch('/api/finance/fee-structure', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, amount: parseFloat(editAmount) })
      });
      const data: { success?: boolean; error?: string } = await res.json();
      if (data.success) {
        toast.success("Fee rate updated");
        setEditingId(null);
        void fetchData();
      } else {
        toast.error(data.error || "Failed to update fee rate");
      }
    } catch {
      toast.error("An error occurred");
    }
  };

  // Group fees by class
  const grouped = fees.reduce((acc: Record<string, FeeStructure[]>, f) => {
    if (!acc[f.class_name]) acc[f.class_name] = [];
    acc[f.class_name].push(f);
    return acc;
  }, {});

  const renderFrequencyBadge = (feeType: string) => {
    if (isMonthly(feeType)) {
      return (
        <Badge variant="outline" className="text-[10px] font-semibold gap-1 border-border">
          <Calendar className="w-3 h-3" /> Monthly
        </Badge>
      );
    }
    if (isPerExam(feeType)) {
      return (
        <Badge variant="outline" className="text-[10px] font-semibold gap-1 border-border">
          <ClipboardList className="w-3 h-3" /> Per Exam
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="text-[10px] font-semibold gap-1 border-border">
        <Calendar className="w-3 h-3" /> Yearly
      </Badge>
    );
  };

  const handleClonePreviousYear = async () => {
    const curYearNum = parseInt(form.academic_year, 10);
    if (Number.isNaN(curYearNum)) {
      toast.error("Enter a valid target Academic Session year (e.g. 2026)");
      return;
    }
    const prevYearStr = String(curYearNum - 1);
    setCloningYear(true);
    try {
      const res = await fetch(`/api/finance/fee-structure?academic_year=${encodeURIComponent(prevYearStr)}`);
      const json: FeeStructureApiResponse = await res.json();
      const prevFees = json.success && Array.isArray(json.data) ? json.data : [];
      if (prevFees.length === 0) {
        toast.info(`No active fee items found in ${prevYearStr} to clone.`);
        return;
      }
      const existingKeys = new Set(fees.map((f) => `${f.class_name}::${f.fee_type}`));
      const toClone = prevFees.filter((f) => !existingKeys.has(`${f.class_name}::${f.fee_type}`));
      if (toClone.length === 0) {
        toast.info(`All fee structures from ${prevYearStr} already exist in ${form.academic_year}.`);
        return;
      }
      let created = 0;
      for (const item of toClone) {
        const postRes = await fetch('/api/finance/fee-structure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            class_name: item.class_name,
            fee_type: item.fee_type,
            amount: Number(item.amount),
            description: item.description || '',
            academic_year: form.academic_year,
          }),
        });
        if (postRes.ok) created++;
      }
      toast.success(`Cloned ${created} fee item(s) from ${prevYearStr} into ${form.academic_year}`);
      void fetchData();
    } catch {
      toast.error("Failed to clone fee structure");
    } finally {
      setCloningYear(false);
    }
  };

  const handlePrintFeeStructure = async () => {
    if (fees.length === 0) {
      toast.info('No fee schedule configured to print.');
      return;
    }
    const [schoolInfo, { generateFeeStructureHtml }] = await Promise.all([
      getCachedSchoolInfo(),
      import('@/lib/print'),
    ]);
    const rows = fees.map((f) => ({
      className: f.class_name,
      feeType: f.fee_type,
      amount: Number(f.amount || 0),
      description: f.description,
      academicYear: f.academic_year || form.academic_year,
      isActive: f.is_active !== false,
    }));
    const html = generateFeeStructureHtml(rows, schoolInfo, {
      academicYear: form.academic_year,
    });
    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={CircleDollarSign}
        title="Fee Structure Management"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading || cloningYear}
                onClick={() => void handleClonePreviousYear()}
                className="gap-1.5 min-h-[44px] sm:min-h-0"
              >
                {cloningYear ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Clone From {Number.isNaN(parseInt(form.academic_year, 10)) ? "Prev Year" : parseInt(form.academic_year, 10) - 1}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || fees.length === 0}
              onClick={() => void handlePrintFeeStructure()}
              className="gap-1.5 min-h-[44px] sm:min-h-0"
            >
              <Printer className="h-4 w-4" />
              Print Fee Structure
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Card */}
        <Card className="lg:col-span-4 border-border shadow-none rounded-lg h-fit overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border py-4">
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Plus size={16} strokeWidth={2} /> Add Fee Item
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Academic Session</Label>
                <Input
                  value={form.academic_year}
                  onChange={e => setForm({ ...form, academic_year: e.target.value })}
                  className="h-11 sm:h-10 bg-background border-border text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Class / Grade *</Label>
                <Select value={form.class_name} onValueChange={v => setForm({ ...form, class_name: v })}>
                  <SelectTrigger className="h-11 sm:h-10 bg-background border-border text-sm font-medium">
                    <SelectValue placeholder="Select class" />
                  </SelectTrigger>
                  <SelectContent className="border-border rounded-lg">
                    {classes.map(c => (
                      <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Fee Type *</Label>
                <Select value={form.fee_type} onValueChange={v => setForm({ ...form, fee_type: v as FeeType })}>
                  <SelectTrigger className="h-11 sm:h-10 bg-background border-border text-sm font-medium">
                    <SelectValue placeholder="Select fee type" />
                  </SelectTrigger>
                  <SelectContent className="border-border rounded-lg">
                    <SelectItem value="tuition">Tuition Fee (Monthly)</SelectItem>
                    <SelectItem value="session">Session / Admission Fee (Yearly)</SelectItem>
                    <SelectItem value="mct_exam">MCT Exam Fee (Per Exam)</SelectItem>
                    <SelectItem value="semester_exam">Semester Exam Fee (Per Exam)</SelectItem>
                    <SelectItem value="hostel">Hostel Fee (Monthly)</SelectItem>
                    <SelectItem value="transport">Transport Fee (Monthly)</SelectItem>
                    <SelectItem value="boarding">Boarding Fee (Monthly)</SelectItem>
                    <SelectItem value="other">Other Custom Fee</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {form.fee_type === 'other' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Custom Fee Name *</Label>
                  <Input
                    value={form.description}
                    onChange={e => setForm({ ...form, description: e.target.value })}
                    placeholder="e.g., Computer Lab Fee"
                    className="h-11 sm:h-10 bg-background border-border text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Rate Amount (BDT) *</Label>
                <Input
                  type="number"
                  step="1"
                  value={form.amount}
                  onChange={e => setForm({ ...form, amount: e.target.value })}
                  placeholder="0"
                  className="h-11 sm:h-10 bg-background border-border font-mono text-xs font-bold"
                />
              </div>

              <Button type="submit" disabled={submitting} className="w-full min-h-[44px] sm:min-h-0 sm:h-10 bg-primary text-primary-foreground text-xs">
                {submitting ? <Loader2 size={14} className="animate-spin mr-2" /> : null}
                Save Fee Configuration
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Existing Classes Fee Breakdown */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="border-border rounded-lg overflow-hidden">
            <CardHeader className="bg-muted/30 border-b border-border py-3 px-4 sm:px-5 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-bold text-foreground">Current Schedule of Fees</CardTitle>
              <div className="flex items-center gap-2 shrink-0">
                <Badge variant="secondary" className="text-xs font-mono">
                  {form.academic_year}
                </Badge>
                <Badge variant="outline" className="bg-background text-xs font-semibold text-foreground">
                  {Object.keys(grouped).length} {Object.keys(grouped).length === 1 ? 'Grade' : 'Grades'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              {loading ? (
                <div className="text-center py-12">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" />
                </div>
              ) : Object.keys(grouped).length === 0 ? (
                <div className="text-center py-12 text-xs font-medium text-muted-foreground">
                  No fee schedule configured for academic year {form.academic_year}. Use the form to configure classes.
                </div>
              ) : (
                <div className="space-y-5">
                  {Object.entries(grouped).map(([className, items]) => (
                    <div key={className} className="space-y-2">
                      <div className="flex items-center justify-between pb-1 border-b border-border">
                        <span className="text-xs font-bold text-foreground">{className}</span>
                        <span className="text-[11px] text-muted-foreground font-medium">
                          {items.length} {items.length === 1 ? 'component' : 'components'}
                        </span>
                      </div>

                      {/* Mobile Stacked Card View */}
                      <div className="md:hidden divide-y divide-border border border-border rounded-lg overflow-hidden bg-card">
                        {items.map(f => {
                          const isEditing = editingId === f.id;
                          const feeLabel = formatFeeLabel(f.fee_type, f.description);
                          return (
                            <div key={f.id} className="p-3.5 space-y-3">
                              <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1.5 min-w-0">
                                  <p className="font-semibold text-foreground text-sm capitalize truncate">{feeLabel}</p>
                                  {renderFrequencyBadge(f.fee_type)}
                                </div>
                                {!isEditing && (
                                  <span className="font-mono font-bold text-sm text-foreground tabular-nums shrink-0">
                                    {formatTaka(f.amount)}
                                  </span>
                                )}
                              </div>

                              {isEditing ? (
                                <div className="flex items-center gap-2">
                                  <Input
                                    type="number"
                                    value={editAmount}
                                    onChange={e => setEditAmount(e.target.value)}
                                    className="flex-1 min-h-[44px] text-sm bg-background border-border font-mono font-bold px-3 text-right"
                                    autoFocus
                                  />
                                  <Button
                                    size="icon"
                                    variant="default"
                                    className="min-h-[44px] min-w-[44px] rounded-md shrink-0"
                                    onClick={() => void handleSaveEdit(f.id)}
                                    aria-label="Save rate"
                                  >
                                    <Check size={16} strokeWidth={2} />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="min-h-[44px] min-w-[44px] rounded-md text-destructive shrink-0"
                                    onClick={() => setEditingId(null)}
                                    aria-label="Cancel editing"
                                  >
                                    <X size={16} strokeWidth={2} />
                                  </Button>
                                </div>
                              ) : canManage ? (
                                <div className="grid grid-cols-2 gap-2 pt-1">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] text-xs gap-1.5"
                                    onClick={() => { setEditingId(f.id); setEditAmount(f.amount.toString()); }}
                                  >
                                    <Pencil className="w-3.5 h-3.5" /> Edit Rate
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] text-xs gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                                    onClick={() => setDeleteConfirm({ open: true, id: f.id, loading: false })}
                                  >
                                    <Trash2 size={14} strokeWidth={1.8} /> Delete
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table View */}
                      <div className="hidden md:block border border-border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/30 border-border hover:bg-muted/30">
                              <TableHead>Fee Type</TableHead>
                              <TableHead>Frequency</TableHead>
                              <TableHead className="text-right">Amount</TableHead>
                              <TableHead className="text-right w-20">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {items.map(f => {
                              const isEditing = editingId === f.id;
                              return (
                                <TableRow key={f.id} className="group border-border hover:bg-muted/30">
                                  <TableCell className="font-medium text-foreground text-xs">
                                    {formatFeeLabel(f.fee_type, f.description)}
                                  </TableCell>
                                  <TableCell>
                                    {renderFrequencyBadge(f.fee_type)}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {isEditing ? (
                                      <Input
                                        type="number"
                                        value={editAmount}
                                        onChange={e => setEditAmount(e.target.value)}
                                        className="w-24 h-7 text-xs bg-background border-border font-mono font-bold px-2 text-right ml-auto"
                                        autoFocus
                                      />
                                    ) : (
                                      <span className="font-mono font-bold text-xs text-foreground tabular-nums">{formatTaka(f.amount)}</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {isEditing ? (
                                      <div className="flex gap-1 justify-end">
                                        <Button size="icon" variant="ghost" className="h-7 w-7 rounded-md hover:bg-muted" onClick={() => void handleSaveEdit(f.id)} aria-label="Save rate">
                                          <Check size={13} strokeWidth={2} />
                                        </Button>
                                        <Button size="icon" variant="ghost" className="h-7 w-7 rounded-md hover:bg-destructive/10 text-destructive" onClick={() => setEditingId(null)} aria-label="Cancel editing">
                                          <X size={13} strokeWidth={2} className="transition-colors" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="flex gap-1 justify-end opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                        {canManage && (
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                                            onClick={() => { setEditingId(f.id); setEditAmount(f.amount.toString()); }}
                                            title="Edit Rate"
                                            aria-label="Edit Rate"
                                          >
                                            <Pencil className="w-3 h-3" />
                                          </Button>
                                        )}
                                        {canManage && (
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                            onClick={() => setDeleteConfirm({ open: true, id: f.id, loading: false })}
                                            title="Delete Component"
                                            aria-label="Delete Component"
                                          >
                                            <Trash2 size={13} strokeWidth={1.8} />
                                          </Button>
                                        )}
                                      </div>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={deleteConfirm.open}
        onOpenChange={(open) => setDeleteConfirm(prev => ({ ...prev, open }))}
        title="Delete Fee Structure Item"
        description="Are you sure you want to remove this fee component? This will affect future fee calculations for this grade."
        confirmLabel="Delete Item"
        variant="destructive"
        loading={deleteConfirm.loading}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
