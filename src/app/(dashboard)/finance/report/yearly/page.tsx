'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Search, Printer, BarChart2, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import { getDhakaYearMonth } from '@/lib/date-utils';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import { generateYearlyReportHtml } from '@/lib/finance-receipt-template';
import { printHtml } from '@/lib/print-utils';
import { YearlyReport } from '@/types/finance';
import { createClient } from '@/lib/supabase/client';
import { getCachedAccountantName } from '@/lib/cache/master-data-cache';


export default function YearlyReportPage() {
  const [report, setReport] = useState<YearlyReport | null>(null);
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

  const currentYear = getDhakaYearMonth().year;

  const [form, setForm] = useState({
    year: currentYear.toString(),
  });
  const reqSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const loadReport = async () => {
    if (!form.year) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqSeq = ++reqSeqRef.current;

    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/finance/report/yearly?year=${encodeURIComponent(form.year)}`, {
        signal: controller.signal,
      });
      let data: { success?: boolean; data?: YearlyReport; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; data?: YearlyReport; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }

      if (reqSeq !== reqSeqRef.current) return;
      if (res.ok && data.success && data.data) {
        setReport(data.data);
      } else {
        const msg = data.error || `Failed to fetch yearly report (${res.status})`;
        setLoadError(msg);
        setReport(null);
        toast.error(msg);
      }
    } catch (err: unknown) {
      if (reqSeq !== reqSeqRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = "Unable to load yearly report. Please check your connection and try again.";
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
    if (form.year && /^\d{4}$/.test(form.year.trim())) {
      void loadReport();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.year]);

  const handlePrint = () => {
    if (!report) return;
    const html = generateYearlyReportHtml(report, {
      school: schoolInfo || undefined
    });
    printHtml(html);
  };

  return (
    <div className="space-y-6 print:m-0 print:p-0">
      <div className="print:hidden">
        <PageHeader
          icon={BarChart2}
          title="Yearly Financial Report"
          actions={
            <div className="inline-flex items-center rounded-lg bg-surface-sunken p-1 gap-0.5 text-xs font-medium">
              <Link
                href="/finance/report/monthly"
                className="rounded-md px-3 py-1.5 text-text-secondary hover:text-foreground transition-colors"
              >
                Monthly
              </Link>
              <span className="rounded-md bg-card px-3 py-1.5 text-foreground border border-border">
                Yearly
              </span>
            </div>
          }
        />
      </div>

      {/* Filters */}
      <Card className="print:hidden border border-border">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <div className="space-y-1.5 w-full md:w-36">
            <Label className="text-muted-foreground font-semibold px-0.5">Year</Label>
            <Select value={form.year} onValueChange={(v) => setForm({ ...form, year: v })}>
              <SelectTrigger className="font-semibold text-foreground shadow-none">
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                {[currentYear - 4, currentYear - 3, currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={loadReport} disabled={loading} size="sm" className="w-full md:w-auto">
            {loading ? <Loader2 size={15} strokeWidth={2} className="mr-2 animate-spin" /> : <Search size={15} strokeWidth={2} className="mr-2" />}
            Generate
          </Button>
          <Button onClick={handlePrint} variant="outline" size="sm" className="w-full md:w-auto md:ml-auto border-border bg-background hover:bg-surface-hover text-foreground shadow-none" disabled={!report}>
            <Printer size={15} strokeWidth={2} className="mr-2" /> Print
          </Button>
        </CardContent>
      </Card>

      {/* Report View */}
      {loading ? (
        <div className="flex justify-center p-12"><Loader2 size={32} strokeWidth={1.5} className="animate-spin text-muted-foreground/40" /></div>
      ) : loadError ? (
        <Card className="print:hidden bg-card border border-[var(--danger-border)]">
          <CardContent className="py-12 px-4 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 mx-auto text-[var(--danger-text)] opacity-80" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">Could not load yearly financial report</p>
              <p className="text-xs text-muted-foreground">{loadError}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadReport()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : report ? (
        <div className="print:block bg-card text-foreground border border-border rounded-2xl p-4 sm:p-6 space-y-6 shadow-[var(--shadow-card)] print:border-0 print:shadow-none print:p-0 print:rounded-none">
          <div className="text-center border-b border-border pb-4 mb-6">
            <h2 className="text-xl font-medium text-foreground tracking-tight">Yearly Financial Report</h2>
            <p className="text-muted-foreground font-semibold mt-1 text-sm">Year: {report.year}</p>
          </div>

          {/* Top KPI Strip */}
          <div className="bg-card border border-border rounded-2xl grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border mb-8 shadow-none">
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[13px] text-muted-foreground font-semibold mb-1">Starting Bal.</p>
              <p className="kpi-value text-xl font-sans font-semibold text-foreground tabular-nums">{formatTaka(report.start_balance)}</p>
            </div>
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[13px] text-muted-foreground font-semibold mb-1">Total Income</p>
              <p className="kpi-value text-xl font-sans font-semibold text-foreground tabular-nums">{formatTaka(report.total_income)}</p>
            </div>
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[13px] text-muted-foreground font-semibold mb-1">Total Expense</p>
              <p className={`kpi-value text-xl font-sans font-semibold tabular-nums ${report.total_expense > 0 ? 'text-[var(--danger-text)]' : 'text-foreground'}`}>{formatTaka(report.total_expense)}</p>
            </div>
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[13px] text-muted-foreground font-semibold mb-1">Net Balance</p>
              <p className={`kpi-value text-xl font-sans font-semibold tabular-nums ${report.net_balance >= 0 ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>
                {report.net_balance > 0 ? '+' : ''}{formatTaka(report.net_balance)}
              </p>
            </div>
          </div>

          {/* Month by Month Breakdown */}
          <div className="space-y-4">
            <h3 className="text-[13px] font-medium text-muted-foreground border-b border-border pb-2">Monthly Breakdown</h3>
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className="py-3">Month</TableHead>
                  <TableHead className="py-3 text-right">Income</TableHead>
                  <TableHead className="py-3 text-right">Expense</TableHead>
                  <TableHead className="py-3 text-right">Net Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.monthly_summary.map((m, i) => (
                  <TableRow key={i} className="border-border">
                    <TableCell className="font-semibold text-[13px] text-muted-foreground">{getMonthName(m.month)}</TableCell>
                    <TableCell className={`text-right font-mono font-semibold tabular-nums ${m.income > 0 ? 'text-foreground' : 'text-text-muted'}`}>{m.income > 0 ? `+${formatTaka(m.income)}` : formatTaka(m.income)}</TableCell>
                    <TableCell className={`text-right font-mono font-semibold tabular-nums ${m.expense > 0 ? 'text-[var(--danger-text)]' : 'text-text-muted'}`}>{m.expense > 0 ? formatTaka(-m.expense) : formatTaka(0)}</TableCell>
                    <TableCell className={`text-right font-mono font-semibold tabular-nums ${m.balance > 0 ? 'text-foreground' : m.balance < 0 ? 'text-[var(--danger-text)]' : 'text-text-muted'}`}>
                      {m.balance > 0 ? '+' : ''}{formatTaka(m.balance)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-surface-sunken hover:bg-surface-hover border-border">
                  <TableCell className="font-semibold text-[13px] text-foreground">Total</TableCell>
                  <TableCell className="text-right font-semibold font-mono tabular-nums text-foreground">{formatTaka(report.total_income)}</TableCell>
                  <TableCell className={`text-right font-semibold font-mono tabular-nums ${report.total_expense > 0 ? 'text-[var(--danger-text)]' : 'text-foreground'}`}>{report.total_expense > 0 ? formatTaka(-report.total_expense) : formatTaka(0)}</TableCell>
                  <TableCell className={`text-right font-semibold font-mono tabular-nums text-base tracking-tight ${report.net_balance >= 0 ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>
                    {formatTaka(report.net_balance)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
