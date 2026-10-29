'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { createClient } from '@/lib/supabase/client';
import { CLASS_COLUMNS } from '@/lib/supabase/select-columns';
import { Loader2 as SpinnerGap, Search as MagnifyingGlass, AlertTriangle, ExternalLink as ArrowSquareOut, Bell } from "lucide-react";
import { formatTaka, getMonthName } from '@/lib/finance-utils';
import Link from 'next/link';

export default function OverdueTuitionPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [classes, setClasses] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [overdueList, setOverdueList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingReminders, setSendingReminders] = useState<string[]>([]);

  const searchParams = useSearchParams();
  const currentYear = new Date().getFullYear();

  const [selectedClass, setSelectedClass] = useState(searchParams.get('class_name') || 'all');
  const [month, setMonth] = useState(searchParams.get('month') || 'all');
  const [year, setYear] = useState(searchParams.get('year') || currentYear.toString());

  const supabase = createClient();

  useEffect(() => {
    const fetchClasses = async () => {
      const { data } = await supabase.from('classes').select(CLASS_COLUMNS).order('numeric_value');
      if (data) setClasses(data);
    };
    fetchClasses();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadOverdue = useCallback(async () => {
    if (!month || !year) { toast.error("Month and year are required"); return; }
    setLoading(true);
    try {
      let url = `/api/finance/tuition/overdue?month=${month}&year=${year}`;
      if (selectedClass !== 'all') url += `&class_name=${selectedClass}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) setOverdueList(data.data);
      else toast.error(data.error || "Failed to fetch list");
    } catch {
      toast.error("An error occurred");
    } finally {
      setLoading(false);
    }
  }, [month, year, selectedClass]);

  // Auto-run the query on first load so the dashboard link lands on real data.
  useEffect(() => {
    void loadOverdue();
  }, [loadOverdue]);

  const sendReminder = async (studentId: string, outstanding: number) => {
    if (!studentId) return;
    setSendingReminders(prev => [...prev, studentId]);
    try {
      const res = await fetch("/api/finance/tuition/overdue/remind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          outstanding,
          monthName: month === 'all' ? 'All Months' : getMonthName(Number(month))
        })
      });
      const data = await res.json();
      if (data.success) {
        toast.success("SMS Reminder sent successfully!");
      } else {
        toast.error(data.error || "Failed to send SMS reminder");
      }
    } catch {
      toast.error("Failed to send reminder");
    } finally {
      setSendingReminders(prev => prev.filter(id => id !== studentId));
    }
  };

  const totalOutstanding = overdueList.reduce((s, item) => s + (item.outstanding || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        icon={AlertTriangle}
        title="Overdue Tuition"
        subtitle="Identify students with pending tuition fees and manage payment recovery."
      />

      {/* Funnels */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <div className="space-y-1.5 w-full md:w-48">
            <Label className="text-xs font-semibold text-muted-foreground px-0.5">Class</Label>
            <Select value={selectedClass} onValueChange={setSelectedClass}>
              <SelectTrigger className="h-9 border border-input bg-card font-medium text-foreground focus:ring-1 focus:ring-ring/30 shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent className="border-border rounded-lg shadow-md">
                <SelectItem value="all" className="rounded-md font-medium">All Classes</SelectItem>
                {classes.map(c => <SelectItem key={c.id} value={c.name} className="rounded-md font-medium">{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 w-full md:w-40">
            <Label className="text-xs font-semibold text-muted-foreground px-0.5">Month</Label>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="h-9 border border-input bg-card font-medium text-foreground focus:ring-1 focus:ring-ring/30 shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent className="border-border rounded-lg shadow-md">
                <SelectItem value="all" className="rounded-md font-medium">All Months (All-Time)</SelectItem>
                {Array.from({length: 12}, (_, i) => i + 1).map(m => (
                  <SelectItem key={m} value={m.toString()} className="rounded-md font-medium">{getMonthName(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 w-full md:w-32">
            <Label className="text-xs font-semibold text-muted-foreground px-0.5">Year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="h-9 border border-input bg-card font-medium text-foreground focus:ring-1 focus:ring-ring/30 shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent className="border-border rounded-lg shadow-md">
                {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                  <SelectItem key={y} value={y.toString()} className="rounded-md font-medium">{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={loadOverdue} disabled={loading} className="w-full md:w-auto h-9 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-none px-4">
            {loading ? <SpinnerGap size={15} strokeWidth={2} className="mr-2 animate-spin" /> : <MagnifyingGlass size={15} strokeWidth={2.5} className="mr-2" />}
            Search
          </Button>
          {overdueList.length > 0 && (
            <div className="w-full md:w-auto md:ml-auto flex items-center justify-center md:justify-start gap-2 bg-destructive/10 border border-destructive/20 px-3 py-2 rounded-md mt-2 md:mt-0">
              <AlertTriangle size={15} strokeWidth={2.5} className="text-destructive" />
              <span className="text-xs font-semibold text-destructive">
                {overdueList.length} student(s) • {formatTaka(totalOutstanding)}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* List */}
      <Card className="bg-card rounded-lg border border-border shadow-none overflow-hidden">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center p-12"><SpinnerGap size={24} strokeWidth={2} className="animate-spin text-muted-foreground/40" /></div>
          ) : overdueList.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <AlertTriangle size={48} strokeWidth={1.5} className="mx-auto mb-3 text-muted-foreground/40" />
              <p className="font-bold">No overdue students found</p>
              <p className="text-xs text-muted-foreground mt-1">All student accounts are currently up to date for this selection.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30 border-border hover:bg-muted/30">
                  <TableHead className="tracking-widest">Student</TableHead>
                  <TableHead className="tracking-widest">Class</TableHead>
                  <TableHead className="tracking-widest text-right">Due</TableHead>
                  <TableHead className="tracking-widest text-right">Paid</TableHead>
                  <TableHead className="tracking-widest text-right">Outstanding</TableHead>
                  <TableHead className="tracking-widest text-right">Days</TableHead>
                  <TableHead className="w-48"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overdueList.map((item, idx) => (
                  <TableRow key={item.student_info?.id || item.student_id || `overdue-row-${idx}`} className="border-border hover:bg-muted/30">
                    <TableCell>
                      <p className="font-bold text-sm text-foreground">{item.student_info?.name || 'Unknown Student'}</p>
                      <p className="text-[10px] font-bold text-muted-foreground/60">Roll: {item.student_info?.roll || 'N/A'}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 shadow-none">{item.class_name}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-foreground text-sm">{formatTaka(item.amount_due)}</TableCell>
                    <TableCell className="text-right font-mono font-bold text-muted-foreground text-sm">{formatTaka(item.amount_paid)}</TableCell>
                    <TableCell className="text-right font-mono font-semibold text-destructive text-sm">{formatTaka(item.outstanding)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline" className={`border-0 uppercase tracking-widest font-bold shadow-none px-2 py-0.5 text-[10px] ${item.days_overdue > 30 ? 'bg-[#FBE9E6] text-[#A32D22]' : 'bg-[#FBF1DC] text-[#7A4F00]'}`}>
                        {item.days_overdue}d
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center gap-2 justify-end">
                        <Button size="sm" variant="outline" onClick={() => sendReminder(item.student_info?.id, item.outstanding)} 
 disabled={sendingReminders.includes(item.student_info?.id)}
 className="h-8 px-3 rounded-lg border-border bg-card hover:bg-muted text-foreground shadow-none text-[10px] gap-1.5"
 >
                          {sendingReminders.includes(item.student_info?.id) ? (
                            <SpinnerGap size={12} strokeWidth={2} className="animate-spin text-muted-foreground" />
                          ) : (
                            <Bell size={12} strokeWidth={2} />
                          )}
                          Remind
                        </Button>
                        <Link href={`/finance/tuition/collect?student_id=${item.student_info?.id}`}>
                          <Button size="sm" variant="outline" className="h-8 px-3 border-border bg-card hover:bg-muted text-foreground shadow-none text-[10px] gap-1.5">
                            Collect <ArrowSquareOut className="w-3 h-3" />
                          </Button>
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
