'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { printHtml } from '@/lib/print-utils';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { SCHOOL_INFO_COLUMNS, STAFF_COLUMNS, STAFF_SALARY_CONFIG_COLUMNS } from '@/lib/supabase/select-columns';
import { Loader2, Printer, User, Wallet, CheckCircle2, Coins } from "lucide-react";
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import { PageHeader } from '@/components/layout/page-header';
import PrintSlip from '@/components/finance/PrintSlip';
import { generateSalarySlipHtml } from '@/lib/finance-receipt-template';
import { SalarySlipData } from '@/types/finance';

export interface PayrollEmployee {
  id: string;
  name: string;
  designation?: string | null;
  role?: string | null;
  phone?: string | null;
}

export interface PayrollPaymentWorkspaceProps {
  employeeType: 'teacher' | 'staff';
}

export function PayrollPaymentWorkspace({ employeeType }: PayrollPaymentWorkspaceProps) {
  const isTeacher = employeeType === 'teacher';
  const entityLabel = isTeacher ? 'Teacher' : 'Staff Member';
  const apiEndpoint = isTeacher ? '/api/finance/salary/pay' : '/api/finance/staff-salary/pay';
  const configRoute = isTeacher ? '/finance/salary/config' : '/finance/staff-salary/config';
  const configTable = isTeacher ? 'staff_salary_config' : 'staff_salary_configs';

  const [staffList, setStaffList] = useState<PayrollEmployee[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [salaryConfig, setSalaryConfig] = useState<any>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [lastSlip, setLastSlip] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [schoolInfo, setSchoolInfo] = useState<any>(null);

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  const [form, setForm] = useState({
    staff_id: '',
    month: currentMonth.toString(),
    year: currentYear.toString(),
    payment_method: 'bank',
    note: ''
  });

  const supabase = createClient();

  useEffect(() => {
    const fetchEmployeesAndSchoolInfo = async () => {
      const staffQuery = isTeacher
        ? supabase.from('teachers').select('id, name, designation, phone').order('name')
        : supabase.from('staffs').select(STAFF_COLUMNS).order('name');

      const [empRes, schoolRes] = await Promise.all([
        staffQuery,
        supabase.from('school_info').select(SCHOOL_INFO_COLUMNS).maybeSingle()
      ]);

      if (empRes.data) setStaffList(empRes.data as PayrollEmployee[]);
      if (schoolRes.data) setSchoolInfo(schoolRes.data);
    };
    fetchEmployeesAndSchoolInfo();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTeacher]);

  useEffect(() => {
    if (!form.staff_id) {
      setSalaryConfig(null);
      return;
    }
    const load = async () => {
      setLoadingConfig(true);
      const columns = isTeacher
        ? STAFF_SALARY_CONFIG_COLUMNS
        : 'id,staff_id,basic_salary,allowances,deductions,effective_from,is_active,created_at';

      const { data } = await supabase
        .from(configTable)
        .select(columns)
        .eq('staff_id', form.staff_id)
        .eq('is_active', true)
        .maybeSingle();

      setSalaryConfig(data);
      setLoadingConfig(false);
    };
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.staff_id, configTable, isTeacher]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sumObj = (obj: Record<string, any>) =>
    obj ? Object.values(obj).reduce((s: number, v: any) => s + Number(v), 0) : 0;

  const gross = salaryConfig ? salaryConfig.basic_salary + sumObj(salaryConfig.allowances) : 0;
  const deductions = salaryConfig ? sumObj(salaryConfig.deductions) : 0;
  const net = gross - deductions;

  const selectedStaff = staffList.find(s => s.id === form.staff_id);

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
      const data = await res.json();

      if (data.success) {
        toast.success("Salary paid successfully!");
        const slipData: SalarySlipData = {
          school: schoolInfo || { name: 'School Name', address: '', phone: '' },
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
        setLastSlip(slipData);
        setForm(prev => ({ ...prev, note: '' }));
      } else {
        toast.error(data.error || "Failed to pay salary");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintSlip = () => {
    if (!lastSlip) return;
    const html = generateSalarySlipHtml(lastSlip, {
      school: lastSlip.school || schoolInfo
    });
    printHtml(html);
  };

  if (lastSlip) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-12 animate-in fade-in slide-in-from-bottom-4 duration-300">
        <div className="bg-card border border-border rounded-lg p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              <CheckCircle2 size={18} strokeWidth={2} />
            </div>
            <div>
              <h1 className="text-base font-bold text-foreground tracking-tight">Salary Paid Successfully</h1>
              <p className="text-xs text-muted-foreground font-mono">Slip #{lastSlip.slip_number}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              onClick={() => setLastSlip(null)}
              className="h-9 rounded-md border-border bg-background hover:bg-muted text-foreground font-medium shadow-none px-4 text-xs"
            >
              Pay Another
            </Button>
            <Button
              onClick={handlePrintSlip}
              className="h-9 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 font-medium shadow-none px-4 text-xs"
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
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <PageHeader
        title={isTeacher ? "Teacher Salary Payment" : "Staff Salary Payment"}
        subtitle={isTeacher ? "Disburse and record monthly salary for teaching staff" : "Disburse and record monthly salary for non-teaching staff"}
        icon={Coins}
        actions={
          <Link href={configRoute}>
            <Button
              variant="outline"
              className="h-9 rounded-md border-border bg-background hover:bg-muted text-foreground font-medium shadow-none px-4 text-xs"
            >
              Configure Salaries
            </Button>
          </Link>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <Card className="rounded-lg border border-border shadow-xs bg-card">
            <CardHeader className="p-4 sm:p-5 border-b border-border/60">
              <CardTitle className="text-sm font-semibold tracking-tight text-foreground">
                Payment Details
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground mt-0.5">
                Select the recipient and specify payment metadata
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 sm:p-5">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground/80">
                    {entityLabel} <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={form.staff_id}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, staff_id: val }))}
                  >
                    <SelectTrigger className="h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring">
                      <SelectValue placeholder={`Select ${entityLabel.toLowerCase()}...`} />
                    </SelectTrigger>
                    <SelectContent>
                      {staffList.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-xs">
                          {s.name} {s.designation || s.role ? `(${s.designation || s.role})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground/80">Month</Label>
                    <Select
                      value={form.month}
                      onValueChange={(val) => setForm((prev) => ({ ...prev, month: val }))}
                    >
                      <SelectTrigger className="h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring">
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
                    <Label className="text-xs font-semibold text-foreground/80">Year</Label>
                    <Input
                      type="number"
                      value={form.year}
                      onChange={(e) => setForm((prev) => ({ ...prev, year: e.target.value }))}
                      className="h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground/80">Payment Method</Label>
                  <Select
                    value={form.payment_method}
                    onValueChange={(val) => setForm((prev) => ({ ...prev, payment_method: val }))}
                  >
                    <SelectTrigger className="h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="bank" className="text-xs">Bank Transfer</SelectItem>
                      <SelectItem value="cash" className="text-xs">Cash</SelectItem>
                      <SelectItem value="cheque" className="text-xs">Cheque</SelectItem>
                      <SelectItem value="mobile_banking" className="text-xs">Mobile Banking (bKash/Nagad)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground/80">Note / Remarks (Optional)</Label>
                  <Input
                    placeholder="e.g. Paid via direct transfer"
                    value={form.note}
                    onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
                    className="h-9 bg-background border-border text-xs rounded-md shadow-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={submitting || !form.staff_id || !salaryConfig}
                  className="w-full h-10 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 font-medium shadow-none text-xs mt-2"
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
          <Card className="rounded-lg border border-border shadow-xs bg-card sticky top-4">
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
                    <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                      <User size={14} />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">{selectedStaff?.name}</p>
                      <p className="text-[11px] text-muted-foreground">{selectedStaff?.designation || selectedStaff?.role || entityLabel}</p>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-muted-foreground">Basic Salary</span>
                      <span className="font-semibold text-foreground font-mono">{formatTaka(salaryConfig.basic_salary)}</span>
                    </div>

                    {salaryConfig.allowances && Object.keys(salaryConfig.allowances).length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-border/40">
                        <span className="text-[11px] font-semibold text-foreground/70 uppercase tracking-wider block">Allowances</span>
                        {Object.entries(salaryConfig.allowances).map(([k, v]) => (
                          <div key={k} className="flex justify-between items-center text-xs pl-2">
                            <span className="text-muted-foreground capitalize">{k}</span>
                            <span className="font-mono text-emerald-600 dark:text-emerald-400">+{formatTaka(Number(v))}</span>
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
                            <span className="font-mono text-rose-600 dark:text-rose-400">-{formatTaka(Number(v))}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t-2 border-border/80 flex justify-between items-center">
                      <span className="text-xs font-bold text-foreground">Net Payable</span>
                      <span className="text-sm font-bold text-primary font-mono">{formatTaka(net)}</span>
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
                  <Link href={configRoute}>
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5 mt-1">
                      Configure Salary
                    </Button>
                  </Link>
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
