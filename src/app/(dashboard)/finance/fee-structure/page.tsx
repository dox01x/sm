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
import { Plus, Loader2, Trash2, Pencil, Check, X, Calendar, ClipboardList, CircleDollarSign, Printer, Copy, AlertTriangle } from "lucide-react";
import { formatTaka, formatFeeLabel } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { getCachedAccountantName, getCachedSchoolInfo } from '@/lib/cache/master-data-cache';
import { printHtml } from '@/lib/print-utils';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ROUTE_TERMINOLOGY } from '@/config/terminology';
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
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
  const isAcademicYearValid = /^\d{4}$/.test(form.academic_year.trim());

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data: classData, error: classError } = await supabase.from('classes').select(CLASS_COLUMNS).order('numeric_value');
      if (signal?.aborted) return;
      if (classError) throw classError;
      if (classData) setClasses(classData);

      if (!/^\d{4}$/.test(form.academic_year.trim())) {
        setFees([]);
        setLoading(false);
        return;
      }

      const res = await fetch(
        `/api/finance/fee-structure?academic_year=${encodeURIComponent(form.academic_year.trim())}`,
        { signal }
      );
      let data: FeeStructureApiResponse = {};
      try {
        data = (await res.json()) as FeeStructureApiResponse;
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (signal?.aborted) return;
      if (res.ok && data.success && Array.isArray(data.data)) {
        setFees(data.data);
      } else {
        throw new Error(data.error || `Failed to load fee structure (${res.status})`);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Failed to load fee structure data.';
      setLoadError(msg);
      toast.error(msg);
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
    if (submitting) return;
    if (!isAcademicYearValid) {
      toast.error("Please enter a valid 4-digit academic year (e.g. 2026)");
      return;
    }
    if (!form.class_name || !form.fee_type || !form.amount) {
      toast.error("Please fill all required fields");
      return;
    }
    const parsedAmount = parseFloat(form.amount);
    if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
      toast.error("Please enter a valid fee amount");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/finance/fee-structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, academic_year: form.academic_year.trim(), amount: parsedAmount })
      });
      let data: { success?: boolean; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (res.ok && data.success) {
        toast.success("Fee rates saved");
        setForm(prev => ({ ...prev, amount: '', description: '', fee_type: '' }));
        void fetchData();
      } else {
        toast.error(data.error || `Failed to add fee (${res.status})`);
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
      let data: { success?: boolean; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (res.ok && data.success) {
        toast.success("Fee structure item deleted");
        setDeleteConfirm({ open: false, id: null, loading: false });
        void fetchData();
      } else {
        toast.error(data.error || `Failed to delete fee item (${res.status})`);
        setDeleteConfirm(prev => ({ ...prev, loading: false }));
      }
    } catch {
      toast.error("An error occurred while deleting");
      setDeleteConfirm(prev => ({ ...prev, loading: false }));
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (savingEdit) return;
    const parsed = Number(editAmount);
    if (!editAmount || Number.isNaN(parsed) || parsed < 0) {
      toast.error("Please enter a valid amount");
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch('/api/finance/fee-structure', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, amount: parsed })
      });
      let data: { success?: boolean; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (res.ok && data.success) {
        toast.success("Fee rate updated");
        setEditingId(null);
        void fetchData();
      } else {
        toast.error(data.error || `Failed to update fee rate (${res.status})`);
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSavingEdit(false);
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
        <Badge variant="outline" className="text-[13px] font-semibold gap-1 border-border">
          <Calendar className="w-3 h-3" /> Monthly
        </Badge>
      );
    }
    if (isPerExam(feeType)) {
      return (
        <Badge variant="outline" className="text-[13px] font-semibold gap-1 border-border">
          <ClipboardList className="w-3 h-3" /> Per Exam
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="text-[13px] font-semibold gap-1 border-border">
        <Calendar className="w-3 h-3" /> Yearly
      </Badge>
    );
  };

  const handleClonePreviousYear = async () => {
    if (!isAcademicYearValid) {
      toast.error("Enter a valid 4-digit Academic Session year (e.g. 2026)");
      return;
    }
    const curYearNum = parseInt(form.academic_year.trim(), 10);
    const prevYearStr = String(curYearNum - 1);
    setCloningYear(true);
    try {
      const res = await fetch(`/api/finance/fee-structure?academic_year=${encodeURIComponent(prevYearStr)}`);
      let json: FeeStructureApiResponse = {};
      try {
        json = (await res.json()) as FeeStructureApiResponse;
      } catch {
        json = { success: false, error: `Server returned status ${res.status}` };
      }
      if (!res.ok || !json.success) {
        toast.error(json.error || `Failed to load ${prevYearStr} fee schedule (${res.status})`);
        return;
      }
      const prevFees = Array.isArray(json.data) ? json.data : [];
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
      let failed = 0;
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
        else failed++;
      }
      if (created === 0 && failed > 0) {
        toast.error(`Failed to clone ${failed} fee item(s) into ${form.academic_year}.`);
      } else if (failed > 0) {
        toast.warning(`Cloned ${created} fee item(s), but ${failed} item(s) could not be saved.`);
      } else {
        toast.success(`Cloned ${created} fee item(s) from ${prevYearStr} into ${form.academic_year}`);
      }
      void fetchData();
    } catch {
      toast.error("Failed to clone fee structure");
    } finally {
      setCloningYear(false);
    }
  };

  const handlePrintFeeStructure = async () => {
    if (fees.length === 0) {
      toast.info('No fee rates set to print.');
      return;
    }
    try {
      const [schoolInfo, accountantName, { generateFeeStructureHtml }] = await Promise.all([
        getCachedSchoolInfo(),
        getCachedAccountantName(),
        import('@/lib/print'),
      ]);
      const schoolWithSignatories = schoolInfo
        ? { ...schoolInfo, accountant_name: accountantName || undefined }
        : null;
      const rows = fees.map((f) => ({
        className: f.class_name,
        feeType: f.fee_type,
        amount: Number(f.amount || 0),
        description: f.description,
        academicYear: f.academic_year || form.academic_year,
        isActive: f.is_active !== false,
      }));
      const html = generateFeeStructureHtml(rows, schoolWithSignatories, {
        academicYear: form.academic_year,
      });
      printHtml(html);
    } catch {
      toast.error("Failed to generate fee structure print preview. Please try again.");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={CircleDollarSign}
        title={ROUTE_TERMINOLOGY["/finance/fee-structure"].title}
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {canManage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading || cloningYear || !isAcademicYearValid}
                onClick={() => void handleClonePreviousYear()}
                className="flex-auto sm:flex-none min-w-fit gap-1.5 min-h-[44px] sm:min-h-0"
              >
                {cloningYear ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Clone From {isAcademicYearValid ? parseInt(form.academic_year.trim(), 10) - 1 : "Prev Year"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || fees.length === 0}
              onClick={() => void handlePrintFeeStructure()}
              className="flex-auto sm:flex-none min-w-fit gap-1.5 min-h-[44px] sm:min-h-0"
            >
              <Printer className="h-4 w-4" />
              Print Fee Structure
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Card */}
        <Card className="lg:col-span-4 border-border h-fit overflow-hidden">
          <CardHeader className="bg-surface-sunken border-b border-border py-4">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <Plus size={16} strokeWidth={2} /> Add Fee Item
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fee-academic-year" className="font-semibold text-muted-foreground">Academic Session (YYYY) *</Label>
                <Input
                  id="fee-academic-year"
                  name="academic_year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  placeholder="e.g. 2026"
                  value={form.academic_year}
                  aria-invalid={form.academic_year.length > 0 && !isAcademicYearValid}
                  onChange={e => setForm({ ...form, academic_year: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  className="font-mono"
                />
                {!isAcademicYearValid && (
                  <p className="text-[13px] text-[var(--danger-text)]">Enter a 4-digit year (e.g. 2026).</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fee-class-name" className="font-semibold text-muted-foreground">Class *</Label>
                <Select name="class_name" value={form.class_name} onValueChange={v => setForm({ ...form, class_name: v })}>
                  <SelectTrigger id="fee-class-name" className="text-sm font-medium">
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
                <Label htmlFor="fee-type" className="font-semibold text-muted-foreground">Fee Type *</Label>
                <Select name="fee_type" value={form.fee_type} onValueChange={v => setForm({ ...form, fee_type: v as FeeType })}>
                  <SelectTrigger id="fee-type" className="text-sm font-medium">
                    <SelectValue placeholder="Select fee type" />
                  </SelectTrigger>
                  <SelectContent className="border-border rounded-lg">
                    <SelectItem value="tuition">Tuition Fee (Monthly)</SelectItem>
                    <SelectItem value="session">Session Fee (Yearly)</SelectItem>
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
                  <Label htmlFor="fee-custom-description" className="font-semibold text-muted-foreground">Custom Fee Name *</Label>
                  <Input
                    id="fee-custom-description"
                    name="description"
                    value={form.description}
                    onChange={e => setForm({ ...form, description: e.target.value })}
                    placeholder="e.g., Computer Lab Fee"
                    
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="fee-rate-amount" className="font-semibold text-muted-foreground">Rate Amount (BDT) *</Label>
                <Input
                  id="fee-rate-amount"
                  name="amount"
                  type="number"
                  min="0"
                  step="1"
                  value={form.amount}
                  onChange={e => setForm({ ...form, amount: e.target.value })}
                  placeholder="0"
                  className="font-mono font-semibold"
                />
              </div>

              <Button type="submit" disabled={submitting || !isAcademicYearValid} className="w-full min-h-[44px] sm:min-h-0 bg-primary text-primary-foreground">
                {submitting ? <Loader2 size={14} className="animate-spin mr-2" /> : null}
                Save Fee Rates
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Existing Classes Fee Breakdown */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="border-border overflow-hidden">
            <CardHeader className="bg-surface-sunken border-b border-border py-3 px-4 sm:px-5 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold text-foreground">Current Schedule of Fees</CardTitle>
              <div className="flex items-center gap-2 shrink-0">
                <Badge variant="secondary" className="font-mono">
                  {form.academic_year}
                </Badge>
                <Badge variant="outline" className="bg-background font-semibold text-foreground">
                  {Object.keys(grouped).length} {Object.keys(grouped).length === 1 ? 'Grade' : 'Grades'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              {loading ? (
                <div className="text-center py-12">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" />
                </div>
              ) : loadError ? (
                <div className="text-center py-12 px-4 space-y-3">
                  <AlertTriangle className="w-8 h-8 mx-auto text-[var(--danger-text)] opacity-80" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">Could not load fee structure</p>
                    <p className="text-xs text-muted-foreground">{loadError}</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => void fetchData()}>
                    Retry
                  </Button>
                </div>
              ) : Object.keys(grouped).length === 0 ? (
                <div className="text-center py-12 text-xs font-medium text-muted-foreground">
                  No fee rates set for {form.academic_year}. Use the form to add them.
                </div>
              ) : (
                <div className="space-y-5">
                  {Object.entries(grouped).map(([className, items]) => (
                    <div key={className} className="space-y-2">
                      <div className="flex items-center justify-between pb-1 border-b border-border">
                        <span className="text-xs font-semibold text-foreground">{className}</span>
                        <span className="text-[13px] text-muted-foreground font-medium">
                          {items.length} {items.length === 1 ? 'component' : 'components'}
                        </span>
                      </div>

                      {/* Mobile Stacked Card View */}
                      <div className="md:hidden divide-y divide-border border border-border rounded-2xl overflow-hidden bg-card">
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
                                  <span className="font-mono font-semibold text-sm text-foreground tabular-nums shrink-0">
                                    {formatTaka(f.amount)}
                                  </span>
                                )}
                              </div>

                              {isEditing ? (
                                <div className="flex items-center gap-2">
                                  <Input
                                    id={`edit-fee-mobile-${f.id}`}
                                    name={`edit_fee_${f.id}`}
                                    type="number"
                                    min="0"
                                    aria-label={`Edit ${feeLabel} rate amount`}
                                    value={editAmount}
                                    onChange={e => setEditAmount(e.target.value)}
                                    disabled={savingEdit}
                                    className="flex-1 min-h-[44px] text-sm font-mono font-semibold px-3 text-right"
                                    autoFocus
                                  />
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="default"
                                    disabled={savingEdit}
                                    className="min-h-[44px] min-w-[44px] rounded-md shrink-0"
                                    onClick={() => void handleSaveEdit(f.id)}
                                    aria-label={`Save rate for ${feeLabel}`}
                                  >
                                    {savingEdit ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} strokeWidth={2} />}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="outline"
                                    disabled={savingEdit}
                                    className="min-h-[44px] min-w-[44px] rounded-md text-destructive shrink-0"
                                    onClick={() => setEditingId(null)}
                                    aria-label={`Cancel editing ${feeLabel}`}
                                  >
                                    <X size={16} strokeWidth={2} />
                                  </Button>
                                </div>
                              ) : canManage ? (
                                <div className="grid grid-cols-2 gap-2 pt-1">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] gap-1.5"
                                    onClick={() => { setEditingId(f.id); setEditAmount(f.amount.toString()); }}
                                  >
                                    <Pencil className="w-3.5 h-3.5" /> Edit Rate
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="min-h-[44px] gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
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
                            <TableRow className="bg-surface-sunken border-border hover:bg-surface-hover">
                              <TableHead>Fee Type</TableHead>
                              <TableHead>Frequency</TableHead>
                              <TableHead className="text-right">Amount</TableHead>
                              {canManage && <TableHead className="text-right w-20">Actions</TableHead>}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {items.map(f => {
                              const isEditing = editingId === f.id;
                              const feeLabel = formatFeeLabel(f.fee_type, f.description);
                              return (
                                <TableRow key={f.id} className="group border-border hover:bg-surface-hover">
                                  <TableCell className="font-medium text-foreground text-xs">
                                    {feeLabel}
                                  </TableCell>
                                  <TableCell>
                                    {renderFrequencyBadge(f.fee_type)}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {isEditing ? (
                                      <Input
                                        id={`edit-fee-desktop-${f.id}`}
                                        name={`edit_fee_${f.id}`}
                                        type="number"
                                        min="0"
                                        aria-label={`Edit ${feeLabel} rate amount`}
                                        value={editAmount}
                                        onChange={e => setEditAmount(e.target.value)}
                                        disabled={savingEdit}
                                        className="w-24 h-7 font-mono font-semibold px-2 text-right ml-auto"
                                        autoFocus
                                      />
                                    ) : (
                                      <span className="font-mono font-semibold text-xs text-foreground tabular-nums">{formatTaka(f.amount)}</span>
                                    )}
                                  </TableCell>
                                  {canManage && (
                                  <TableCell className="text-right">
                                    {isEditing ? (
                                      <div className="flex gap-1 justify-end">
                                        <Button type="button" size="icon-xs" variant="ghost" disabled={savingEdit} onClick={() => void handleSaveEdit(f.id)} aria-label={`Save rate for ${feeLabel}`}>
                                          {savingEdit ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} strokeWidth={2} />}
                                        </Button>
                                        <Button type="button" size="icon-xs" variant="ghost" disabled={savingEdit} className="hover:bg-destructive/10 text-destructive" onClick={() => setEditingId(null)} aria-label={`Cancel editing ${feeLabel}`}>
                                          <X size={14} strokeWidth={2} className="transition-colors" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="flex gap-1 justify-end">
                                        <Button
                                          type="button"
                                          size="icon-xs"
                                          variant="ghost"
                                          className="text-text-muted hover:text-foreground"
                                          onClick={() => { setEditingId(f.id); setEditAmount(f.amount.toString()); }}
                                          title="Edit Rate"
                                          aria-label={`Edit Rate (${feeLabel})`}
                                        >
                                          <Pencil className="w-3 h-3" />
                                        </Button>
                                        <Button
                                          type="button"
                                          size="icon"
                                          variant="ghost"
                                          className="h-7 w-7 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                          onClick={() => setDeleteConfirm({ open: true, id: f.id, loading: false })}
                                          title="Delete Component"
                                          aria-label={`Delete Component (${feeLabel})`}
                                        >
                                          <Trash2 size={13} strokeWidth={1.8} />
                                        </Button>
                                      </div>
                                    )}
                                  </TableCell>
                                  )}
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
