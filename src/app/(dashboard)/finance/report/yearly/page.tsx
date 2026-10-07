'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Search, Printer } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import { generateYearlyReportHtml } from '@/lib/finance-receipt-template';
import { printHtml } from '@/lib/print-utils';
import { YearlyReport } from '@/types/finance';
import { createClient } from '@/lib/supabase/client';


export default function YearlyReportPage() {
  const [report, setReport] = useState<YearlyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [schoolInfo, setSchoolInfo] = useState<{name: string, address: string, phone: string, logo_url?: string} | null>(null);

  const currentYear = new Date().getFullYear();

  const [form, setForm] = useState({
    year: currentYear.toString(),
  });

  const loadReport = async () => {
    if (!form.year) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/finance/report/yearly?year=${form.year}`);
      const data = await res.json();
      
      if (data.success) {
        setReport(data.data);
      } else {
        toast.error(data.error || "Failed to fetch report");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
    const fetchSchoolInfo = async () => {
      const supabase = createClient();
      const { data } = await supabase.from('school_info').select('name, address, phone, logo_url').limit(1).single();
      if (data) setSchoolInfo(data);
    };
    fetchSchoolInfo();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
          icon={Printer}
          title="Yearly Financial Report"
          subtitle="Annual overview of the school's financial performance and audits."
        />
      </div>

      {/* Funnels */}
      <Card className="print:hidden border border-border rounded-xl shadow-none">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-4">
          <div className="space-y-1 w-full md:w-1/4">
            <Label className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest px-1">Active Academic Year</Label>
            <Input type="number" value={form.year} onChange={e => setForm({...form, year: e.target.value})} className="h-11 rounded-xl bg-muted border-0 font-bold text-foreground focus-visible:ring-1 focus-visible:ring-ring/30 shadow-none" />
          </div>
          <Button onClick={loadReport} disabled={loading} className="w-full md:w-auto h-11 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold shadow-none px-6">
            {loading ? <Loader2 size={16} strokeWidth={2} className="mr-2 animate-spin" /> : <Search size={16} strokeWidth={2} className="mr-2" />}
            Generate Report
          </Button>
          <Button onClick={handlePrint} variant="outline" className="w-full md:w-auto md:ml-auto h-11 rounded-xl border-border bg-background hover:bg-muted text-foreground font-bold shadow-none px-6" disabled={!report}>
            <Printer size={16} strokeWidth={2} className="mr-2" /> Print Report
          </Button>
        </CardContent>
      </Card>

      {/* Report View */}
      {loading ? (
        <div className="flex justify-center p-12"><Loader2 size={32} strokeWidth={1.5} className="animate-spin text-muted-foreground/40" /></div>
      ) : report ? (
        <div className="print:block bg-card text-black space-y-6 pt-4 rounded-xl print:rounded-none">
          <div className="text-center border-b border-border pb-4 mb-6">
            <h2 className="text-xl font-bold text-foreground tracking-wider">ANNUAL FINANCE REPORT</h2>
            <p className="text-muted-foreground font-bold mt-1 text-sm">Year: {report.year}</p>
          </div>

          {/* Top KPI Strip */}
          <div className="bg-card border border-border rounded-lg grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border mb-8 shadow-none">
             <div className="p-5 text-center flex flex-col justify-center items-center">
                 <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Starting Bal.</p>
                 <p className="text-xl font-display font-semibold text-foreground tabular-nums">{formatTaka(report.start_balance)}</p>
             </div>
             <div className="p-5 text-center flex flex-col justify-center items-center">
                 <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Total Income</p>
                 <p className="text-xl font-display font-semibold text-foreground tabular-nums">{formatTaka(report.total_income)}</p>
             </div>
             <div className="p-5 text-center flex flex-col justify-center items-center">
                 <p className="text-[11px] uppercase tracking-wider text-red-600 font-semibold mb-1">Total Expense</p>
                 <p className="text-xl font-display font-semibold text-red-600 tabular-nums">{formatTaka(report.total_expense)}</p>
             </div>
             <div className="p-5 text-center flex flex-col justify-center items-center">
                 <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Net Profit / Loss</p>
                 <p className={`text-xl font-display font-semibold tabular-nums ${report.net_balance >= 0 ? 'text-foreground' : 'text-red-600'}`}>
                    {report.net_balance >= 0 ? '+' : ''}{formatTaka(report.net_balance)}
                 </p>
             </div>
          </div>

          {/* Month by Month Breakdown */}
          <div className="space-y-4">
              <h3 className="text-[12px] font-bold uppercase tracking-widest text-muted-foreground border-b border-border pb-2">Monthly Breakdown</h3>
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                     <TableHead className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold py-3">Month</TableHead>
                     <TableHead className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold py-3 text-right">Income</TableHead>
                     <TableHead className="text-[10px] uppercase tracking-widest text-red-600 font-bold py-3 text-right">Expense</TableHead>
                     <TableHead className="text-[10px] uppercase tracking-widest text-foreground font-bold py-3 text-right">Net Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.monthly_summary.map((m, i) => (
                    <TableRow key={i} className="border-border">
                      <TableCell className="font-bold text-[11px] text-muted-foreground">{getMonthName(m.month)}</TableCell>
                      <TableCell className="text-right text-foreground font-mono font-bold">+{formatTaka(m.income)}</TableCell>
                      <TableCell className="text-right text-red-600 font-mono font-bold">-{formatTaka(m.expense)}</TableCell>
                      <TableCell className={`text-right font-mono font-bold ${m.balance >= 0 ? 'text-foreground' : 'text-red-600'}`}>
                         {m.balance >= 0 ? '+' : ''}{formatTaka(m.balance)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/30 hover:bg-muted/30 border-border">
                      <TableCell className="font-bold text-[11px] text-foreground uppercase tracking-widest">Total</TableCell>
                      <TableCell className="text-right font-semibold font-mono text-foreground">{formatTaka(report.total_income)}</TableCell>
                      <TableCell className="text-right font-semibold font-mono text-red-600">{formatTaka(report.total_expense)}</TableCell>
                      <TableCell className={`text-right font-semibold font-mono text-base tracking-tight ${report.net_balance >= 0 ? 'text-foreground' : 'text-red-600'}`}>
                         {formatTaka(report.net_balance)}
                      </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
          </div>
          
          <style dangerouslySetInnerHTML={{__html: `
            @media print {
              body * { visibility: hidden; }
              .print\\:block, .print\\:block * { visibility: visible; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif; }
              .print\\:block { position: absolute; left: 0; top: 0; background: white; margin: 0; padding: 20px; width: 100%; box-shadow: none; border: none; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif; }
              .print\\:block .font-display { font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif !important; }
              .print\\:block td:not(:first-child), .print\\:block .tabular-nums { font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif !important; font-variant-numeric: tabular-nums; }
            }
          `}} />
        </div>
      ) : null}
    </div>
  );
}
