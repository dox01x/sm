'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { printHtml } from '@/lib/print-utils';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Search, Printer, TrendingUp, TrendingDown, BarChart2, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import { generateMonthlyReportHtml } from '@/lib/finance-receipt-template';
import { MonthlyReport } from '@/types/finance';
import { createClient } from '@/lib/supabase/client';
import { getCachedAccountantName } from '@/lib/cache/master-data-cache';

export default function MonthlyReportPage() {
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<{
    name: string;
    address: string;
    phone: string;
    email?: string | null;
    established_year?: string | number | null;
    logo_url?: string | null;
    website?: string | null;
    principal_name?: string | null;
    accountant_name?: string | null;
  } | null>(null);

  const { year: currentYear, month: currentMonth } = getDhakaYearMonth();

  const [month, setMonth] = useState(currentMonth.toString());
  const [year, setYear] = useState(currentYear.toString());
  const reqSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const loadReport = async () => {
    if (!month || !year) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqSeq = ++reqSeqRef.current;

    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/finance/report/monthly?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`,
        { signal: controller.signal }
      );
      let data: { success?: boolean; data?: MonthlyReport; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; data?: MonthlyReport; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }
      if (reqSeq !== reqSeqRef.current) return;
      if (res.ok && data.success && data.data) {
        setReport(data.data);
      } else {
        const msg = data.error || `Failed to fetch monthly report (${res.status})`;
        setLoadError(msg);
        setReport(null);
        toast.error(msg);
      }
    } catch (err: unknown) {
      if (reqSeq !== reqSeqRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = "Unable to load monthly report. Please check your connection and try again.";
      setLoadError(msg);
      setReport(null);
      toast.error(msg);
    } finally {
      if (reqSeq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const fetchSchoolInfo = async () => {
      const supabase = createClient();
      const [{ data, error }, accountantName] = await Promise.all([
        supabase
          .from('school_info')
          .select('name, address, phone, email, established_year, logo_url, website, principal_name')
          .limit(1)
          .maybeSingle(),
        getCachedAccountantName(),
      ]);
      if (error) {
        toast.error(error.message || "Failed to load institution metadata");
        return;
      }
      if (data) {
        setSchoolInfo({
          ...data,
          name: data.name || INSTITUTION_DEFAULTS.name,
          address: data.address || INSTITUTION_DEFAULTS.address,
          phone: sanitizeInstitutionalPhone(data.phone),
          accountant_name: accountantName || undefined,
        });
      }
    };
    void fetchSchoolInfo();
  }, []);

  useEffect(() => {
    void loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, year]);

  const handlePrint = () => {
    if (!report || loading) return;
    const html = generateMonthlyReportHtml(report, {
      school: schoolInfo || undefined
    });
    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart2}
        title="Monthly Financial Report"
        actions={
          <div className="inline-flex items-center rounded-lg bg-surface-sunken p-1 gap-0.5 text-xs font-medium">
            <span className="rounded-md bg-card px-3 py-1.5 text-foreground border border-border">
              Monthly
            </span>
            <Link
              href="/finance/report/yearly"
              className="rounded-md px-3 py-1.5 text-text-secondary hover:text-foreground transition-colors"
            >
              Yearly
            </Link>
          </div>
        }
      />

      {/* Funnels */}
      <Card className="bg-card border border-border">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <div className="space-y-1.5 w-full md:w-48">
            <Label className="text-muted-foreground font-semibold px-0.5">Month</Label>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                  <SelectItem key={m} value={m.toString()}>{getMonthName(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 w-full md:w-32">
            <Label className="text-muted-foreground font-semibold px-0.5">Year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={loadReport} disabled={loading} size="sm" className="w-full md:w-auto">
            {loading ? <Loader2 size={15} strokeWidth={2} className="mr-2 animate-spin" /> : <Search size={15} strokeWidth={2} className="mr-2" />}
            Generate
          </Button>
          <Button onClick={handlePrint} variant="outline" disabled={!report || loading} size="sm" className="w-full md:w-auto md:ml-auto">
            <Printer size={15} strokeWidth={2} className="mr-2" /> Print
          </Button>
        </CardContent>
      </Card>

      {/* Report */}
      {loading ? (
        <div className="flex justify-center p-12"><Loader2 size={32} strokeWidth={1.5} className="animate-spin text-muted-foreground/40" /></div>
      ) : loadError ? (
        <Card className="bg-card border border-[var(--danger-border)]">
          <CardContent className="py-12 px-4 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 mx-auto text-[var(--danger-text)] opacity-80" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">Could not load monthly financial report</p>
              <p className="text-xs text-muted-foreground">{loadError}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadReport()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : report ? (
        <div className="space-y-6">
          {/* Executive KPI Strip */}
          {(() => {
            const totalInc = (report.income_breakdown || []).reduce((s, r) => s + Number(r.amount || 0), 0);
            const totalExp = (report.expense_breakdown || []).reduce((s, r) => s + Number(r.amount || 0), 0);
            return (
              <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-[var(--shadow-card)]">
                <div className="px-5 py-3.5 border-b border-border bg-surface-sunken/60 flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                    <BarChart2 size={17} strokeWidth={2} className="text-primary" />
                    {getMonthName(report.month)} {report.year} Financial Summary
                  </h2>
                  <Badge variant="outline" className="font-mono tabular-nums">
                    {report.tuition_summary.collection_rate}% tuition collected
                  </Badge>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
                  <div className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Total Income</p>
                    <p className="kpi-value text-2xl font-semibold text-foreground tabular-nums mt-1.5">
                      {formatTaka(totalInc)}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      Tuition: {formatTaka(report.tuition_summary.total_collected)}
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Total Expenses</p>
                    <p className={`kpi-value text-2xl font-semibold tabular-nums mt-1.5 ${totalExp > 0 ? 'text-[var(--danger-text)]' : 'text-foreground'}`}>
                      {formatTaka(totalExp)}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      Payroll: {formatTaka(report.salary_summary.total_paid)} · {report.salary_summary.total_teachers} {report.salary_summary.total_teachers === 1 ? "Teacher" : "Teachers"}, {report.salary_summary.total_staff} Staff
                    </p>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-medium text-muted-foreground">Tuition Overdue</p>
                    <p className={`kpi-value text-2xl font-semibold tabular-nums mt-1.5 ${report.tuition_summary.total_overdue > 0 ? 'text-[var(--warning-text)]' : 'text-foreground'}`}>
                      {formatTaka(report.tuition_summary.total_overdue)}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      Expected: {formatTaka(report.tuition_summary.total_due)}
                    </p>
                  </div>
                  <div className="p-5 bg-surface-sunken/30">
                    <p className="text-xs font-medium text-muted-foreground">Net Balance</p>
                    <p
                      className={`kpi-value text-2xl font-semibold tabular-nums mt-1.5 ${
                        report.net_balance > 0
                          ? 'text-[var(--success-text)]'
                          : report.net_balance < 0
                            ? 'text-[var(--danger-text)]'
                            : 'text-foreground'
                      }`}
                    >
                      {report.net_balance > 0 ? '+' : ''}
                      {formatTaka(report.net_balance)}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      Income minus expenses
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Income */}
            <Card className="bg-card border border-border overflow-hidden">
              <CardHeader className="pb-3 border-b border-border bg-surface-sunken/50">
                <CardTitle className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <TrendingUp size={15} strokeWidth={2} className="text-[var(--success-text)]" /> Income Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableBody>
                    {report.income_breakdown.map((inc, i) => (
                      <TableRow key={i} className="border-border">
                        <TableCell className="capitalize text-xs font-medium text-muted-foreground">{inc.category.replace('_', ' ')}</TableCell>
                        <TableCell className="text-right font-mono font-semibold text-foreground tabular-nums">{formatTaka(inc.amount)}</TableCell>
                      </TableRow>
                    ))}
                    {report.income_breakdown.length === 0 && (
                      <TableRow><TableCell colSpan={2} className="text-center text-muted-foreground text-xs font-medium py-8">No income recorded this month</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Expense */}
            <Card className="bg-card border border-border overflow-hidden">
              <CardHeader className="pb-3 border-b border-border bg-surface-sunken/50">
                <CardTitle className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <TrendingDown size={15} strokeWidth={2} className="text-[var(--danger-text)]" /> Expense Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableBody>
                    {report.expense_breakdown.map((exp, i) => (
                      <TableRow key={i} className="border-border">
                        <TableCell className="capitalize text-xs font-medium text-muted-foreground">{exp.category.replace('_', ' ')}</TableCell>
                        <TableCell className="text-right font-mono font-semibold text-[var(--danger-text)] tabular-nums">{formatTaka(exp.amount)}</TableCell>
                      </TableRow>
                    ))}
                    {report.expense_breakdown.length === 0 && (
                      <TableRow><TableCell colSpan={2} className="text-center text-muted-foreground text-xs font-medium py-8">No expenses recorded this month</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
