'use client';

import { useEffect, useState } from 'react';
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
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { sanitizeInstitutionalPhone } from '@/lib/utils';
import { generateYearlyReportHtml } from '@/lib/finance-receipt-template';
import { printHtml } from '@/lib/print-utils';
import { YearlyReport } from '@/types/finance';
import { createClient } from '@/lib/supabase/client';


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
  } | null>(null);

  const currentYear = new Date().getFullYear();

  const [form, setForm] = useState({
    year: currentYear.toString(),
  });

  const loadReport = async () => {
    if (!form.year) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/finance/report/yearly?year=${encodeURIComponent(form.year)}`);
      let data: { success?: boolean; data?: YearlyReport; error?: string } = {};
      try {
        data = (await res.json()) as { success?: boolean; data?: YearlyReport; error?: string };
      } catch {
        data = { success: false, error: `Server returned status ${res.status}` };
      }

      if (res.ok && data.success && data.data) {
        setReport(data.data);
      } else {
        const msg = data.error || `Failed to fetch yearly report (${res.status})`;
        setLoadError(msg);
        setReport(null);
        toast.error(msg);
      }
    } catch {
      const msg = "Unable to load yearly report. Please check your connection and try again.";
      setLoadError(msg);
      setReport(null);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fetchSchoolInfo = async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('school_info')
        .select('name, address, phone, email, established_year, logo_url, website, principal_name')
        .limit(1)
        .maybeSingle();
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
            <div className="inline-flex items-center rounded-lg border border-border bg-surface-sunken p-1 gap-0.5 text-xs font-medium">
              <Link
                href="/finance/report/monthly"
                className="rounded-md px-3 py-1.5 text-text-secondary hover:text-foreground transition-colors"
              >
                Monthly
              </Link>
              <span className="rounded-md bg-card px-3 py-1.5 text-foreground shadow-xs border border-border/70">
                Yearly
              </span>
            </div>
          }
        />
      </div>

      {/* Filters */}
      <Card className="print:hidden border border-border rounded-lg shadow-none">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <div className="space-y-1.5 w-full md:w-36">
            <Label className="text-xs text-muted-foreground font-semibold px-0.5">Year</Label>
            <Select value={form.year} onValueChange={(v) => setForm({ ...form, year: v })}>
              <SelectTrigger className="h-9 bg-background border-border font-semibold text-foreground shadow-none">
                <SelectValue placeholder="Select Year" />
              </SelectTrigger>
              <SelectContent>
                {[currentYear - 4, currentYear - 3, currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={loadReport} disabled={loading} size="sm" className="w-full md:w-auto h-9">
            {loading ? <Loader2 size={15} strokeWidth={2} className="mr-2 animate-spin" /> : <Search size={15} strokeWidth={2} className="mr-2" />}
            Generate
          </Button>
          <Button onClick={handlePrint} variant="outline" size="sm" className="w-full md:w-auto md:ml-auto h-9 border-border bg-background hover:bg-muted text-foreground shadow-none" disabled={!report}>
            <Printer size={15} strokeWidth={2} className="mr-2" /> Print
          </Button>
        </CardContent>
      </Card>

      {/* Report View */}
      {loading ? (
        <div className="flex justify-center p-12"><Loader2 size={32} strokeWidth={1.5} className="animate-spin text-muted-foreground/40" /></div>
      ) : loadError ? (
        <Card className="print:hidden bg-card rounded-lg border border-[var(--danger-border)] shadow-none">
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
        <div className="print:block bg-card text-foreground space-y-6 pt-4 rounded-lg print:rounded-none">
          <div className="text-center border-b border-border pb-4 mb-6">
            <h2 className="text-xl font-bold text-foreground tracking-tight">Yearly Financial Report</h2>
            <p className="text-muted-foreground font-bold mt-1 text-sm">Year: {report.year}</p>
          </div>

          {/* Top KPI Strip */}
          <div className="bg-card border border-border rounded-lg grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border mb-8 shadow-none">
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Starting Bal.</p>
              <p className="kpi-value text-xl font-sans font-semibold text-foreground tabular-nums">{formatTaka(report.start_balance)}</p>
            </div>
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Total Income</p>
              <p className="kpi-value text-xl font-sans font-semibold text-foreground tabular-nums">{formatTaka(report.total_income)}</p>
            </div>
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[11px] uppercase tracking-wider text-[var(--danger-text)] font-semibold mb-1">Total Expense</p>
              <p className="kpi-value text-xl font-sans font-semibold text-[var(--danger-text)] tabular-nums">{formatTaka(report.total_expense)}</p>
            </div>
            <div className="p-5 text-center flex flex-col justify-center items-center">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Net Balance</p>
              <p className={`kpi-value text-xl font-sans font-semibold tabular-nums ${report.net_balance >= 0 ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>
                {report.net_balance > 0 ? '+' : ''}{formatTaka(report.net_balance)}
              </p>
            </div>
          </div>

          {/* Month by Month Breakdown */}
          <div className="space-y-4">
            <h3 className="text-[12px] font-bold uppercase tracking-widest text-muted-foreground border-b border-border pb-2">Monthly Breakdown</h3>
            <Table>
              <TableHeader>
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className=" tracking-widest py-3">Month</TableHead>
                  <TableHead className=" tracking-widest py-3 text-right">Income</TableHead>
                  <TableHead className=" tracking-widest text-[var(--danger-text)] py-3 text-right">Expense</TableHead>
                  <TableHead className=" tracking-widest py-3 text-right">Net Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.monthly_summary.map((m, i) => (
                  <TableRow key={i} className="border-border">
                    <TableCell className="font-bold text-[11px] text-muted-foreground">{getMonthName(m.month)}</TableCell>
                    <TableCell className="text-right text-foreground font-mono font-bold">{m.income > 0 ? `+${formatTaka(m.income)}` : formatTaka(m.income)}</TableCell>
                    <TableCell className="text-right text-[var(--danger-text)] font-mono font-bold">{m.expense > 0 ? `-${formatTaka(m.expense)}` : formatTaka(m.expense)}</TableCell>
                    <TableCell className={`text-right font-mono font-bold ${m.balance >= 0 ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>
                      {m.balance > 0 ? '+' : ''}{formatTaka(m.balance)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-muted/30 hover:bg-muted/30 border-border">
                  <TableCell className="font-bold text-[11px] text-foreground uppercase tracking-widest">Total</TableCell>
                  <TableCell className="text-right font-semibold font-mono text-foreground">{formatTaka(report.total_income)}</TableCell>
                  <TableCell className="text-right font-semibold font-mono text-[var(--danger-text)]">{formatTaka(report.total_expense)}</TableCell>
                  <TableCell className={`text-right font-semibold font-mono text-base tracking-tight ${report.net_balance >= 0 ? 'text-foreground' : 'text-[var(--danger-text)]'}`}>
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
