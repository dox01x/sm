'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { STAFF_COLUMNS, STAFF_SALARY_CONFIG_COLUMNS } from '@/lib/supabase/select-columns';
import { useUserRole } from '@/lib/hooks/use-user-role';
import { AlertTriangle, CheckCircle2, Loader2, Plus, Trash2, Wallet } from 'lucide-react';
import { formatTaka } from '@/lib/finance-utils';
import { formatDhakaDate, getDhakaDateString } from '@/lib/date-utils';
import { sortByEnglishName } from '@/lib/utils';
import {
  computeSalaryTotals,
  type PayrollComponentRow,
  validateSalaryStructureInput,
} from '@/lib/finance/payroll-helpers';
import type { PayrollEmployee } from './payroll-payment-workspace';

export interface PayrollConfigWorkspaceProps {
  employeeType: 'teacher' | 'staff';
  initialStaffId?: string;
}

function createRowId(counterRef: React.MutableRefObject<number>): string {
  counterRef.current += 1;
  return `comp-${counterRef.current}`;
}

function toComponentRows(
  raw: unknown,
  counterRef: React.MutableRefObject<number>
): PayrollComponentRow[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw as Record<string, unknown>).map(([k, v]) => ({
    id: createRowId(counterRef),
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

export function PayrollConfigWorkspace({
  employeeType,
  initialStaffId,
}: PayrollConfigWorkspaceProps) {
  const isTeacher = employeeType === 'teacher';
  const entityLabel = isTeacher ? 'Teacher' : 'Staff member';
  const entityPlural = isTeacher ? 'teachers' : 'staff members';
  const tableName = isTeacher ? 'staff_salary_config' : 'staff_salary_configs';

  const rowCounterRef = useRef(0);
  const { role: userRole, loading: roleLoading } = useUserRole();
  const [staffList, setStaffList] = useState<PayrollEmployee[]>([]);
  const [configuredIds, setConfiguredIds] = useState<Set<string>>(() => new Set());
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [selectedStaffId, setSelectedStaffId] = useState(initialStaffId || '');
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [basicSalary, setBasicSalary] = useState('0');
  const [allowances, setAllowances] = useState<PayrollComponentRow[]>([]);
  const [deductions, setDeductions] = useState<PayrollComponentRow[]>([]);
  const [effectiveFrom, setEffectiveFrom] = useState<string | null>(null);

  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    if (initialStaffId) {
      setSelectedStaffId(initialStaffId);
    }
  }, [initialStaffId]);

  const fetchStaff = useCallback(async () => {
    setLoadingStaff(true);
    setLoadError(null);
    try {
      const staffQuery = isTeacher
        ? supabase.from('teachers').select('id, name, designation, phone').order('name')
        : supabase.from('staffs').select(STAFF_COLUMNS).order('name');

      const [empRes, cfgRes] = await Promise.all([
        staffQuery,
        supabase.from(tableName).select('staff_id').eq('is_active', true),
      ]);

      if (empRes.error) {
        const msg = empRes.error.message || `Failed to load ${entityPlural}`;
        setLoadError(msg);
        toast.error(msg);
        return;
      }
      if (empRes.data) {
        const sorted = sortByEnglishName(empRes.data as PayrollEmployee[]);
        setStaffList(sorted);
        if (!cfgRes.error && cfgRes.data) {
          const validIds = new Set(sorted.map((s) => s.id));
          setConfiguredIds(
            new Set(
              (cfgRes.data as Array<{ staff_id: string }>)
                .map((c) => c.staff_id)
                .filter((id) => validIds.has(id))
            )
          );
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : `Failed to load ${entityPlural}`;
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoadingStaff(false);
    }
  }, [supabase, isTeacher, entityPlural, tableName]);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedStaffId) {
      setBasicSalary('0');
      setAllowances([]);
      setDeductions([]);
      setEffectiveFrom(null);
      setLoadingConfig(false);
      return;
    }

    const loadConfig = async () => {
      setLoadingConfig(true);
      setLoadError(null);
      try {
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
          return;
        }
        if (data) {
          const raw = data as {
            basic_salary?: number | null;
            allowances?: unknown;
            deductions?: unknown;
            effective_from?: string | null;
          };
          setBasicSalary(raw.basic_salary != null ? String(raw.basic_salary) : '0');
          setAllowances(toComponentRows(raw.allowances, rowCounterRef));
          setDeductions(toComponentRows(raw.deductions, rowCounterRef));
          setEffectiveFrom(raw.effective_from || null);
        } else {
          setBasicSalary('0');
          setAllowances([]);
          setDeductions([]);
          setEffectiveFrom(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to load salary configuration';
          setLoadError(msg);
          toast.error(msg);
        }
      } finally {
        if (!cancelled) {
          setLoadingConfig(false);
        }
      }
    };

    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, [supabase, selectedStaffId, tableName, isTeacher]);

  const addComponent = (type: 'allowance' | 'deduction') => {
    const newRow: PayrollComponentRow = {
      id: createRowId(rowCounterRef),
      name: '',
      amount: '',
    };
    if (type === 'allowance') {
      setAllowances((prev) => [...prev, newRow]);
    } else {
      setDeductions((prev) => [...prev, newRow]);
    }
  };

  const updateComponent = (
    type: 'allowance' | 'deduction',
    id: string,
    field: 'name' | 'amount',
    value: string
  ) => {
    const updater = (prev: PayrollComponentRow[]) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row));
    if (type === 'allowance') setAllowances(updater);
    else setDeductions(updater);
  };

  const removeComponent = (type: 'allowance' | 'deduction', id: string) => {
    const updater = (prev: PayrollComponentRow[]) => prev.filter((row) => row.id !== id);
    if (type === 'allowance') setAllowances(updater);
    else setDeductions(updater);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || loadingConfig) return;
    if (!selectedStaffId) {
      toast.error(`Select a ${entityLabel.toLowerCase()} first`);
      return;
    }

    const validated = validateSalaryStructureInput(basicSalary, allowances, deductions);
    if (!validated.ok) {
      toast.error(validated.error);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        staff_id: selectedStaffId,
        basic_salary: validated.basicSalary,
        allowances: validated.allowances,
        deductions: validated.deductions,
        effective_from: getDhakaDateString(),
        is_active: true,
      };

      const { error } = await supabase
        .from(tableName)
        .upsert(payload, { onConflict: 'staff_id' });
      if (error) throw error;

      setConfiguredIds((prev) => new Set(prev).add(selectedStaffId));
      setBasicSalary(String(validated.basicSalary));
      setAllowances(toComponentRows(validated.allowances, rowCounterRef));
      setDeductions(toComponentRows(validated.deductions, rowCounterRef));
      setEffectiveFrom(payload.effective_from);
      toast.success(`${entityLabel} salary structure saved`);
    } catch (err: unknown) {
      if (getErrorCode(err) === '23503') {
        toast.error('Could not save salary structure due to a linked record error');
      } else {
        toast.error(err instanceof Error ? err.message : 'Could not save salary structure');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const totals = useMemo(
    () => computeSalaryTotals(basicSalary, allowances, deductions),
    [basicSalary, allowances, deductions]
  );

  const canSave = roleLoading || ['super_admin', 'admin', 'accountant'].includes(userRole || '');
  const selectedStaff = useMemo(
    () => staffList.find((s) => s.id === selectedStaffId),
    [staffList, selectedStaffId]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-0.5">
        <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
          {isTeacher ? 'Teacher salary structure' : 'Staff salary structure'}
        </h2>
        {!loadingStaff && staffList.length > 0 && (
          <p className="text-xs text-text-secondary tabular-nums">
            {configuredIds.size} of {staffList.length} configured
          </p>
        )}
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5 flex items-center justify-between gap-3 text-xs text-[var(--danger-text)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void fetchStaff()}
            className="shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {!loadingStaff && !loadError && staffList.length === 0 && (
        <div className="rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-text-secondary">
            No {entityPlural} found yet. Add {entityPlural} before configuring salary structures.
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link href={isTeacher ? '/teachers' : '/administration/staff'}>
              Manage {entityPlural}
            </Link>
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-8">
          <CardHeader className="p-5 sm:p-6 border-b border-border">
            <CardTitle className="text-base font-semibold text-foreground">
              {isTeacher ? 'Teacher configuration' : 'Staff configuration'}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 sm:p-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div className="space-y-1.5">
                <Label htmlFor={`payroll-config-${employeeType}-staff`}>
                  {entityLabel} <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={selectedStaffId}
                  onValueChange={setSelectedStaffId}
                  disabled={loadingStaff}
                >
                  <SelectTrigger
                    id={`payroll-config-${employeeType}-staff`}
                    className="w-full"
                  >
                    <SelectValue
                      placeholder={
                        loadingStaff
                          ? `Loading ${entityPlural}...`
                          : `Select ${entityLabel.toLowerCase()}`
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {staffList.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                        {s.designation || s.role ? ` (${s.designation || s.role})` : ''}
                        {configuredIds.has(s.id) ? ' — Configured' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedStaffId && loadingConfig ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-text-secondary">
                  <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
                  <span className="text-xs font-medium">Loading salary structure...</span>
                </div>
              ) : selectedStaffId ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor={`payroll-config-${employeeType}-basic`}>
                      Basic salary (monthly, BDT) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id={`payroll-config-${employeeType}-basic`}
                      type="number"
                      min={0}
                      step="any"
                      value={basicSalary}
                      onChange={(e) => setBasicSalary(e.target.value)}
                      className="tabular-nums"
                      required
                    />
                  </div>

                  {/* Allowances */}
                  <fieldset className="space-y-3 pt-4 border-t border-border">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <legend className="text-sm font-semibold text-foreground">
                        Allowances (house rent, medical, conveyance)
                      </legend>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addComponent('allowance')}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        Add allowance
                      </Button>
                    </div>

                    {allowances.length === 0 ? (
                      <p className="text-xs text-text-secondary">
                        No allowances added. Click Add allowance to include monthly benefits.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {allowances.map((item, idx) => (
                          <div
                            key={item.id}
                            className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 sm:items-center p-3 sm:p-0 rounded-xl sm:rounded-none border sm:border-0 border-border bg-background/60 sm:bg-transparent"
                          >
                            <Input
                              aria-label={`Allowance ${idx + 1} name`}
                              placeholder="Allowance name (e.g. Medical)"
                              value={item.name}
                              onChange={(e) =>
                                updateComponent('allowance', item.id, 'name', e.target.value)
                              }
                              className="flex-1"
                            />
                            <div className="flex gap-2 items-center sm:w-48">
                              <Input
                                aria-label={`Allowance ${idx + 1} amount in BDT`}
                                type="number"
                                min={0}
                                step="any"
                                placeholder="Amount (BDT)"
                                value={item.amount}
                                onChange={(e) =>
                                  updateComponent('allowance', item.id, 'amount', e.target.value)
                                }
                                className="tabular-nums flex-1"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="shrink-0 text-text-secondary hover:text-[var(--danger-text)]"
                                onClick={() => removeComponent('allowance', item.id)}
                                aria-label={`Remove allowance ${item.name || idx + 1}`}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </fieldset>

                  {/* Deductions */}
                  <fieldset className="space-y-3 pt-4 border-t border-border">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <legend className="text-sm font-semibold text-foreground">
                        Deductions (provident fund, tax, advance)
                      </legend>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addComponent('deduction')}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        Add deduction
                      </Button>
                    </div>

                    {deductions.length === 0 ? (
                      <p className="text-xs text-text-secondary">
                        No deductions added.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {deductions.map((item, idx) => (
                          <div
                            key={item.id}
                            className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 sm:items-center p-3 sm:p-0 rounded-xl sm:rounded-none border sm:border-0 border-border bg-background/60 sm:bg-transparent"
                          >
                            <Input
                              aria-label={`Deduction ${idx + 1} name`}
                              placeholder="Deduction name (e.g. Provident fund)"
                              value={item.name}
                              onChange={(e) =>
                                updateComponent('deduction', item.id, 'name', e.target.value)
                              }
                              className="flex-1"
                            />
                            <div className="flex gap-2 items-center sm:w-48">
                              <Input
                                aria-label={`Deduction ${idx + 1} amount in BDT`}
                                type="number"
                                min={0}
                                step="any"
                                placeholder="Amount (BDT)"
                                value={item.amount}
                                onChange={(e) =>
                                  updateComponent('deduction', item.id, 'amount', e.target.value)
                                }
                                className="tabular-nums flex-1"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="shrink-0 text-text-secondary hover:text-[var(--danger-text)]"
                                onClick={() => removeComponent('deduction', item.id)}
                                aria-label={`Remove deduction ${item.name || idx + 1}`}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </fieldset>

                  {canSave && (
                    <Button
                      type="submit"
                      disabled={submitting || loadingConfig || roleLoading}
                      className="w-full"
                    >
                      {submitting || roleLoading ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      )}
                      {submitting ? 'Saving...' : 'Save configuration'}
                    </Button>
                  )}
                </>
              ) : null}
            </form>
          </CardContent>
        </Card>

        {/* Live Estimate */}
        <Card className="lg:col-span-4 lg:sticky lg:top-4">
          <CardHeader className="p-5 sm:p-6 border-b border-border">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <Wallet className="size-4 text-primary" aria-hidden="true" />
              Monthly estimate
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 sm:p-6">
            {!selectedStaffId ? (
              <div className="py-10 text-center text-text-secondary">
                <p className="text-sm">
                  Select a {entityLabel.toLowerCase()} to calculate the monthly estimate
                </p>
              </div>
            ) : loadingConfig ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-text-secondary">
                <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
                <span className="text-xs font-medium">Calculating...</span>
              </div>
            ) : (
              <div className="space-y-3.5">
                {selectedStaff && (
                  <div className="pb-3 border-b border-border space-y-0.5">
                    <p className="text-sm font-semibold text-foreground truncate">
                      {selectedStaff.name}
                    </p>
                    <p className="text-xs text-text-secondary truncate">
                      {selectedStaff.designation || selectedStaff.role || entityLabel}
                    </p>
                    {effectiveFrom && (
                      <p className="text-xs text-text-muted tabular-nums">
                        Effective from {formatDhakaDate(effectiveFrom)}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-between items-center gap-3 text-sm">
                  <span className="text-text-secondary shrink-0">Basic salary</span>
                  <span className="font-medium text-foreground tabular-nums shrink-0 text-right">
                    {formatTaka(totals.basic)}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-3 text-sm text-[var(--success-text)]">
                  <span className="shrink-0">Total allowances</span>
                  <span className="font-medium tabular-nums shrink-0 text-right">
                    +{formatTaka(totals.totalAllowances)}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-3 text-sm text-[var(--danger-text)]">
                  <span className="shrink-0">Total deductions</span>
                  <span className="font-medium tabular-nums shrink-0 text-right">
                    -{formatTaka(totals.totalDeductions)}
                  </span>
                </div>

                <div className="border-t border-border pt-3.5 flex justify-between items-center gap-3">
                  <span className="text-sm font-semibold text-foreground shrink-0">Net payable</span>
                  <span
                    className={`text-base font-semibold tabular-nums shrink-0 text-right ${
                      totals.net <= 0 ? 'text-[var(--danger-text)]' : 'text-primary'
                    }`}
                  >
                    {formatTaka(totals.net)}
                  </span>
                </div>

                {totals.net <= 0 && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 flex items-start gap-2 text-xs text-[var(--danger-text)]"
                  >
                    <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Net payable salary must be greater than BDT 0 to save.</span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
