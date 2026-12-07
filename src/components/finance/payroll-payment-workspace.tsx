'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { printHtmlDirectly } from '@/lib/print-utils';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { SCHOOL_INFO_COLUMNS, STAFF_COLUMNS, STAFF_SALARY_CONFIG_COLUMNS } from '@/lib/supabase/select-columns';
import { Loader2, Printer, User, Wallet, CheckCircle2, Download, AlertTriangle } from "lucide-react";
import { Badge } from '@/components/ui/badge';
import { csvRow } from '@/lib/csv';
import { generateIdempotencyKey } from '@/lib/payment/idempotency';
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import PrintSlip from '@/components/finance/PrintSlip';
import { generateSalarySlipHtml } from '@/lib/finance-receipt-template';
import type { SalarySlipData } from '@/types/finance';

export interface PayrollEmployee {
  id: string;
  name: string;
  designation?: string | null;
  role?: string | null;
  phone?: string | null;
}

interface SalaryConfigRecord {
  id: string;
  staff_id: string;
  basic_salary: number;
  allowances: Record<string, number> | null;
  deductions: Record<string, number> | null;
  effective_from: string;
  is_active: boolean;
  created_at: string;
}

interface SchoolHeaderInfo {
  name: string;
  address: string;
  phone: string;
  logo_url?: string;
  email?: string;
  established_year?: string | number;
  website?: string;
  principal_name?: string;
}

interface PaySalaryApiResponse {
  success?: boolean;
  error?: string;
  data?: {
    id?: string;
    slip_number: string;
  };
}

export interface PayrollPaymentWorkspaceProps {
  employeeType: 'teacher' | 'staff';
}

function toNumericRecord(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    result[k] = Number(v) || 0;
  }
  return result;
}

function sumNumericRecord(obj: Record<string, number> | null | undefined): number {
  if (!obj) return 0;
  return Object.values(obj).reduce((sum, val) => sum + Number(val || 0), 0);
}

export function PayrollPaymentWorkspace({ employeeType }: PayrollPaymentWorkspaceProps) {
  const isTeacher = employeeType === 'teacher';
  const entityLabel = isTeacher ? 'Teacher' : 'Staff Member';
  const apiEndpoint = isTeacher ? '/api/finance/salary/pay' : '/api/finance/staff-salary/pay';
  const configRoute = isTeacher ? '/finance/payroll?type=teacher&view=config' : '/finance/payroll?type=staff&view=config';
  const configTable = isTeacher ? 'staff_salary_config' : 'staff_salary_configs';
  const paymentTable = isTeacher ? 'salary_payments' : 'staff_salary_payments';

  const [staffList, setStaffList] = useState<PayrollEmployee[]>([]);
  const [configuredCount, setConfiguredCount] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [batchPaying, setBatchPaying] = useState(false);
  const [paidMap, setPaidMap] = useState<Record<string, { netSalary: number; method: string }>>({});
  const [salaryConfig, setSalaryConfig] = useState<SalaryConfigRecord | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [lastSlip, setLastSlip] = useState<SalarySlipData | null>(null);
  const [lastSalaryId, setLastSalaryId] = useState<string | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<SchoolHeaderInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const dhakaNow = useMemo(() => getDhakaYearMonth(), []);

  const [form, setForm] = useState({
    staff_id: '',
    month: dhakaNow.month.toString(),
    year: dhakaNow.year.toString(),
    payment_method: 'bank',
    note: ''
  });

  const supabase = useMemo(() => createClient(), []);

  const fetchInitialData = useCallback(async (isCancelled?: () => boolean) => {
    setLoadError(null);
    try {
      const staffQuery = isTeacher
        ? supabase.from('teachers').select('id, name, designation, phone').order('name')
        : supabase.from('staffs').select(STAFF_COLUMNS).order('name');

      const [empRes, schoolRes, configRes] = await Promise.all([
        staffQuery,
        supabase.from('school_info').select(SCHOOL_INFO_COLUMNS).maybeSingle(),
        supabase.from(configTable).select('staff_id').eq('is_active', true),
      ]);

      if (isCancelled?.()) return;
      let loadedStaff: PayrollEmployee[] = [];
      if (empRes.error) {
        const msg = empRes.error.message || `Failed to load ${entityLabel.toLowerCase()} directory`;
        setLoadError(msg);
        toast.error(msg);
      } else if (empRes.data) {
        loadedStaff = empRes.data as PayrollEmployee[];
        setStaffList(loadedStaff);
      }

      if (!configRes.error && configRes.data) {
        const empIdSet = new Set(loadedStaff.map((s) => s.id));
        const activeConfigured = new Set(
          (configRes.data as Array<{ staff_id: string }>)
            .map((c) => c.staff_id)
            .filter((id) => empIdSet.has(id))
        );
        setConfiguredCount(activeConfigured.size);
      } else {
        setConfiguredCount(0);
      }

      if (schoolRes.error) {
        toast.error(schoolRes.error.message || 'Failed to load institution info');
      } else if (schoolRes.data) {
        setSchoolInfo({
          name: schoolRes.data.name || INSTITUTION_DEFAULTS.name,
          address: schoolRes.data.address || INSTITUTION_DEFAULTS.address,
          phone: sanitizeInstitutionalPhone(schoolRes.data.phone),
          logo_url: schoolRes.data.logo_url || undefined,
          email: schoolRes.data.email || undefined,
          established_year: schoolRes.data.established_year || undefined,
          website: schoolRes.data.website || undefined,
          principal_name: schoolRes.data.principal_name || undefined,
        });
      }
    } catch (err: unknown) {
      if (isCancelled?.()) return;
      const msg = err instanceof Error ? err.message : `Failed to load ${entityLabel.toLowerCase()} directory`;
      setLoadError(msg);
      toast.error(msg);
    }
  }, [supabase, isTeacher, entityLabel, configTable]);

  useEffect(() => {
    let cancelled = false;
    void fetchInitialData(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchInitialData]);

  useEffect(() => {
    let cancelled = false;
    if (!form.staff_id) {
      setSalaryConfig(null);
      return;
    }
    const load = async () => {
      setLoadingConfig(true);
      const columns = isTeacher
        ? STAFF_SALARY_CONFIG_COLUMNS
        : 'id,staff_id,basic_salary,allowances,deductions,effective_from,is_active,created_at';

      const { data, error } = await supabase
        .from(configTable)
        .select(columns)
        .eq('staff_id', form.staff_id)
        .eq('is_active', true)
        .maybeSingle();

      if (cancelled) return;
      if (error) {
        toast.error(error.message || 'Failed to load salary configuration');
        setSalaryConfig(null);
      } else if (data) {
        const raw = data as {
          id: string;
          staff_id: string;
          basic_salary: number;
          allowances: unknown;
          deductions: unknown;
          effective_from: string;
          is_active: boolean | null;
          created_at: string | null;
        };
        setSalaryConfig({
          id: raw.id,
          staff_id: raw.staff_id,
          basic_salary: Number(raw.basic_salary) || 0,
          allowances: toNumericRecord(raw.allowances),
          deductions: toNumericRecord(raw.deductions),
          effective_from: raw.effective_from,
          is_active: Boolean(raw.is_active),
          created_at: raw.created_at || '',
        });
      } else {
        setSalaryConfig(null);
      }
      setLoadingConfig(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [supabase, form.staff_id, configTable, isTeacher]);

  const gross = salaryConfig ? salaryConfig.basic_salary + sumNumericRecord(salaryConfig.allowances) : 0;
  const deductions = salaryConfig ? sumNumericRecord(salaryConfig.deductions) : 0;
  const net = gross - deductions;

  const selectedStaff = staffList.find(s => s.id === form.staff_id);
  const selectedPaidInfo = form.staff_id ? paidMap[form.staff_id] : undefined;

  const refreshPaidStatus = useMemo(
    () => async (m: number, y: number) => {
      const { data, error } = await supabase
        .from(paymentTable)
        .select('staff_id, net_salary, payment_method')
        .eq('month', m)
        .eq('year', y);
      if (error) {
        toast.error(error.message || 'Failed to refresh payment status');
        return {};
      }
      const next: Record<string, { netSalary: number; method: string }> = {};
      for (const row of (data || []) as Array<{ staff_id: string; net_salary: number | null; payment_method: string | null }>) {
        next[row.staff_id] = {
          netSalary: Number(row.net_salary) || 0,
          method: row.payment_method || 'bank',
        };
      }
      setPaidMap(next);
      return next;
    },
    [supabase, paymentTable]
  );

  useEffect(() => {
    const m = parseInt(form.month, 10);
    const y = parseInt(form.year, 10);
    if (!Number.isFinite(m) || !Number.isFinite(y)) return;
    void refreshPaidStatus(m, y);
  }, [form.month, form.year, refreshPaidStatus]);

  const handleBatchPayUnpaid = async () => {
    if (batchPaying || staffList.length === 0) return;
    const m = parseInt(form.month, 10);
    const y = parseInt(form.year, 10);
    setBatchPaying(true);
    try {
      const currentPaid = await refreshPaidStatus(m, y);
      const { data: configs, error: configsError } = await supabase
        .from(configTable)
        .select('staff_id, basic_salary, allowances, deductions')
        .eq('is_active', true);

      if (configsError) {
        toast.error(configsError.message || 'Failed to load salary configurations');
        return;
      }

      const configuredIds = new Set(
        ((configs || []) as Array<{ staff_id: string }>).map(c => c.staff_id)
      );
      const staffIdSet = new Set(staffList.map(s => s.id));
      const activeTabConfiguredCount = Array.from(configuredIds).filter(id => staffIdSet.has(id)).length;
      setConfiguredCount(activeTabConfiguredCount);

      if (configuredIds.size === 0 || activeTabConfiguredCount === 0) {
        toast.info("No salary structures configured yet. Configure salaries in Salary Structure first.");
        return;
      }

      const targets = staffList.filter(s => !currentPaid[s.id] && configuredIds.has(s.id));
      if (targets.length === 0) {
        toast.info(`All configured ${entityLabel.toLowerCase()}s are already paid for ${getMonthName(m)} ${y}`);
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      let paidCount = 0;
      let failedCount = 0;

      for (const emp of targets) {
        try {
          const res = await fetch(apiEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': generateIdempotencyKey('payroll_batch'),
            },
            body: JSON.stringify({
              staff_id: emp.id,
              month: m,
              year: y,
              payment_method: form.payment_method,
              paid_by: userData?.user?.id,
              note: `Batch payroll (${getMonthName(m)} ${y})`,
            }),
          });
          let json: PaySalaryApiResponse = {};
          try {
            json = (await res.json()) as PaySalaryApiResponse;
          } catch {
            json = { success: false };
          }
          if (res.ok && json.success) {
            paidCount++;
          } else {
            failedCount++;
          }
        } catch {
          failedCount++;
        }
      }

      await refreshPaidStatus(m, y);
      if (failedCount === 0) {
        toast.success(`Batch paid ${paidCount} ${entityLabel.toLowerCase()}(s) for ${getMonthName(m)} ${y}`);
      } else {
        toast.warning(`Paid ${paidCount}, failed ${failedCount} for ${getMonthName(m)} ${y}`);
      }
    } finally {
      setBatchPaying(false);
    }
  };

  const handleExportBankCsv = async () => {
    const m = parseInt(form.month, 10);
    const y = parseInt(form.year, 10);
    const { data: configs, error: configsError } = await supabase
      .from(configTable)
      .select('staff_id, basic_salary, allowances, deductions')
      .eq('is_active', true);

    if (configsError) {
      toast.error(configsError.message || 'Failed to load salary configurations');
      return;
    }

    const netByStaff = new Map<string, number>();
    for (const c of (configs || []) as Array<{ staff_id: string; basic_salary: number; allowances: unknown; deductions: unknown }>) {
      const cfgGross = (Number(c.basic_salary) || 0) + sumNumericRecord(toNumericRecord(c.allowances));
      const cfgDed = sumNumericRecord(toNumericRecord(c.deductions));
      netByStaff.set(c.staff_id, Math.max(0, cfgGross - cfgDed));
    }

    const lines = [
      csvRow([
        'Employee Name',
        'Designation',
        'Phone',
        'Month',
        'Year',
        'Net Salary (BDT)',
        'Status',
        'Payment Method',
      ]),
    ];

    for (const s of staffList) {
      const paidInfo = paidMap[s.id];
      const netAmount = paidInfo ? paidInfo.netSalary : (netByStaff.get(s.id) ?? 0);
      lines.push(
        csvRow([
          s.name,
          s.designation || s.role || entityLabel,
          s.phone || '',
          getMonthName(m),
          String(y),
          String(netAmount),
          paidInfo ? 'Paid' : netByStaff.has(s.id) ? 'Unpaid' : 'Not Configured',
          paidInfo?.method || form.payment_method,
        ])
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payroll_${employeeType}_${y}_${String(m).padStart(2, '0')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Bank payroll CSV exported');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!form.staff_id) {
      toast.error(`Select a ${entityLabel.toLowerCase()}`);
      return;
    }
    if (!salaryConfig) {
      toast.error("No salary configuration found");
      return;
    }

    setSubmitting(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const res = await fetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staff_id: form.staff_id,
          month: parseInt(form.month, 10),
          year: parseInt(form.year, 10),
          payment_method: form.payment_method,
          paid_by: userData?.user?.id,
          note: form.note
        })
      });
      let data: PaySalaryApiResponse = {};
      try {
        data = (await res.json()) as PaySalaryApiResponse;
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && data.success && data.data) {
        toast.success("Salary paid successfully.");
        const slipData: SalarySlipData = {
          school: schoolInfo || {
            name: INSTITUTION_DEFAULTS.name,
            address: INSTITUTION_DEFAULTS.address,
            phone: '',
          },
          slip_number: data.data.slip_number,
          staff: {
            name: selectedStaff?.name || entityLabel,
            designation: selectedStaff?.designation || selectedStaff?.role || entityLabel,
            phone: selectedStaff?.phone || ''
          },
          month_name: getMonthName(parseInt(form.month, 10)),
          year: parseInt(form.year, 10),
          basic_salary: salaryConfig.basic_salary,
          allowances: Object.entries(salaryConfig.allowances || {}).map(([k, v]) => ({ label: k, amount: Number(v) })),
          deductions: Object.entries(salaryConfig.deductions || {}).map(([k, v]) => ({ label: k, amount: Number(v) })),
          gross_salary: gross,
          net_salary: net,
          payment_method: form.payment_method,
          payment_date: new Date().toISOString(),
          is_computer_generated: true
        };
        setLastSalaryId(data.data.id || null);
        setLastSlip(slipData);
        setForm(prev => ({ ...prev, note: '' }));
        void refreshPaidStatus(parseInt(form.month, 10), parseInt(form.year, 10));
      } else {
        toast.error(data.error || `Failed to pay salary (${res.status})`);
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintSlip = () => {
    if (!lastSlip) return;
    if (lastSalaryId) {
      void fetch('/api/finance/salary/slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ salary_id: lastSalaryId }),
      }).catch(() => {
        // Non-blocking audit persistence for is_printed
      });
    }
    const html = generateSalarySlipHtml(lastSlip, {
      school: lastSlip.school || schoolInfo || undefined
    });
    printHtmlDirectly(html);
  };

  if (lastSlip) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-12">
        <div className="bg-card border border-border rounded-lg p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
              <CheckCircle2 size={18} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-foreground tracking-tight">Salary Paid Successfully</h1>
              <p className="text-xs text-muted-foreground font-mono truncate">Slip #{lastSlip.slip_number}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
            <Button
              variant="outline"
              onClick={() => {
                setLastSlip(null);
                setLastSalaryId(null);
              }}
              className="min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border-border bg-background hover:bg-muted text-foreground font-medium shadow-none px-4 text-xs"
            >
              Pay Another
            </Button>
            <Button
              onClick={handlePrintSlip}
              className="min-h-[44px] sm:min-h-0 sm:h-9 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 font-medium shadow-none px-4 text-xs"
            >
              <Printer size={15} strokeWidth={2} className="mr-2" /> Print Payslip
            </Button>
          </div>
        </div>

        <PrintSlip data={lastSlip} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          {isTeacher ? "Teacher Salary Payment" : "Staff Salary Payment"}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleExportBankCsv()}
            disabled={staffList.length === 0}
            className="min-h-[44px] sm:min-h-0 sm:h-9 rounded-md border-border bg-background hover:bg-muted text-foreground font-medium shadow-none px-3 text-xs gap-1.5"
          >
            <Download size={14} strokeWidth={1.75} />
            Export Bank CSV
          </Button>
          <div className="flex flex-col items-end gap-0.5">
            <Button
              type="button"
              onClick={() => void handleBatchPayUnpaid()}
              disabled={batchPaying || staffList.length === 0 || configuredCount === 0}
              title={configuredCount === 0 ? "Configure at least one salary structure first" : undefined}
              className="min-h-[44px] sm:min-h-0 sm:h-9 rounded-md shadow-none px-3 text-xs gap-1.5"
            >
              {batchPaying ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} strokeWidth={1.75} />}
              {batchPaying ? 'Processing Batch...' : 'Batch Pay Unpaid'}
            </Button>
            {staffList.length > 0 && configuredCount === 0 && (
              <span className="text-[11px] text-text-muted">
                Configure at least one salary structure first
              </span>
            )}
          </div>
        </div>
      </div>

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
            onClick={() => {
              void fetchInitialData();
              const m = parseInt(form.month, 10);
              const y = parseInt(form.year, 10);
              if (Number.isFinite(m) && Number.isFinite(y)) {
                void refreshPaidStatus(m, y);
              }
            }}
            className="h-7 text-xs shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <Card className="rounded-lg border border-border shadow-xs bg-card">
            <CardHeader className="p-4 sm:p-5 border-b border-border/60">
              <CardTitle className="text-sm font-semibold tracking-tight text-foreground">
                Payment Details
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 sm:p-5">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor={`payroll-${employeeType}-staff`} className="text-xs font-semibold text-foreground/80">
                    {entityLabel} <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    name="staff_id"
                    value={form.staff_id}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, staff_id: val }))}
                  >
                    <SelectTrigger id={`payroll-${employeeType}-staff`} className="h-11 sm:h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring">
                      <SelectValue placeholder={`Select ${entityLabel.toLowerCase()}...`} />
                    </SelectTrigger>
                    <SelectContent>
                      {staffList.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-xs">
                          {s.name} {s.designation || s.role ? `(${s.designation || s.role})` : ''} {paidMap[s.id] ? '— Paid' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedPaidInfo && (
                    <div className="flex items-center gap-2 pt-1">
                      <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                        Paid ({formatTaka(selectedPaidInfo.netSalary)})
                      </Badge>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`payroll-${employeeType}-month`} className="text-xs font-semibold text-foreground/80">Month</Label>
                    <Select
                      name="month"
                      value={form.month}
                      onValueChange={(val) => setForm((prev) => ({ ...prev, month: val }))}
                    >
                      <SelectTrigger id={`payroll-${employeeType}-month`} className="h-11 sm:h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                          <SelectItem key={m} value={m.toString()} className="text-xs">
                            {getMonthName(m)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`payroll-${employeeType}-year`} className="text-xs font-semibold text-foreground/80">Year</Label>
                    <Input
                      id={`payroll-${employeeType}-year`}
                      name="year"
                      type="number"
                      value={form.year}
                      onChange={(e) => setForm((prev) => ({ ...prev, year: e.target.value }))}
                      className="h-11 sm:h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`payroll-${employeeType}-method`} className="text-xs font-semibold text-foreground/80">Payment Method</Label>
                  <Select
                    name="payment_method"
                    value={form.payment_method}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, payment_method: val }))}
                  >
                    <SelectTrigger id={`payroll-${employeeType}-method`} className="h-11 sm:h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bank" className="text-xs">Bank Transfer</SelectItem>
                      <SelectItem value="cash" className="text-xs">Cash</SelectItem>
                      <SelectItem value="mobile_banking" className="text-xs">Mobile Banking (bKash/Nagad)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`payroll-${employeeType}-note`} className="text-xs font-semibold text-foreground/80">Notes (Optional)</Label>
                  <Input
                    id={`payroll-${employeeType}-note`}
                    name="note"
                    placeholder="e.g. Paid via direct transfer"
                    value={form.note}
                    onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                    className="h-11 sm:h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting || !form.staff_id || !salaryConfig}
                  className="w-full min-h-[44px] sm:min-h-0 sm:h-10 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 font-medium shadow-none text-xs mt-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin mr-2" />
                      Processing Payment...
                    </>
                  ) : (
                    "Confirm & Pay Salary"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="rounded-lg border border-border shadow-xs bg-card lg:sticky lg:top-4">
            <CardHeader className="p-4 sm:p-5 border-b border-border/60">
              <CardTitle className="text-sm font-semibold tracking-tight text-foreground flex items-center gap-2">
                <Wallet className="h-4 w-4 text-primary" />
                Salary Breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              {loadingConfig ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 size={24} className="animate-spin text-primary" />
                  <span className="text-xs font-medium">Fetching salary configuration...</span>
                </div>
              ) : salaryConfig ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg border border-border/60">
                    <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                      <User size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{selectedStaff?.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{selectedStaff?.designation || selectedStaff?.role || entityLabel}</p>
                    </div>
                  </div>

                  {/* Compact Mobile Summary Tiles */}
                  <div className="grid grid-cols-3 gap-2 md:hidden">
                    <div className="rounded-md border border-border bg-muted/30 p-2.5">
                      <p className="text-[10px] font-semibold uppercase text-muted-foreground">Basic</p>
                      <p className="font-mono font-bold text-xs text-foreground tabular-nums mt-0.5">{formatTaka(salaryConfig.basic_salary)}</p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-2.5">
                      <p className="text-[10px] font-semibold uppercase text-muted-foreground">Gross</p>
                      <p className="font-mono font-bold text-xs text-foreground tabular-nums mt-0.5">{formatTaka(gross)}</p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-2.5">
                      <p className="text-[10px] font-semibold uppercase text-muted-foreground">Net</p>
                      <p className="font-mono font-bold text-xs text-primary tabular-nums mt-0.5">{formatTaka(net)}</p>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-muted-foreground">Basic Salary</span>
                      <span className="font-semibold text-foreground font-mono tabular-nums">{formatTaka(salaryConfig.basic_salary)}</span>
                    </div>

                    {salaryConfig.allowances && Object.keys(salaryConfig.allowances).length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-border/40">
                        <span className="text-[11px] font-semibold text-foreground/70 uppercase tracking-wider block">Allowances</span>
                        {Object.entries(salaryConfig.allowances).map(([k, v]) => (
                          <div key={k} className="flex justify-between items-center text-xs pl-2">
                            <span className="text-muted-foreground capitalize">{k}</span>
                            <span className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">+{formatTaka(Number(v))}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {salaryConfig.deductions && Object.keys(salaryConfig.deductions).length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-border/40">
                        <span className="text-[11px] font-semibold text-foreground/70 uppercase tracking-wider block">Deductions</span>
                        {Object.entries(salaryConfig.deductions).map(([k, v]) => (
                          <div key={k} className="flex justify-between items-center text-xs pl-2">
                            <span className="text-muted-foreground capitalize">{k}</span>
                            <span className="font-mono text-[var(--danger-text)] tabular-nums">-{formatTaka(Number(v))}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t-2 border-border/80 flex justify-between items-center">
                      <span className="text-xs font-bold text-foreground">Net Payable</span>
                      <span className="text-sm font-bold text-primary font-mono tabular-nums">{formatTaka(net)}</span>
                    </div>
                  </div>
                </div>
              ) : form.staff_id ? (
                <div className="py-8 text-center space-y-3">
                  <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center font-bold text-sm">
                    !
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-foreground">No Salary Configured</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 max-w-xs mx-auto">
                      {selectedStaff?.name} does not have an active salary structure.
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm" className="min-h-[44px] sm:min-h-0 sm:h-8 text-xs gap-1.5 mt-1">
                    <Link href={configRoute}>
                      Configure Salary
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="py-12 text-center text-muted-foreground">
                  <p className="text-xs">Select a {entityLabel.toLowerCase()} to preview the salary breakdown</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
