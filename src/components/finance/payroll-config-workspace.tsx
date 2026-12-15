'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { STAFF_COLUMNS, STAFF_SALARY_CONFIG_COLUMNS } from '@/lib/supabase/select-columns';
import { useUserRole } from "@/lib/hooks/use-user-role";
import { Loader2, Plus, Trash, CheckCircle2, AlertTriangle } from "lucide-react";
import { formatTaka } from '@/lib/finance-utils';
import { getDhakaDateString } from '@/lib/date-utils';
import { sortByEnglishName } from '@/lib/utils';
import type { PayrollEmployee } from './payroll-payment-workspace';

export interface SalaryComponentItem {
  name: string;
  amount: string;
}

export interface PayrollConfigWorkspaceProps {
  employeeType: 'teacher' | 'staff';
}

function toComponentList(raw: unknown): SalaryComponentItem[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([k, v]) => ({
    name: k,
    amount: String(v ?? '0'),
  }));
}

function getErrorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return undefined;
}

export function PayrollConfigWorkspace({ employeeType }: PayrollConfigWorkspaceProps) {
  const isTeacher = employeeType === 'teacher';
  const entityLabel = isTeacher ? 'Teacher' : 'Staff Member';
  const tableName = isTeacher ? 'staff_salary_config' : 'staff_salary_configs';

  const { role: userRole } = useUserRole();
  const [staffList, setStaffList] = useState<PayrollEmployee[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [basicSalary, setBasicSalary] = useState("0");
  const [allowances, setAllowances] = useState<SalaryComponentItem[]>([]);
  const [deductions, setDeductions] = useState<SalaryComponentItem[]>([]);

  const supabase = useMemo(() => createClient(), []);

  const fetchStaff = useCallback(async () => {
    setLoadError(null);
    const query = isTeacher
      ? supabase.from('teachers').select('id, name, designation, phone').order('name')
      : supabase.from('staffs').select(STAFF_COLUMNS).order('name');

    const { data, error } = await query;
    if (error) {
      const msg = error.message || `Failed to load ${entityLabel.toLowerCase()} list`;
      setLoadError(msg);
      toast.error(msg);
      return;
    }
    if (data) setStaffList(sortByEnglishName(data as PayrollEmployee[]));
  }, [supabase, isTeacher, entityLabel]);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedStaffId) return;
    const loadConfig = async () => {
      setLoadingConfig(true);
      setLoadError(null);
      const columns = isTeacher
        ? STAFF_SALARY_CONFIG_COLUMNS
        : 'id,staff_id,basic_salary,allowances,deductions,effective_from,is_active,created_at';

      const { data, error } = await supabase
        .from(tableName)
        .select(columns)
        .eq('staff_id', selectedStaffId)
        .eq('is_active', true)
        .maybeSingle();

      if (cancelled) return;
      if (error) {
        const msg = error.message || 'Failed to load salary configuration';
        setLoadError(msg);
        toast.error(msg);
        setLoadingConfig(false);
        return;
      }
      if (data) {
        const raw = data as {
          basic_salary?: number | null;
          allowances?: unknown;
          deductions?: unknown;
        };
        setBasicSalary(raw.basic_salary?.toString() || "0");
        setAllowances(toComponentList(raw.allowances));
        setDeductions(toComponentList(raw.deductions));
      } else {
        setBasicSalary("0");
        setAllowances([]);
        setDeductions([]);
      }
      setLoadingConfig(false);
    };
    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, [supabase, selectedStaffId, tableName, isTeacher]);

  const addComponent = (type: 'allowance' | 'deduction') => {
    if (type === 'allowance') setAllowances([...allowances, { name: '', amount: '0' }]);
    else setDeductions([...deductions, { name: '', amount: '0' }]);
  };

  const updateComponent = (type: 'allowance' | 'deduction', idx: number, field: 'name' | 'amount', value: string) => {
    const list = type === 'allowance' ? [...allowances] : [...deductions];
    list[idx] = { ...list[idx], [field]: value };
    if (type === 'allowance') setAllowances(list);
    else setDeductions(list);
  };

  const removeComponent = (type: 'allowance' | 'deduction', idx: number) => {
    if (type === 'allowance') setAllowances(allowances.filter((_, i) => i !== idx));
    else setDeductions(deductions.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaffId) {
      toast.error(`Select a ${entityLabel.toLowerCase()} first`);
      return;
    }
    setSubmitting(true);

    const allowObj = allowances.reduce((acc: Record<string, number>, curr) => {
      if (curr.name && curr.amount) acc[curr.name] = Number(curr.amount);
      return acc;
    }, {});

    const dedObj = deductions.reduce((acc: Record<string, number>, curr) => {
      if (curr.name && curr.amount) acc[curr.name] = Number(curr.amount);
      return acc;
    }, {});

    try {
      const { data: existing, error: existingError } = await supabase
        .from(tableName)
        .select('id')
        .eq('staff_id', selectedStaffId)
        .maybeSingle();

      if (existingError) throw existingError;

      const payload = {
        basic_salary: Number(basicSalary),
        allowances: allowObj,
        deductions: dedObj,
        effective_from: getDhakaDateString()
      };

      if (existing) {
        const { error } = await supabase.from(tableName).update(payload).eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from(tableName).insert({
          staff_id: selectedStaffId,
          ...payload,
        });
        if (error) throw error;
      }
      toast.success(`${entityLabel} Salary Configuration Saved!`);
    } catch (err: unknown) {
      if (getErrorCode(err) === '23503') {
        toast.error("Database foreign key constraint prevented saving this salary configuration.");
      } else {
        toast.error(err instanceof Error ? err.message : "Failed to save configuration");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const totalAllowances = allowances.reduce((sum, a) => sum + Number(a.amount || 0), 0);
  const gross = Number(basicSalary) + totalAllowances;
  const totalDed = deductions.reduce((sum, d) => sum + Number(d.amount || 0), 0);
  const net = gross - totalDed;

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold tracking-tight text-foreground">
        {isTeacher ? "Teacher Salary Configuration" : "Staff Salary Configuration"}
      </h2>

      {loadError && (
        <div className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5 flex items-center justify-between gap-3 text-xs text-[var(--danger-text)]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchStaff()}
            className="h-7 shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8 border border-border overflow-hidden">
          <CardHeader className="bg-surface-sunken border-b border-border">
            <CardTitle className="text-lg font-semibold text-foreground">
              {isTeacher ? "Teacher Configuration" : "Staff Configuration"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div className="space-y-2">
                <Label>{entityLabel}</Label>
                <Select value={selectedStaffId} onValueChange={setSelectedStaffId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={`Select ${entityLabel.toLowerCase()}...`} />
                  </SelectTrigger>
                  <SelectContent>
                    {staffList.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} {s.designation || s.role ? `(${s.designation || s.role})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedStaffId && (
                <>
                  <div className="space-y-2">
                    <Label>Basic Salary (Monthly, BDT)</Label>
                    <Input
                      type="number"
                      value={basicSalary}
                      onChange={(e) => setBasicSalary(e.target.value)}
                      className="font-mono"
                      required
                    />
                  </div>

                  {/* Allowances */}
                  <div className="space-y-3 pt-4 border-t border-border">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <Label className="text-sm sm:text-base font-semibold">Allowances (House Rent, Medical, etc.)</Label>
                      <Button type="button" variant="outline" size="sm" className="min-h-[44px] sm:min-h-0" onClick={() => addComponent('allowance')}>
                        <Plus className="w-4 h-4 mr-1" /> Add Allowance
                      </Button>
                    </div>

                    {allowances.map((item, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 sm:items-center p-3 sm:p-0 rounded-lg sm:rounded-none border sm:border-0 border-border bg-surface-sunken sm:bg-transparent">
                        <Input
                          placeholder="Allowance Name (e.g. Medical)"
                          value={item.name}
                          onChange={(e) => updateComponent('allowance', idx, 'name', e.target.value)}
                          className="flex-1"
                        />
                        <div className="flex gap-2 items-center sm:w-44">
                          <Input
                            type="number"
                            placeholder="Amount (BDT)"
                            value={item.amount}
                            onChange={(e) => updateComponent('allowance', idx, 'amount', e.target.value)}
                            className="font-mono flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9 shrink-0"
                            onClick={() => removeComponent('allowance', idx)}
                            aria-label="Remove allowance"
                          >
                            <Trash className="w-4 h-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Deductions */}
                  <div className="space-y-3 pt-4 border-t border-border">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <Label className="text-sm sm:text-base font-semibold">Deductions (Provident Fund, Tax, etc.)</Label>
                      <Button type="button" variant="outline" size="sm" className="min-h-[44px] sm:min-h-0" onClick={() => addComponent('deduction')}>
                        <Plus className="w-4 h-4 mr-1" /> Add Deduction
                      </Button>
                    </div>

                    {deductions.map((item, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 sm:items-center p-3 sm:p-0 rounded-lg sm:rounded-none border sm:border-0 border-border bg-surface-sunken sm:bg-transparent">
                        <Input
                          placeholder="Deduction Name (e.g. Tax)"
                          value={item.name}
                          onChange={(e) => updateComponent('deduction', idx, 'name', e.target.value)}
                          className="flex-1"
                        />
                        <div className="flex gap-2 items-center sm:w-44">
                          <Input
                            type="number"
                            placeholder="Amount (BDT)"
                            value={item.amount}
                            onChange={(e) => updateComponent('deduction', idx, 'amount', e.target.value)}
                            className="font-mono flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9 shrink-0"
                            onClick={() => removeComponent('deduction', idx)}
                            aria-label="Remove deduction"
                          >
                            <Trash className="w-4 h-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {['super_admin', 'admin', 'accountant'].includes(userRole || '') && (
                    <Button type="submit" disabled={submitting || loadingConfig} className="w-full min-h-[44px] sm:min-h-0">
                      {submitting || loadingConfig ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                      {submitting ? "Saving..." : loadingConfig ? "Loading..." : "Save Configuration"}
                    </Button>
                  )}
                </>
              )}
            </form>
          </CardContent>
        </Card>

        {/* Live Preview */}
        <Card className="lg:col-span-4 h-fit border border-border overflow-hidden">
          <CardHeader className="bg-surface-sunken border-b border-border">
            <CardTitle className="text-lg font-semibold text-foreground">Monthly Estimate</CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 space-y-4">
            <div className="flex justify-between items-center gap-3 text-sm">
              <span className="text-muted-foreground shrink-0">Basic:</span>
              <span className="font-mono font-semibold tabular-nums shrink-0 text-right">{formatTaka(basicSalary)}</span>
            </div>
            <div className="flex justify-between items-center gap-3 text-sm text-[var(--success-text)]">
              <span className="shrink-0">Total Allowances:</span>
              <span className="font-mono font-semibold tabular-nums shrink-0 text-right">+{formatTaka(totalAllowances)}</span>
            </div>
            <div className="flex justify-between items-center gap-3 text-sm text-[var(--danger-text)]">
              <span className="shrink-0">Total Deductions:</span>
              <span className="font-mono font-semibold tabular-nums shrink-0 text-right">-{formatTaka(totalDed)}</span>
            </div>
            <div className="border-t border-border pt-4 flex justify-between items-center gap-3 text-base font-semibold text-primary">
              <span className="shrink-0">Net Salary:</span>
              <span className="font-mono tabular-nums shrink-0 text-right">{formatTaka(net)}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
