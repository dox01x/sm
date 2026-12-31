'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { printHtml, printHtmlDirectly } from '@/lib/print-utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { getCachedAccountantName } from '@/lib/cache/master-data-cache';
import { SCHOOL_INFO_COLUMNS, STAFF_COLUMNS, STAFF_SALARY_CONFIG_COLUMNS } from '@/lib/supabase/select-columns';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  ReceiptText,
  Settings2,
  User,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { csvRow } from '@/lib/csv';
import { generateIdempotencyKey } from '@/lib/payment/idempotency';
import { formatTaka, getMonthName, isPaymentVoid, roundCurrency } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { sanitizeInstitutionalPhone, sortByEnglishName } from '@/lib/utils';
import {
  computeSalaryTotals,
  isValidPayrollMonth,
  isValidPayrollYear,
  PAYROLL_YEAR_MAX,
  PAYROLL_YEAR_MIN,
  toNumericRecord,
} from '@/lib/finance/payroll-helpers';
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

interface PayrollVoucherRow {
  id: string;
  staffId: string;
  slipNumber: string;
  netSalary: number;
  method: string;
  paymentDate: string | null;
  status: 'paid' | 'cancelled';
  cancelReason: string | null;
  cancelledAt: string | null;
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
  accountant_name?: string;
}

interface PaySalaryApiResponse {
  success?: boolean;
  error?: string;
  data?: {
    id?: string;
    slip_number: string;
    basic_salary?: number;
    gross_salary?: number;
    net_salary?: number;
    payment_date?: string;
  };
}

interface SlipApiResponse {
  success?: boolean;
  error?: string;
  data?: SalarySlipData;
}

interface CancelSalaryApiResponse {
  success?: boolean;
  error?: string;
  data?: {
    slip_number?: string;
    reversed_amount?: number;
    status?: string;
  };
}

interface BatchPlan {
  targets: Array<{ employee: PayrollEmployee; netSalary: number }>;
  totalNet: number;
  invalidNetCount: number;
  month: number;
  year: number;
}

interface VoidTarget {
  id: string;
  slipNumber: string;
  employeeName: string;
  netSalary: number;
  monthLabel: string;
}

export interface PayrollPaymentWorkspaceProps {
  employeeType: 'teacher' | 'staff';
  onConfigureSalary?: (staffId?: string) => void;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank: 'Bank transfer',
  cash: 'Cash',
  mobile_banking: 'Mobile banking (bKash/Nagad)',
  bkash: 'bKash',
  nagad: 'Nagad',
};

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  });
}

export function PayrollPaymentWorkspace({
  employeeType,
  onConfigureSalary,
}: PayrollPaymentWorkspaceProps) {
  const isTeacher = employeeType === 'teacher';
  const entityLabel = isTeacher ? 'Teacher' : 'Staff member';
  const entityPlural = isTeacher ? 'teachers' : 'staff members';
  const apiEndpoint = isTeacher ? '/api/finance/salary/pay' : '/api/finance/staff-salary/pay';
  const configTable = isTeacher ? 'staff_salary_config' : 'staff_salary_configs';
  const paymentTable = isTeacher ? 'salary_payments' : 'staff_salary_payments';

  const paidReqIdRef = useRef(0);
  const [staffList, setStaffList] = useState<PayrollEmployee[]>([]);
  const [configuredIds, setConfiguredIds] = useState<Set<string>>(() => new Set());
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingVouchers, setLoadingVouchers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preparingBatch, setPreparingBatch] = useState(false);
  const [batchPaying, setBatchPaying] = useState(false);
  const [batchPlan, setBatchPlan] = useState<BatchPlan | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [vouchers, setVouchers] = useState<PayrollVoucherRow[]>([]);
  const [voidTarget, setVoidTarget] = useState<VoidTarget | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);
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
    note: '',
  });

  const supabase = useMemo(() => createClient(), []);

  const parsedMonth = parseInt(form.month, 10);
  const parsedYear = parseInt(form.year, 10);
  const isPeriodValid = isValidPayrollMonth(parsedMonth) && isValidPayrollYear(parsedYear);

  const staffById = useMemo(() => {
    const map = new Map<string, PayrollEmployee>();
    for (const s of staffList) map.set(s.id, s);
    return map;
  }, [staffList]);

  // Active (non-cancelled) payment lookup per employee for the selected month/year
  const paidMap = useMemo(() => {
    const map: Record<string, PayrollVoucherRow> = {};
    for (const v of vouchers) {
      if (v.status !== 'cancelled') {
        map[v.staffId] = v;
      }
    }
    return map;
  }, [vouchers]);

  const fetchInitialData = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoadingInitial(true);
      setLoadError(null);
      try {
        const staffQuery = isTeacher
          ? supabase.from('teachers').select('id, name, designation, phone').order('name')
          : supabase.from('staffs').select(STAFF_COLUMNS).order('name');

        const [empRes, schoolRes, configRes, accountantName] = await Promise.all([
          staffQuery,
          supabase.from('school_info').select(SCHOOL_INFO_COLUMNS).maybeSingle(),
          supabase.from(configTable).select('staff_id').eq('is_active', true),
          getCachedAccountantName(),
        ]);

        if (isCancelled?.()) return;
        let loadedStaff: PayrollEmployee[] = [];
        if (empRes.error) {
          const msg = empRes.error.message || `Failed to load ${entityPlural}`;
          setLoadError(msg);
          toast.error(msg);
        } else if (empRes.data) {
          loadedStaff = sortByEnglishName(empRes.data as PayrollEmployee[]);
          setStaffList(loadedStaff);
        }

        if (!configRes.error && configRes.data) {
          const empIdSet = new Set(loadedStaff.map((s) => s.id));
          const activeConfigured = new Set(
            (configRes.data as Array<{ staff_id: string }>)
              .map((c) => c.staff_id)
              .filter((id) => empIdSet.has(id))
          );
          setConfiguredIds(activeConfigured);
        } else {
          setConfiguredIds(new Set());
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
            accountant_name: accountantName || undefined,
          });
        }
      } catch (err: unknown) {
        if (isCancelled?.()) return;
        const msg = err instanceof Error ? err.message : `Failed to load ${entityPlural}`;
        setLoadError(msg);
        toast.error(msg);
      } finally {
        if (!isCancelled?.()) {
          setLoadingInitial(false);
        }
      }
    },
    [supabase, isTeacher, entityPlural, configTable]
  );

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
      setLoadingConfig(false);
      return;
    }

    const load = async () => {
      setLoadingConfig(true);
      try {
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
          toast.error(error.message || 'Could not load salary details');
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
            basic_salary: roundCurrency(Number(raw.basic_salary) || 0),
            allowances: toNumericRecord(raw.allowances),
            deductions: toNumericRecord(raw.deductions),
            effective_from: raw.effective_from,
            is_active: Boolean(raw.is_active),
            created_at: raw.created_at || '',
          });
        } else {
          setSalaryConfig(null);
        }
      } catch {
        if (!cancelled) {
          toast.error('Could not load salary details');
          setSalaryConfig(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingConfig(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [supabase, form.staff_id, configTable, isTeacher]);

  const totals = useMemo(() => {
    if (!salaryConfig) {
      return { basic: 0, totalAllowances: 0, gross: 0, totalDeductions: 0, net: 0 };
    }
    return computeSalaryTotals(
      salaryConfig.basic_salary,
      salaryConfig.allowances,
      salaryConfig.deductions
    );
  }, [salaryConfig]);

  const selectedStaff = form.staff_id ? staffById.get(form.staff_id) : undefined;
  const selectedPaidInfo = form.staff_id ? paidMap[form.staff_id] : undefined;
  const configuredCount = configuredIds.size;

  const activeVouchers = useMemo(
    () => vouchers.filter((v) => v.status !== 'cancelled'),
    [vouchers]
  );
  const cancelledVouchersCount = vouchers.length - activeVouchers.length;
  const totalDisbursedMonth = useMemo(
    () => roundCurrency(activeVouchers.reduce((sum, v) => sum + v.netSalary, 0)),
    [activeVouchers]
  );

  const paidInDirectoryCount = useMemo(() => {
    return Object.keys(paidMap).filter((id) => staffById.has(id)).length;
  }, [paidMap, staffById]);

  const refreshPaidStatus = useCallback(
    async (m: number, y: number): Promise<Record<string, PayrollVoucherRow>> => {
      if (!isValidPayrollMonth(m) || !isValidPayrollYear(y)) {
        return {};
      }
      const reqId = ++paidReqIdRef.current;
      setLoadingVouchers(true);
      try {
        const { data, error } = await supabase
          .from(paymentTable)
          .select(
            'id, staff_id, slip_number, net_salary, payment_method, payment_date, status, cancel_reason, cancelled_at'
          )
          .eq('month', m)
          .eq('year', y)
          .order('payment_date', { ascending: false });

        if (reqId !== paidReqIdRef.current) return {};
        if (error) {
          toast.error(error.message || 'Failed to refresh payment status');
          return {};
        }

        const rows: PayrollVoucherRow[] = ((data || []) as Array<{
          id: string;
          staff_id: string;
          slip_number: string | null;
          net_salary: number | null;
          payment_method: string | null;
          payment_date: string | null;
          status?: string | null;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
        }>).map((row) => ({
          id: row.id,
          staffId: row.staff_id,
          slipNumber: row.slip_number || '',
          netSalary: roundCurrency(Number(row.net_salary) || 0),
          method: row.payment_method || 'bank',
          paymentDate: row.payment_date || null,
          status: isPaymentVoid(row) ? 'cancelled' : 'paid',
          cancelReason: row.cancel_reason || null,
          cancelledAt: row.cancelled_at || null,
        }));

        setVouchers(rows);

        const activeMap: Record<string, PayrollVoucherRow> = {};
        for (const v of rows) {
          if (v.status !== 'cancelled') {
            activeMap[v.staffId] = v;
          }
        }
        return activeMap;
      } finally {
        if (reqId === paidReqIdRef.current) {
          setLoadingVouchers(false);
        }
      }
    },
    [supabase, paymentTable]
  );

  useEffect(() => {
    if (!isPeriodValid) {
      setVouchers([]);
      return;
    }
    void refreshPaidStatus(parsedMonth, parsedYear);
  }, [parsedMonth, parsedYear, isPeriodValid, refreshPaidStatus]);

  const handlePrepareBatchPay = async () => {
    if (preparingBatch || batchPaying || staffList.length === 0) return;
    if (!isPeriodValid) {
      toast.error(`Enter a valid year between ${PAYROLL_YEAR_MIN} and ${PAYROLL_YEAR_MAX}`);
      return;
    }

    setPreparingBatch(true);
    try {
      const currentPaid = await refreshPaidStatus(parsedMonth, parsedYear);
      const { data: configs, error: configsError } = await supabase
        .from(configTable)
        .select('staff_id, basic_salary, allowances, deductions')
        .eq('is_active', true);

      if (configsError) {
        toast.error(configsError.message || 'Could not load salary configurations');
        return;
      }

      const configNetMap = new Map<string, number>();
      const activeConfigIds = new Set<string>();

      for (const c of (configs || []) as Array<{
        staff_id: string;
        basic_salary: number;
        allowances: unknown;
        deductions: unknown;
      }>) {
        if (!staffById.has(c.staff_id)) continue;
        activeConfigIds.add(c.staff_id);
        const computed = computeSalaryTotals(
          c.basic_salary,
          toNumericRecord(c.allowances),
          toNumericRecord(c.deductions)
        );
        configNetMap.set(c.staff_id, computed.net);
      }

      setConfiguredIds(activeConfigIds);

      if (activeConfigIds.size === 0) {
        toast.info('No salary structures set yet. Configure them in Salary structure first');
        return;
      }

      const targets: Array<{ employee: PayrollEmployee; netSalary: number }> = [];
      let invalidNetCount = 0;

      for (const emp of staffList) {
        if (currentPaid[emp.id] || !configNetMap.has(emp.id)) continue;
        const empNet = configNetMap.get(emp.id) ?? 0;
        if (empNet <= 0) {
          invalidNetCount++;
          continue;
        }
        targets.push({ employee: emp, netSalary: empNet });
      }

      if (targets.length === 0) {
        if (invalidNetCount > 0) {
          toast.warning(
            `${invalidNetCount} unpaid ${entityLabel.toLowerCase()}(s) have net salary of BDT 0 or less. Update their salary structure first`
          );
        } else {
          toast.info(
            `All ${entityPlural} with a salary structure are already paid for ${getMonthName(parsedMonth)} ${parsedYear}`
          );
        }
        return;
      }

      const totalNet = roundCurrency(targets.reduce((sum, t) => sum + t.netSalary, 0));
      setBatchPlan({
        targets,
        totalNet,
        invalidNetCount,
        month: parsedMonth,
        year: parsedYear,
      });
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to prepare batch payroll');
    } finally {
      setPreparingBatch(false);
    }
  };

  const handleConfirmBatchPay = async () => {
    if (!batchPlan || batchPaying) return;
    setBatchPaying(true);
    try {
      const { targets, month: m, year: y } = batchPlan;
      let paidCount = 0;
      let failedCount = 0;
      let lastErrorMsg = '';
      let abortedEarly = false;

      for (const { employee } of targets) {
        try {
          const res = await fetch(apiEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': generateIdempotencyKey('payroll_batch'),
            },
            body: JSON.stringify({
              staff_id: employee.id,
              month: m,
              year: y,
              payment_method: form.payment_method,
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
            if (json.error) lastErrorMsg = json.error;
            // Abort immediately on systemic blockers (auth expiry or locked daily closing)
            const lowerErr = (json.error || '').toLowerCase();
            if (res.status === 401 || res.status === 403 || lowerErr.includes('locked')) {
              abortedEarly = true;
              break;
            }
          }
        } catch {
          failedCount++;
        }
      }

      await refreshPaidStatus(m, y);
      setBatchPlan(null);

      if (abortedEarly) {
        toast.error(
          lastErrorMsg || 'Batch disbursement stopped due to a register lock or permission error'
        );
      } else if (failedCount === 0) {
        toast.success(`Paid ${paidCount} ${entityLabel.toLowerCase()}(s) for ${getMonthName(m)} ${y}`);
      } else {
        const suffix = lastErrorMsg ? ` (${lastErrorMsg})` : '';
        toast.warning(`Paid ${paidCount}, failed ${failedCount} for ${getMonthName(m)} ${y}${suffix}`);
      }
    } finally {
      setBatchPaying(false);
    }
  };

  const handleExportBankCsv = async () => {
    if (exportingCsv || staffList.length === 0) return;
    if (!isPeriodValid) {
      toast.error(`Enter a valid year between ${PAYROLL_YEAR_MIN} and ${PAYROLL_YEAR_MAX}`);
      return;
    }

    setExportingCsv(true);
    try {
      const { data: configs, error: configsError } = await supabase
        .from(configTable)
        .select('staff_id, basic_salary, allowances, deductions')
        .eq('is_active', true);

      if (configsError) {
        toast.error(configsError.message || 'Failed to load salary configurations');
        return;
      }

      const netByStaff = new Map<string, number>();
      for (const c of (configs || []) as Array<{
        staff_id: string;
        basic_salary: number;
        allowances: unknown;
        deductions: unknown;
      }>) {
        const computed = computeSalaryTotals(
          c.basic_salary,
          toNumericRecord(c.allowances),
          toNumericRecord(c.deductions)
        );
        netByStaff.set(c.staff_id, Math.max(0, computed.net));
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
          'Slip Number',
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
            getMonthName(parsedMonth),
            String(parsedYear),
            String(netAmount),
            paidInfo ? 'Paid' : netByStaff.has(s.id) ? 'Unpaid' : 'Not set',
            paidInfo?.method || form.payment_method,
            paidInfo?.slipNumber || '',
          ])
        );
      }

      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payroll_${employeeType}_${parsedYear}_${String(parsedMonth).padStart(2, '0')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Bank payroll CSV exported');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to export bank CSV');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleReprintExistingSlip = async (salaryId: string) => {
    if (reprintingId) return;
    setReprintingId(salaryId);
    try {
      const res = await fetch('/api/finance/salary/slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ salary_id: salaryId }),
      });
      const json = (await res.json().catch(() => ({}))) as SlipApiResponse;
      if (!res.ok || !json.success || !json.data) {
        toast.error(json.error || 'Could not load payslip for printing');
        return;
      }

      const slipWithSchool: SalarySlipData = {
        ...json.data,
        school: {
          ...json.data.school,
          accountant_name: json.data.school?.accountant_name || schoolInfo?.accountant_name,
        },
      };
      const html = generateSalarySlipHtml(slipWithSchool, {
        school: slipWithSchool.school || schoolInfo || undefined,
      });
      printHtml(html, { title: `Payslip ${slipWithSchool.slip_number}` });
    } catch {
      toast.error('Could not load payslip for printing');
    } finally {
      setReprintingId(null);
    }
  };

  const openVoidDialog = (target: VoidTarget) => {
    setVoidTarget(target);
    setVoidReason('');
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget || voiding) return;
    const trimmedReason = voidReason.trim();
    if (trimmedReason.length < 3) {
      toast.error('Enter a cancellation reason (at least 3 characters)');
      return;
    }

    setVoiding(true);
    try {
      const res = await fetch('/api/finance/salary/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payment_id: voidTarget.id,
          is_staff: !isTeacher,
          reason: trimmedReason,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as CancelSalaryApiResponse;
      if (!res.ok || !json.success) {
        toast.error(json.error || `Failed to void salary voucher (${res.status})`);
        return;
      }

      toast.success(
        `Voided slip ${voidTarget.slipNumber} (${formatTaka(voidTarget.netSalary)} reversed)`
      );

      if (lastSalaryId === voidTarget.id) {
        setLastSlip(null);
        setLastSalaryId(null);
      }

      setVoidTarget(null);
      setVoidReason('');
      if (isPeriodValid) {
        await refreshPaidStatus(parsedMonth, parsedYear);
      }
    } catch {
      toast.error('Failed to void salary voucher');
    } finally {
      setVoiding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!form.staff_id) {
      toast.error(`Select a ${entityLabel.toLowerCase()}`);
      return;
    }
    if (!isPeriodValid) {
      toast.error(`Enter a valid year between ${PAYROLL_YEAR_MIN} and ${PAYROLL_YEAR_MAX}`);
      return;
    }
    if (!salaryConfig) {
      toast.error('No active salary structure set for this person');
      return;
    }
    if (selectedPaidInfo) {
      toast.error(
        `Already paid for ${getMonthName(parsedMonth)} ${parsedYear}${selectedPaidInfo.slipNumber ? ` (Slip ${selectedPaidInfo.slipNumber})` : ''}`
      );
      return;
    }
    if (totals.net <= 0) {
      toast.error('Net payable salary must be greater than zero');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(apiEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': generateIdempotencyKey('salary_single'),
        },
        body: JSON.stringify({
          staff_id: form.staff_id,
          month: parsedMonth,
          year: parsedYear,
          payment_method: form.payment_method,
          note: form.note.trim() || undefined,
        }),
      });
      let data: PaySalaryApiResponse = {};
      try {
        data = (await res.json()) as PaySalaryApiResponse;
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && data.success && data.data) {
        toast.success('Salary disbursed');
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
            phone: selectedStaff?.phone || '',
          },
          month_name: getMonthName(parsedMonth),
          year: parsedYear,
          basic_salary:
            typeof data.data.basic_salary === 'number'
              ? roundCurrency(data.data.basic_salary)
              : totals.basic,
          allowances: Object.entries(salaryConfig.allowances || {}).map(([k, v]) => ({
            label: k,
            amount: roundCurrency(Number(v)),
          })),
          deductions: Object.entries(salaryConfig.deductions || {}).map(([k, v]) => ({
            label: k,
            amount: roundCurrency(Number(v)),
          })),
          gross_salary:
            typeof data.data.gross_salary === 'number'
              ? roundCurrency(data.data.gross_salary)
              : totals.gross,
          net_salary:
            typeof data.data.net_salary === 'number'
              ? roundCurrency(data.data.net_salary)
              : totals.net,
          payment_method: form.payment_method,
          payment_date: data.data.payment_date || new Date().toISOString(),
          note: form.note.trim() || null,
          status: 'paid',
          is_computer_generated: true,
        };
        setLastSalaryId(data.data.id || null);
        setLastSlip(slipData);
        setForm((prev) => ({ ...prev, note: '' }));
        void refreshPaidStatus(parsedMonth, parsedYear);
      } else {
        toast.error(data.error || `Failed to pay salary (${res.status})`);
      }
    } catch {
      toast.error('Failed to process salary payment');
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
      school: lastSlip.school || schoolInfo || undefined,
    });
    printHtmlDirectly(html);
  };

  const voidDialog = (
    <Dialog
      open={Boolean(voidTarget)}
      onOpenChange={(open) => {
        if (!open && !voiding) {
          setVoidTarget(null);
          setVoidReason('');
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Void salary voucher</DialogTitle>
          <DialogDescription>
            {voidTarget
              ? `Cancel slip ${voidTarget.slipNumber} for ${voidTarget.employeeName} (${formatTaka(voidTarget.netSalary)}, ${voidTarget.monthLabel}). This records an immutable reversal entry and allows re-disbursing corrected salary for this period.`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirmVoid} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`void-reason-${employeeType}`}>
              Cancellation reason <span className="text-destructive">*</span>
            </Label>
            <Input
              id={`void-reason-${employeeType}`}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Paid with outdated allowance or wrong payment method"
              maxLength={500}
              disabled={voiding}
              autoFocus
            />
            <p className="text-xs text-text-secondary">
              Recorded permanently in the finance audit log and printed on cancelled slips.
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={voiding}
              onClick={() => {
                setVoidTarget(null);
                setVoidReason('');
              }}
            >
              Keep voucher
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={voiding || voidReason.trim().length < 3}
            >
              {voiding ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Voiding...
                </>
              ) : (
                <>
                  <Ban className="size-4" aria-hidden="true" />
                  Void voucher
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  if (lastSlip) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-12">
        <Card>
          <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-lg bg-[var(--success-bg)] text-[var(--success-text)] flex items-center justify-center shrink-0">
                <CheckCircle2 className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-[17px] font-semibold text-foreground tracking-[-0.015em]">
                  Salary disbursed
                </h2>
                <p className="text-xs text-text-secondary tabular-nums truncate">
                  Slip {lastSlip.slip_number} · {lastSlip.staff.name} · {formatTaka(lastSlip.net_salary)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setLastSlip(null);
                  setLastSalaryId(null);
                }}
              >
                Pay another
              </Button>
              {lastSalaryId && (
                <Button
                  type="button"
                  variant="danger-secondary"
                  onClick={() =>
                    openVoidDialog({
                      id: lastSalaryId,
                      slipNumber: lastSlip.slip_number,
                      employeeName: lastSlip.staff.name,
                      netSalary: lastSlip.net_salary,
                      monthLabel: `${lastSlip.month_name} ${lastSlip.year}`,
                    })
                  }
                >
                  <Ban className="size-4" aria-hidden="true" />
                  Void voucher
                </Button>
              )}
              <Button type="button" onClick={handlePrintSlip}>
                <Printer className="size-4" aria-hidden="true" />
                Print payslip
              </Button>
            </div>
          </CardContent>
        </Card>

        <PrintSlip data={lastSlip} />
        {voidDialog}
      </div>
    );
  }

  const canSubmitSingle =
    !submitting &&
    !loadingConfig &&
    Boolean(form.staff_id) &&
    Boolean(salaryConfig) &&
    !selectedPaidInfo &&
    isPeriodValid &&
    totals.net > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
            {isTeacher ? 'Teacher salary payment' : 'Staff salary payment'}
          </h2>
          {!loadingInitial && staffList.length > 0 && isPeriodValid && (
            <p className="text-xs text-text-secondary tabular-nums">
              {getMonthName(parsedMonth)} {parsedYear} · {paidInDirectoryCount} of {staffList.length} paid · {configuredCount} configured
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-start gap-2 w-full sm:w-auto">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleExportBankCsv()}
            disabled={loadingInitial || exportingCsv || staffList.length === 0 || !isPeriodValid}
            className="w-full sm:w-auto"
          >
            {exportingCsv ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            {exportingCsv ? 'Exporting CSV...' : 'Export bank CSV'}
          </Button>
          <div className="flex flex-col items-stretch sm:items-end gap-1">
            <Button
              type="button"
              onClick={() => void handlePrepareBatchPay()}
              disabled={
                loadingInitial ||
                preparingBatch ||
                batchPaying ||
                staffList.length === 0 ||
                configuredCount === 0 ||
                !isPeriodValid
              }
              title={
                !loadingInitial && configuredCount === 0
                  ? 'Set at least one salary structure first'
                  : undefined
              }
              className="w-full sm:w-auto"
            >
              {preparingBatch || batchPaying ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-4" aria-hidden="true" />
              )}
              {batchPaying
                ? 'Disbursing batch...'
                : preparingBatch
                  ? 'Checking unpaid...'
                  : 'Batch pay unpaid'}
            </Button>
            {!loadingInitial && staffList.length > 0 && configuredCount === 0 && (
              <span className="text-xs text-text-muted">
                Configure at least one salary structure first
              </span>
            )}
          </div>
        </div>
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
            onClick={() => {
              void fetchInitialData();
              if (isPeriodValid) {
                void refreshPaidStatus(parsedMonth, parsedYear);
              }
            }}
            className="shrink-0"
          >
            Retry
          </Button>
        </div>
      )}

      {!loadingInitial && !loadError && staffList.length === 0 && (
        <div className="rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-text-secondary">
            No {entityPlural} found yet. Add {entityPlural} before configuring or disbursing salaries.
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link href={isTeacher ? '/teachers' : '/administration/staff'}>
              Manage {entityPlural}
            </Link>
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <Card>
            <CardHeader className="p-5 sm:p-6 border-b border-border">
              <CardTitle className="text-base font-semibold text-foreground">
                Payment details
              </CardTitle>
            </CardHeader>

            <CardContent className="p-5 sm:p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor={`payroll-${employeeType}-staff`}>
                    {entityLabel} <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    name="staff_id"
                    value={form.staff_id}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, staff_id: val }))}
                    disabled={loadingInitial}
                  >
                    <SelectTrigger id={`payroll-${employeeType}-staff`} className="w-full">
                      <SelectValue
                        placeholder={
                          loadingInitial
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
                          {paidMap[s.id] ? ' — Paid' : !configuredIds.has(s.id) ? ' — No salary set' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedPaidInfo && isPeriodValid && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <Badge
                        variant="outline"
                        className="border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)] tabular-nums"
                      >
                        Paid {formatTaka(selectedPaidInfo.netSalary)}
                        {selectedPaidInfo.slipNumber ? ` · ${selectedPaidInfo.slipNumber}` : ''}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={reprintingId === selectedPaidInfo.id}
                          onClick={() => void handleReprintExistingSlip(selectedPaidInfo.id)}
                        >
                          {reprintingId === selectedPaidInfo.id ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Printer className="size-3.5" aria-hidden="true" />
                          )}
                          Print payslip
                        </Button>
                        <Button
                          type="button"
                          variant="danger-secondary"
                          size="xs"
                          onClick={() =>
                            openVoidDialog({
                              id: selectedPaidInfo.id,
                              slipNumber: selectedPaidInfo.slipNumber,
                              employeeName: selectedStaff?.name || entityLabel,
                              netSalary: selectedPaidInfo.netSalary,
                              monthLabel: `${getMonthName(parsedMonth)} ${parsedYear}`,
                            })
                          }
                        >
                          <Ban className="size-3.5" aria-hidden="true" />
                          Void
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor={`payroll-${employeeType}-month`}>Month</Label>
                    <Select
                      name="month"
                      value={form.month}
                      onValueChange={(val) => setForm((prev) => ({ ...prev, month: val }))}
                    >
                      <SelectTrigger id={`payroll-${employeeType}-month`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                          <SelectItem key={m} value={m.toString()}>
                            {getMonthName(m)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`payroll-${employeeType}-year`}>Year</Label>
                    <Input
                      id={`payroll-${employeeType}-year`}
                      name="year"
                      type="number"
                      min={PAYROLL_YEAR_MIN}
                      max={PAYROLL_YEAR_MAX}
                      step={1}
                      value={form.year}
                      onChange={(e) => setForm((prev) => ({ ...prev, year: e.target.value }))}
                      className="tabular-nums"
                      aria-invalid={!isValidPayrollYear(parsedYear)}
                    />
                    {form.year.trim() !== '' && !isValidPayrollYear(parsedYear) && (
                      <p className="text-xs text-[var(--danger-text)]">
                        Enter a year between {PAYROLL_YEAR_MIN} and {PAYROLL_YEAR_MAX}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`payroll-${employeeType}-method`}>Payment method</Label>
                  <Select
                    name="payment_method"
                    value={form.payment_method}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, payment_method: val }))}
                  >
                    <SelectTrigger id={`payroll-${employeeType}-method`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bank">Bank transfer</SelectItem>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="mobile_banking">Mobile banking (bKash/Nagad)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={`payroll-${employeeType}-note`}>Notes (optional)</Label>
                  <Input
                    id={`payroll-${employeeType}-note`}
                    name="note"
                    placeholder="Reference number or transfer remark"
                    maxLength={1000}
                    value={form.note}
                    onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                  />
                </div>

                <Button type="submit" disabled={!canSubmitSingle} className="w-full mt-2">
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Processing payment...
                    </>
                  ) : selectedPaidInfo && isPeriodValid ? (
                    `Already paid for ${getMonthName(parsedMonth)} ${parsedYear}`
                  ) : (
                    'Confirm & pay salary'
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="lg:sticky lg:top-4">
            <CardHeader className="p-5 sm:p-6 border-b border-border">
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <Wallet className="size-4 text-primary" aria-hidden="true" />
                Salary breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 sm:p-6">
              {loadingConfig ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-text-secondary">
                  <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
                  <span className="text-xs font-medium">Loading salary structure...</span>
                </div>
              ) : salaryConfig ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-background/60">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <User className="size-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {selectedStaff?.name}
                        </p>
                        <p className="text-xs text-text-secondary truncate">
                          {selectedStaff?.designation || selectedStaff?.role || entityLabel}
                        </p>
                      </div>
                    </div>
                    {onConfigureSalary && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => onConfigureSalary(form.staff_id)}
                        className="shrink-0"
                      >
                        <Settings2 className="size-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                    )}
                  </div>

                  {/* Compact Mobile Summary Tiles */}
                  <div className="grid grid-cols-3 gap-2 md:hidden">
                    <div className="rounded-lg border border-border bg-background/60 p-2.5">
                      <p className="text-xs text-text-secondary">Basic</p>
                      <p className="font-semibold text-sm text-foreground tabular-nums mt-0.5">
                        {formatTaka(totals.basic)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background/60 p-2.5">
                      <p className="text-xs text-text-secondary">Gross</p>
                      <p className="font-semibold text-sm text-foreground tabular-nums mt-0.5">
                        {formatTaka(totals.gross)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background/60 p-2.5">
                      <p className="text-xs text-text-secondary">Net</p>
                      <p className="font-semibold text-sm text-primary tabular-nums mt-0.5">
                        {formatTaka(totals.net)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t border-border pt-4">
                    <div className="flex justify-between items-center gap-3 text-sm">
                      <span className="text-text-secondary shrink-0">Basic salary</span>
                      <span className="font-medium text-foreground tabular-nums shrink-0 text-right">
                        {formatTaka(totals.basic)}
                      </span>
                    </div>

                    {salaryConfig.allowances && Object.keys(salaryConfig.allowances).length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-border">
                        <span className="text-xs font-semibold text-text-secondary block">
                          Allowances
                        </span>
                        {Object.entries(salaryConfig.allowances).map(([k, v]) => (
                          <div key={k} className="flex justify-between items-center gap-3 text-sm pl-2">
                            <span className="text-text-secondary capitalize min-w-0 truncate">
                              {k.replace(/_/g, ' ')}
                            </span>
                            <span className="text-[var(--success-text)] tabular-nums shrink-0 text-right">
                              +{formatTaka(Number(v))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {salaryConfig.deductions && Object.keys(salaryConfig.deductions).length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-border">
                        <span className="text-xs font-semibold text-text-secondary block">
                          Deductions
                        </span>
                        {Object.entries(salaryConfig.deductions).map(([k, v]) => (
                          <div key={k} className="flex justify-between items-center gap-3 text-sm pl-2">
                            <span className="text-text-secondary capitalize min-w-0 truncate">
                              {k.replace(/_/g, ' ')}
                            </span>
                            <span className="text-[var(--danger-text)] tabular-nums shrink-0 text-right">
                              -{formatTaka(Number(v))}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t border-border flex justify-between items-center gap-3">
                      <span className="text-sm font-semibold text-foreground shrink-0">
                        Net payable
                      </span>
                      <span
                        className={`text-base font-semibold tabular-nums shrink-0 text-right ${
                          totals.net <= 0 ? 'text-[var(--danger-text)]' : 'text-primary'
                        }`}
                      >
                        {formatTaka(totals.net)}
                      </span>
                    </div>
                  </div>

                  {selectedPaidInfo && selectedPaidInfo.netSalary !== totals.net && (
                    <div className="rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3 flex items-start gap-2 text-xs text-[var(--warning-text)]">
                      <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Disbursed {formatTaka(selectedPaidInfo.netSalary)} under an earlier salary structure. Void slip {selectedPaidInfo.slipNumber} to re-disburse {formatTaka(totals.net)}.
                      </span>
                    </div>
                  )}

                  {totals.net <= 0 && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 flex items-start gap-2 text-xs text-[var(--danger-text)]"
                    >
                      <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Net payable salary must be greater than BDT 0 before disbursement. Update the salary structure first.
                      </span>
                    </div>
                  )}
                </div>
              ) : form.staff_id ? (
                <div className="py-8 text-center space-y-3">
                  <div className="size-10 rounded-full bg-[var(--warning-bg)] text-[var(--warning-text)] mx-auto flex items-center justify-center">
                    <AlertCircle className="size-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">No salary set</p>
                    <p className="text-xs text-text-secondary max-w-xs mx-auto">
                      {selectedStaff?.name} does not have an active salary structure yet.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onConfigureSalary?.(form.staff_id)}
                  >
                    <Settings2 className="size-4" aria-hidden="true" />
                    Configure salary
                  </Button>
                </div>
              ) : (
                <div className="py-12 text-center text-text-secondary">
                  <p className="text-sm">
                    Select a {entityLabel.toLowerCase()} to review the salary breakdown
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Monthly Disbursement Register (View, Reprint, Void) */}
      <Card>
        <CardHeader className="p-5 sm:p-6 border-b border-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <ReceiptText className="size-4 text-primary" aria-hidden="true" />
              Disbursement register
              {isPeriodValid && (
                <span className="font-normal text-text-secondary">
                  — {getMonthName(parsedMonth)} {parsedYear}
                </span>
              )}
            </CardTitle>
            {isPeriodValid && !loadingVouchers && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary tabular-nums">
                <span>
                  Disbursed: <strong className="font-semibold text-foreground">{formatTaka(totalDisbursedMonth)}</strong>
                </span>
                <span>{activeVouchers.length} paid</span>
                {cancelledVouchersCount > 0 && (
                  <span className="text-[var(--danger-text)]">{cancelledVouchersCount} voided</span>
                )}
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {!isPeriodValid ? (
            <div className="py-10 px-6 text-center text-sm text-text-secondary">
              Select a valid month and year to inspect salary vouchers.
            </div>
          ) : loadingVouchers ? (
            <div className="py-10 flex items-center justify-center gap-2 text-text-secondary">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              <span className="text-xs font-medium">Loading disbursement register...</span>
            </div>
          ) : vouchers.length === 0 ? (
            <div className="py-10 px-6 text-center text-sm text-text-secondary">
              No {entityLabel.toLowerCase()} salary vouchers recorded for {getMonthName(parsedMonth)} {parsedYear}.
            </div>
          ) : (
            <>
              {/* Mobile list */}
              <div className="md:hidden divide-y divide-border">
                {vouchers.map((v) => {
                  const emp = staffById.get(v.staffId);
                  const empName = emp?.name || entityLabel;
                  const empRole = emp?.designation || emp?.role || entityLabel;
                  const isCancelled = v.status === 'cancelled';

                  return (
                    <div key={v.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">{empName}</p>
                          <p className="text-xs text-text-secondary truncate">{empRole}</p>
                          <p className="text-xs text-text-muted tabular-nums mt-0.5">
                            {v.slipNumber} · {formatShortDate(v.paymentDate)}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-1">
                          <p
                            className={`text-sm font-semibold tabular-nums ${
                              isCancelled ? 'line-through text-text-muted' : 'text-foreground'
                            }`}
                          >
                            {formatTaka(v.netSalary)}
                          </p>
                          <Badge
                            variant="outline"
                            className={
                              isCancelled
                                ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]'
                                : 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]'
                            }
                          >
                            {isCancelled ? 'Voided' : 'Paid'}
                          </Badge>
                        </div>
                      </div>

                      {isCancelled && v.cancelReason && (
                        <p className="text-xs text-[var(--danger-text)]">
                          Reason: {v.cancelReason}
                        </p>
                      )}

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          disabled={reprintingId === v.id}
                          onClick={() => void handleReprintExistingSlip(v.id)}
                        >
                          {reprintingId === v.id ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Printer className="size-4" aria-hidden="true" />
                          )}
                          Print slip
                        </Button>
                        {!isCancelled && (
                          <Button
                            type="button"
                            variant="danger-secondary"
                            size="sm"
                            className="flex-1"
                            onClick={() =>
                              openVoidDialog({
                                id: v.id,
                                slipNumber: v.slipNumber,
                                employeeName: empName,
                                netSalary: v.netSalary,
                                monthLabel: `${getMonthName(parsedMonth)} ${parsedYear}`,
                              })
                            }
                          >
                            <Ban className="size-4" aria-hidden="true" />
                            Void voucher
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Slip number</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Net salary</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {vouchers.map((v) => {
                      const emp = staffById.get(v.staffId);
                      const empName = emp?.name || entityLabel;
                      const empRole = emp?.designation || emp?.role || entityLabel;
                      const isCancelled = v.status === 'cancelled';

                      return (
                        <TableRow key={v.id}>
                          <TableCell>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">{empName}</p>
                              <p className="text-xs text-text-secondary truncate">{empRole}</p>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-text-secondary tabular-nums">
                            {v.slipNumber}
                          </TableCell>
                          <TableCell className="text-sm text-text-secondary">
                            {PAYMENT_METHOD_LABELS[v.method] || v.method}
                          </TableCell>
                          <TableCell className="text-sm text-text-secondary tabular-nums whitespace-nowrap">
                            {formatShortDate(v.paymentDate)}
                          </TableCell>
                          <TableCell
                            className={`text-right text-sm font-semibold tabular-nums whitespace-nowrap ${
                              isCancelled ? 'line-through text-text-muted' : 'text-foreground'
                            }`}
                          >
                            {formatTaka(v.netSalary)}
                          </TableCell>
                          <TableCell>
                            <div className="space-y-0.5">
                              <Badge
                                variant="outline"
                                className={
                                  isCancelled
                                    ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]'
                                    : 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]'
                                }
                              >
                                {isCancelled ? 'Voided' : 'Paid'}
                              </Badge>
                              {isCancelled && v.cancelReason && (
                                <p
                                  className="text-xs text-text-secondary max-w-[200px] truncate"
                                  title={v.cancelReason}
                                >
                                  {v.cancelReason}
                                </p>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={reprintingId === v.id}
                                onClick={() => void handleReprintExistingSlip(v.id)}
                              >
                                {reprintingId === v.id ? (
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Printer className="size-3.5" aria-hidden="true" />
                                )}
                                Print
                              </Button>
                              {!isCancelled && (
                                <Button
                                  type="button"
                                  variant="danger-secondary"
                                  size="xs"
                                  onClick={() =>
                                    openVoidDialog({
                                      id: v.id,
                                      slipNumber: v.slipNumber,
                                      employeeName: empName,
                                      netSalary: v.netSalary,
                                      monthLabel: `${getMonthName(parsedMonth)} ${parsedYear}`,
                                    })
                                  }
                                >
                                  <Ban className="size-3.5" aria-hidden="true" />
                                  Void
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(batchPlan)}
        onOpenChange={(open) => {
          if (!open && !batchPaying) setBatchPlan(null);
        }}
        title="Confirm batch salary disbursement"
        description={
          batchPlan
            ? `Disburse ${formatTaka(batchPlan.totalNet)} across ${batchPlan.targets.length} unpaid ${entityLabel.toLowerCase()}(s) for ${getMonthName(batchPlan.month)} ${batchPlan.year} via ${PAYMENT_METHOD_LABELS[form.payment_method] || form.payment_method}.${
                batchPlan.invalidNetCount > 0
                  ? ` ${batchPlan.invalidNetCount} record(s) with net salary of BDT 0 or less will be skipped.`
                  : ''
              } This will record expense entries and notify recipients.`
            : ''
        }
        confirmLabel={batchPlan ? `Pay ${batchPlan.targets.length} ${entityLabel.toLowerCase()}(s)` : 'Confirm'}
        onConfirm={() => void handleConfirmBatchPay()}
        loading={batchPaying}
      />

      {voidDialog}
    </div>
  );
}
