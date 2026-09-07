'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import { Plus, Loader2, Trash2, Pencil, Check, X, Calendar, ClipboardList, CircleDollarSign } from "lucide-react";
import { formatTaka } from '@/lib/finance-utils';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { PageHeader } from '@/components/layout/page-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

const MONTHLY_TYPES = ['tuition', 'hostel', 'transport', 'boarding'];
const PER_EXAM_TYPES = ['mct_exam', 'semester_exam'];

function isMonthly(type: string) {
  return MONTHLY_TYPES.includes(type.toLowerCase().trim());
}

function isPerExam(type: string) {
  return PER_EXAM_TYPES.includes(type.toLowerCase().trim());
}

export default function FeeStructurePage() {
  const { role: userRole } = useUserRole();
  const [fees, setFees] = useState<FeeStructure[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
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
    academic_year: new Date().getFullYear().toString()
  });

  const supabase = createClient();

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data: classData } = await supabase.from('classes').select(CLASS_COLUMNS).order('numeric_value');
      if (classData) setClasses(classData);
      const res = await fetch(`/api/finance/fee-structure?academic_year=${form.academic_year}`);
      const data = await res.json();
      if (data.success) setFees(data.data);
    } catch {
      toast.error('Failed to load fee structure data.');
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchData(); }, [form.academic_year]);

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
      const data = await res.json();
      if (data.success) {
        toast.success("Fee structure configuration saved");
        setForm(prev => ({ ...prev, amount: '', description: '', fee_type: '' }));
        fetchData();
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
      const res = await fetch(`/api/finance/fee-structure?id=${deleteConfirm.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast.success("Fee structure item deleted");
        setDeleteConfirm({ open: false, id: null, loading: false });
        fetchData();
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
    if (!editAmount || isNaN(Number(editAmount))) {
      toast.error("Please enter a valid amount");
      return;
    }
    try {
      const res = await fetch('/api/finance/fee-structure', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, amount: parseFloat(editAmount) })
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Fee rate updated");
        setEditingId(null);
        fetchData();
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

  return (
    <div className="space-y-6">
      <PageHeader
        icon={CircleDollarSign}
        iconBg="bg-blue-500/10 border-blue-500/20 text-blue-600 dark:text-blue-400"
        title="Fee Structure Management"
        subtitle="Configure institutional tuition rates, examination fees, and session charges by grade."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form Card */}
        <Card className="lg:col-span-4 border-border shadow-xs rounded-xl h-fit overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border py-4">
            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Plus size={16} strokeWidth={2} /> Add Fee Item
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Define fee amount and schedule for specific class
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Academic Session</Label>
                <Input
                  value={form.academic_year}
                  onChange={e => setForm({...form, academic_year: e.target.value})}
                  className="h-10 rounded-xl bg-background border-border text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Class / Grade *</Label>
                <Select value={form.class_name} onValueChange={v => setForm({...form, class_name: v})}>
                  <SelectTrigger className="h-10 rounded-xl bg-background border-border text-xs font-medium">
                    <SelectValue placeholder="Select class" />
                  </SelectTrigger>
                  <SelectContent className="border-border rounded-xl">
                    {classes.map(c => (
                      <SelectItem key={c.id} value={c.name} className="text-xs">{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Fee Type *</Label>
                <Select value={form.fee_type} onValueChange={v => setForm({...form, fee_type: v as FeeType})}>
                  <SelectTrigger className="h-10 rounded-xl bg-background border-border text-xs font-medium">
                    <SelectValue placeholder="Select fee type" />
                  </SelectTrigger>
                  <SelectContent className="border-border rounded-xl">
                    <SelectItem value="tuition" className="text-xs">Tuition Fee (Monthly)</SelectItem>
                    <SelectItem value="session" className="text-xs">Session / Admission Fee (Yearly)</SelectItem>
                    <SelectItem value="mct_exam" className="text-xs">MCT Exam Fee (Per Exam)</SelectItem>
                    <SelectItem value="semester_exam" className="text-xs">Semester Exam Fee (Per Exam)</SelectItem>
                    <SelectItem value="hostel" className="text-xs">Hostel Fee (Monthly)</SelectItem>
                    <SelectItem value="transport" className="text-xs">Transport Fee (Monthly)</SelectItem>
                    <SelectItem value="boarding" className="text-xs">Boarding Fee (Monthly)</SelectItem>
                    <SelectItem value="other" className="text-xs">Other Custom Fee</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {form.fee_type === 'other' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-muted-foreground">Custom Fee Name *</Label>
                  <Input
                    value={form.description}
                    onChange={e => setForm({...form, description: e.target.value})}
                    placeholder="e.g., Computer Lab Fee"
                    className="h-10 rounded-xl bg-background border-border text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Rate Amount (BDT) *</Label>
                <Input
                  type="number"
                  step="1"
                  value={form.amount}
                  onChange={e => setForm({...form, amount: e.target.value})}
                  placeholder="0"
                  className="h-10 rounded-xl bg-background border-border font-mono text-xs font-bold"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-xl font-semibold bg-primary text-primary-foreground text-xs shadow-xs"
              >
                {submitting ? <Loader2 size={14} className="animate-spin mr-2" /> : null}
                Save Fee Configuration
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Existing Classes Fee Breakdown */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="border-border shadow-xs rounded-xl overflow-hidden">
            <CardHeader className="bg-muted/30 border-b border-border py-3 px-5 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-foreground">Current Schedule of Fees</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">Active rates for session {form.academic_year}</CardDescription>
              </div>
              <Badge variant="outline" className="bg-background text-xs font-semibold text-foreground">
                {Object.keys(grouped).length} Grades Configured
              </Badge>
            </CardHeader>
            <CardContent className="p-5">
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
                      <div className="border border-border rounded-lg overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/30 border-border hover:bg-muted/30">
                              <TableHead className="text-xs font-semibold text-muted-foreground">Fee Type</TableHead>
                              <TableHead className="text-xs font-semibold text-muted-foreground">Frequency</TableHead>
                              <TableHead className="text-xs font-semibold text-muted-foreground text-right">Amount</TableHead>
                              <TableHead className="text-xs font-semibold text-muted-foreground text-right w-20">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {items.map(f => {
                              const monthly = isMonthly(f.fee_type);
                              const isEditing = editingId === f.id;
                              return (
                                <TableRow key={f.id} className="group border-border hover:bg-muted/30">
                                  <TableCell className="font-medium text-foreground text-xs capitalize">
                                    {f.fee_type === 'other' && f.description ? f.description : f.fee_type.replace('_', ' ')} Fee
                                  </TableCell>
                                  <TableCell>
                                    {monthly ? (
                                      <Badge variant="outline" className="text-[10px] font-semibold gap-1 border-border">
                                        <Calendar className="w-3 h-3" /> Monthly
                                      </Badge>
                                    ) : isPerExam(f.fee_type) ? (
                                      <Badge variant="outline" className="text-[10px] font-semibold gap-1 border-border">
                                        <ClipboardList className="w-3 h-3" /> Per Exam
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-[10px] font-semibold gap-1 border-border">
                                        <Calendar className="w-3 h-3" /> Yearly
                                      </Badge>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {isEditing ? (
                                      <Input
                                        type="number"
                                        value={editAmount}
                                        onChange={e => setEditAmount(e.target.value)}
                                        className="w-24 h-7 text-xs rounded-md bg-background border-border font-mono font-bold px-2 text-right ml-auto"
                                        autoFocus
                                      />
                                    ) : (
                                      <span className="font-mono font-bold text-xs text-foreground">{formatTaka(f.amount)}</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    {isEditing ? (
                                      <div className="flex gap-1 justify-end">
                                        <Button size="icon" variant="ghost" className="h-6 w-6 rounded-md hover:bg-muted" onClick={() => handleSaveEdit(f.id)}>
                                          <Check size={13} strokeWidth={2} />
                                        </Button>
                                        <Button size="icon" variant="ghost" className="h-6 w-6 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 text-red-500 hover:text-red-700" onClick={() => setEditingId(null)}>
                                          <X size={13} strokeWidth={2} className="text-red-500" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="flex gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                                        {(userRole === 'admin' || userRole === 'super_admin') && (
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                                            onClick={() => { setEditingId(f.id); setEditAmount(f.amount.toString()); }}
                                            title="Edit Rate"
                                          >
                                            <Pencil className="w-3 h-3" />
                                          </Button>
                                        )}
                                        {(userRole === 'admin' || userRole === 'super_admin') && (
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                            onClick={() => setDeleteConfirm({ open: true, id: f.id, loading: false })}
                                            title="Delete Component"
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
