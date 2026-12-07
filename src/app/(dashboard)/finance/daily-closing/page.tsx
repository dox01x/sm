'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { printHtml } from '@/lib/print-utils';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { formatTaka, formatCurrency } from '@/lib/finance-utils';
import { formatDhakaDate, getDhakaDateString } from '@/lib/date-utils';
import { generateDailyClosingHtml } from '@/lib/finance-receipt-template';
import { Loader2, RefreshCw, Printer, Banknote, CreditCard, Smartphone, Receipt, TrendingDown, Users, CalendarDays, Sun, Lock, Unlock } from "lucide-react";
import { createClient } from '@/lib/supabase/client';
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";

interface MethodBreakdownBucket {
  income?: number;
  expense?: number;
}

interface DailyClosingTuitionItem {
  student: string;
  class: string;
  receipt: string;
  method?: string | null;
  amount: number | string;
}

interface DailyClosingExpenseItem {
  category: string;
  description: string;
  amount: number | string;
}

interface DailyClosingSalaryItem {
  staff: string;
  slip: string;
  amount: number | string;
}

interface DailyClosingData {
  date: string;
  tuition_collected: number;
  tuition_count: number;
  total_expense: number;
  salary_paid: number;
  net_cash_in_hand: number;
  method_breakdown?: {
    cash?: MethodBreakdownBucket;
    bank?: MethodBreakdownBucket;
    mobile_banking?: MethodBreakdownBucket;
  };
  tuition_payments?: DailyClosingTuitionItem[];
  expenses?: DailyClosingExpenseItem[];
  salary_payments?: DailyClosingSalaryItem[];
}

interface DailyClosingApiResponse {
  success?: boolean;
  data?: DailyClosingData;
  error?: string;
}

interface SchoolHeaderInfo {
  name: string;
  address: string;
  phone: string;
  email?: string;
  established_year?: string | number;
  logo_url?: string;
  website?: string;
  principal_name?: string;
}

interface DailyClosingSignoff {
  signedAt: string;
  physicalCash: number;
  variance: number;
  systemNetCash: number;
}

const BDT_DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

function loadDenomCountsForDate(targetDate: string): Record<number, number> {
  if (typeof window === 'undefined' || !targetDate) return {};
  try {
    const raw = window.sessionStorage.getItem(`daily-closing:${targetDate}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const next: Record<number, number> = {};
    for (const noteVal of BDT_DENOMINATIONS) {
      const val = Number(parsed[String(noteVal)] ?? 0);
      if (Number.isFinite(val) && val > 0) {
        next[noteVal] = Math.floor(val);
      }
    }
    return next;
  } catch {
    return {};
  }
}

function saveDenomCountsForDate(targetDate: string, counts: Record<number, number>): void {
  if (typeof window === 'undefined' || !targetDate) return;
  try {
    const hasAny = Object.values(counts).some((v) => Number(v) > 0);
    if (!hasAny) {
      window.sessionStorage.removeItem(`daily-closing:${targetDate}`);
    } else {
      window.sessionStorage.setItem(`daily-closing:${targetDate}`, JSON.stringify(counts));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function loadSignoffForDate(targetDate: string): DailyClosingSignoff | null {
  if (typeof window === 'undefined' || !targetDate) return null;
  try {
    const raw = window.localStorage.getItem(`daily-closing-signoff:${targetDate}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyClosingSignoff>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.signedAt !== 'string') return null;
    return {
      signedAt: parsed.signedAt,
      physicalCash: Number(parsed.physicalCash) || 0,
      variance: Number(parsed.variance) || 0,
      systemNetCash: Number(parsed.systemNetCash) || 0,
    };
  } catch {
    return null;
  }
}

function saveSignoffForDate(targetDate: string, record: DailyClosingSignoff | null): void {
  if (typeof window === 'undefined' || !targetDate) return;
  try {
    if (!record) {
      window.localStorage.removeItem(`daily-closing-signoff:${targetDate}`);
    } else {
      window.localStorage.setItem(`daily-closing-signoff:${targetDate}`, JSON.stringify(record));
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export default function DailyClosingPage() {
  const [date, setDate] = useState(() => getDhakaDateString());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<DailyClosingData | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<SchoolHeaderInfo | null>(null);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});
  const [signoff, setSignoff] = useState<DailyClosingSignoff | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const todayStr = getDhakaDateString();

  // Synchronize persisted denomination counts and signoff status whenever active date changes
  useEffect(() => {
    setDenomCounts(loadDenomCountsForDate(date));
    setSignoff(loadSignoffForDate(date));
  }, [date]);

  const updateDenomCount = (noteVal: number, parsed: number) => {
    if (signoff) return;
    setDenomCounts((prev) => {
      const next = { ...prev, [noteVal]: parsed };
      saveDenomCountsForDate(date, next);
      return next;
    });
  };

  const clearDenomCounts = () => {
    if (signoff) return;
    setDenomCounts({});
    saveDenomCountsForDate(date, {});
  };

  const handleSignOff = (physicalCash: number, systemNetCash: number, variance: number) => {
    const record: DailyClosingSignoff = {
      signedAt: new Date().toISOString(),
      physicalCash,
      variance,
      systemNetCash,
    };
    saveSignoffForDate(date, record);
    setSignoff(record);
    toast.success("Daily cash closing signed off and locked.");
  };

  const handleUnlockSignOff = () => {
    saveSignoffForDate(date, null);
    setSignoff(null);
    toast.info("Daily closing unlocked for editing.");
  };

  const loadData = useCallback(async (targetDate: string) => {
    if (!targetDate) {
      toast.error("Select a date");
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqId = ++requestIdRef.current;

    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 25000);

    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/finance/daily-closing?date=${encodeURIComponent(targetDate)}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      let result: DailyClosingApiResponse = {};
      try {
        result = (await res.json()) as DailyClosingApiResponse;
      } catch {
        result = { success: false, error: `Server returned status ${res.status}` };
      }
      if (reqId !== requestIdRef.current) return;
      if (res.ok && result.success && result.data) {
        setData(result.data);
      } else {
        const message = result.error || `Failed to load daily closing data (${res.status})`;
        setLoadError(message);
        setData(null);
        toast.error(message);
      }
    } catch (err: unknown) {
      if (reqId !== requestIdRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError' && !timedOut) return;
      const message = timedOut
        ? "Request timed out while loading daily closing statement. Please retry."
        : "Unable to load daily closing data. Please check your connection and try again.";
      setLoadError(message);
      setData(null);
      toast.error(message);
    } finally {
      clearTimeout(timeoutId);
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const fetchSchoolInfo = async () => {
      const supabase = createClient();
      const { data: info } = await supabase
        .from('school_info')
        .select('name, address, phone, email, established_year, logo_url, website, principal_name')
        .limit(1)
        .maybeSingle();
      if (!cancelled && info) {
        setSchoolInfo({
          name: info.name,
          address: info.address,
          phone: info.phone,
          email: info.email || undefined,
          established_year: info.established_year || undefined,
          logo_url: info.logo_url || undefined,
          website: info.website || undefined,
          principal_name: info.principal_name || undefined,
        });
      }
    };

    let initialDate = getDhakaDateString();
    if (typeof window !== "undefined") {
      const paramDate = new URLSearchParams(window.location.search).get("date");
      if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
        initialDate = paramDate;
        setDate(paramDate);
      }
    }

    void fetchSchoolInfo();
    void loadData(initialDate);

    return () => {
      cancelled = true;
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
      setLoading(false);
    };
  }, [loadData]);

  const handlePrint = () => {
    if (!data) return;
    const countedTotal = BDT_DENOMINATIONS.reduce(
      (sum, noteVal) => sum + noteVal * (denomCounts[noteVal] || 0),
      0
    );
    const breakdown = BDT_DENOMINATIONS.filter((noteVal) => (denomCounts[noteVal] || 0) > 0).map(
      (noteVal) => ({
        denom: noteVal,
        count: denomCounts[noteVal] || 0,
        subtotal: noteVal * (denomCounts[noteVal] || 0),
      })
    );
    const html = generateDailyClosingHtml(
      {
        ...data,
        ...(countedTotal > 0
          ? {
              cash_denomination: {
                total_counted: countedTotal,
                variance: countedTotal - Number(data.net_cash_in_hand || 0),
                breakdown,
              },
            }
          : {}),
      },
      {
        school: schoolInfo || undefined,
      }
    );
    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader icon={Sun} title="Daily Cash Closing" />

      {/* Date Picker */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardContent className="p-4 flex flex-col md:flex-row items-stretch md:items-end gap-3">
          <div className="space-y-1.5 w-full md:max-w-xs">
            <Label htmlFor="daily-closing-date" className="text-xs font-semibold text-muted-foreground px-0.5">Select Date</Label>
            <Input
              id="daily-closing-date"
              name="daily_closing_date"
              aria-label="Select closing date"
              type="date"
              value={date}
              onChange={(e) => {
                const nextDate = e.target.value;
                setDate(nextDate);
                setDenomCounts(loadDenomCountsForDate(nextDate));
                setSignoff(loadSignoffForDate(nextDate));
                if (nextDate && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
                  void loadData(nextDate);
                }
              }}
              className="h-9 border border-input bg-card font-medium text-foreground focus-visible:ring-1 focus-visible:ring-ring/30 shadow-none"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadData(date)}
            disabled={loading}
            className="w-full md:w-auto min-h-[44px] md:min-h-0 md:h-9 rounded-md border-border bg-background hover:bg-muted text-foreground font-medium shadow-none px-3.5"
          >
            {loading ? <Loader2 size={15} strokeWidth={2} className="mr-1.5 animate-spin" /> : <RefreshCw size={14} strokeWidth={2} className="mr-1.5" />}
            Refresh
          </Button>
          {data && (
            <Button
              onClick={handlePrint}
              variant="outline"
              className="w-full md:w-auto md:ml-auto min-h-[44px] md:min-h-0 md:h-9 rounded-md border-border bg-background hover:bg-muted text-foreground font-medium shadow-none px-4"
            >
              <Printer size={15} strokeWidth={2} className="mr-2" /> Print Report
            </Button>
          )}
        </CardContent>
      </Card>

      {loading && (
        <div className="space-y-6" aria-busy="true">
          <div className="flex justify-center">
            <Skeleton className="h-7 w-56 rounded-full" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="bg-card rounded-lg p-5 border border-border shadow-none">
                <CardContent className="p-0 space-y-3">
                  <Skeleton className="h-10 w-10 rounded-md" />
                  <Skeleton className="h-7 w-32" />
                  <Skeleton className="h-3.5 w-24" />
                </CardContent>
              </Card>
            ))}
          </div>
          <Card className="bg-card rounded-lg border border-border shadow-none">
            <CardHeader className="pb-3 border-b border-border">
              <Skeleton className="h-4 w-48" />
            </CardHeader>
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            </CardContent>
          </Card>
          <Card className="bg-card rounded-lg border border-border shadow-none">
            <CardHeader className="pb-3 border-b border-border">
              <Skeleton className="h-4 w-64" />
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {Array.from({ length: 10 }).map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full rounded-lg" />
                ))}
              </div>
              <Skeleton className="h-10 w-full rounded-lg" />
            </CardContent>
          </Card>
          <span className="sr-only">Loading daily cash closing statement…</span>
        </div>
      )}

      {!loading && loadError && (
        <Card className="bg-card rounded-lg border border-border shadow-none">
          <CardContent className="py-14 text-center space-y-3">
            <CalendarDays size={36} strokeWidth={1.5} className="mx-auto text-destructive/70" />
            <div>
              <p className="font-semibold text-foreground">Could not load daily cash closing</p>
              <p className="text-xs text-muted-foreground mt-1">{loadError}</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadData(date)}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {!loading && !loadError && !data && (
        <div className="text-center py-16 text-muted-foreground bg-muted/30 rounded-lg border border-border">
          <CalendarDays size={40} strokeWidth={1.5} className="mx-auto mb-3 text-muted-foreground/40" />
          <p className="font-semibold text-foreground">No closing statement loaded</p>
          <p className="text-xs mt-1 text-muted-foreground">Select a date and click Refresh to load daily financial activity.</p>
        </div>
      )}

      {!loading && data && (
        <div className="space-y-6">
          {/* Date Header */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant="outline" className="px-3 py-1.5 text-xs font-semibold border-border text-muted-foreground shadow-none">
              <CalendarDays size={14} strokeWidth={2} className="mr-1.5 text-text-muted" />
              {formatDhakaDate(data.date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
            </Badge>
            {signoff && (
              <Badge variant="success" dot className="px-3 py-1.5 text-xs font-semibold">
                Signed Off · {formatDhakaDate(signoff.signedAt, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </Badge>
            )}
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="bg-card rounded-lg p-5 border border-border shadow-none">
              <CardContent className="p-0">
                <div className="flex items-start justify-between mb-3">
                  <div className="bg-muted/50 rounded-md p-2.5">
                    <Receipt className="h-5 w-5 text-foreground" strokeWidth={1.5} />
                  </div>
                </div>
                <div className="kpi-value text-2xl font-bold tracking-tight text-foreground tabular-nums">{formatCurrency(data.tuition_collected)}</div>
                <p className="text-xs text-muted-foreground mt-1 font-medium">Total Collection</p>
                <p className="text-xs text-text-muted mt-0.5">
                  {data.tuition_count} {data.tuition_count === 1 ? "receipt" : "receipts"} {data.date === todayStr ? "today" : "on this date"}
                </p>
              </CardContent>
            </Card>

            <Card className="bg-card rounded-lg p-5 border border-border shadow-none">
              <CardContent className="p-0">
                <div className="flex items-start justify-between mb-3">
                  <div className="bg-muted/50 rounded-md p-2.5">
                    <TrendingDown className="h-5 w-5 text-destructive" strokeWidth={1.5} />
                  </div>
                </div>
                <div className="kpi-value text-2xl font-bold tracking-tight text-destructive tabular-nums">{formatCurrency(data.total_expense)}</div>
                <p className="text-xs text-muted-foreground mt-1 font-medium">Total Expense</p>
              </CardContent>
            </Card>

            <Card className="bg-card rounded-lg p-5 border border-border shadow-none">
              <CardContent className="p-0">
                <div className="flex items-start justify-between mb-3">
                  <div className="bg-muted/50 rounded-md p-2.5">
                    <Users className="h-5 w-5 text-foreground" strokeWidth={1.5} />
                  </div>
                </div>
                <div className="kpi-value text-2xl font-bold tracking-tight text-foreground tabular-nums">{formatCurrency(data.salary_paid)}</div>
                <p className="text-xs text-muted-foreground mt-1 font-medium">Salary Paid</p>
              </CardContent>
            </Card>

            <Card className="bg-card rounded-lg p-5 border border-border shadow-none">
              <CardContent className="p-0">
                <div className="flex items-start justify-between mb-3">
                  <div className="bg-muted/50 rounded-md p-2.5">
                    <Banknote className="h-5 w-5 text-emerald-600" strokeWidth={1.5} />
                  </div>
                </div>
                <div className={`kpi-value text-2xl font-bold tracking-tight tabular-nums ${data.net_cash_in_hand >= 0 ? 'text-foreground' : 'text-destructive'}`}>
                  {formatCurrency(data.net_cash_in_hand)}
                </div>
                <p className="text-xs text-muted-foreground mt-1 font-medium">Net Cash In Hand</p>
                <p className="text-xs text-text-muted mt-0.5">Cash payments only</p>
              </CardContent>
            </Card>
          </div>

          {/* Method Breakdown */}
          <Card className="bg-card rounded-lg border border-border shadow-none">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Collection by Payment Method</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg border border-border">
                  <div className="w-9 h-9 bg-muted rounded-md flex items-center justify-center">
                    <Banknote size={18} strokeWidth={2} className="text-muted-foreground" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">Cash</p>
                    <p className="font-mono font-bold text-foreground text-sm">{formatTaka(data.method_breakdown?.cash?.income || 0)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg border border-border">
                  <div className="w-9 h-9 bg-muted rounded-md flex items-center justify-center">
                    <CreditCard size={18} strokeWidth={2} className="text-muted-foreground" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">Bank</p>
                    <p className="font-mono font-bold text-foreground text-sm">{formatTaka(data.method_breakdown?.bank?.income || 0)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg border border-border">
                  <div className="w-9 h-9 bg-muted rounded-md flex items-center justify-center">
                    <Smartphone size={18} strokeWidth={2} className="text-muted-foreground" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">Mobile</p>
                    <p className="font-mono font-bold text-foreground text-sm">{formatTaka(data.method_breakdown?.mobile_banking?.income || 0)}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* BDT Physical Cash Denomination Counter */}
          {(() => {
            const countedTotal = BDT_DENOMINATIONS.reduce(
              (sum, noteVal) => sum + noteVal * (denomCounts[noteVal] || 0),
              0
            );
            const expectedCash = Number(data.net_cash_in_hand || 0);
            const variance = countedTotal - expectedCash;
            const hasCount = countedTotal > 0;
            return (
              <Card className="bg-card rounded-lg border border-border shadow-none">
                <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Banknote size={15} className="text-primary" /> Cash Drawer Denomination Counter (BDT)
                    </CardTitle>
                    {signoff && (
                      <Badge variant="success" dot className="text-[11px]">
                        Locked · {formatDhakaDate(signoff.signedAt, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {!signoff && hasCount && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={clearDenomCounts}
                        className="text-xs h-7"
                      >
                        Clear Counter
                      </Button>
                    )}
                    {signoff ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleUnlockSignOff}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Unlock size={13} strokeWidth={2} />
                        Unlock
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => handleSignOff(countedTotal, expectedCash, variance)}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Lock size={13} strokeWidth={2} />
                        Sign Off &amp; Lock Closing
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="pt-4 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {BDT_DENOMINATIONS.map((noteVal) => {
                      const qty = denomCounts[noteVal] || 0;
                      const inputId = `denom-${noteVal}`;
                      return (
                        <div key={noteVal} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-2">
                          <label htmlFor={inputId} className="font-mono text-xs font-bold text-foreground whitespace-nowrap">
                            BDT {noteVal}
                          </label>
                          <Input
                            id={inputId}
                            name={`denom_${noteVal}`}
                            type="number"
                            min={0}
                            disabled={Boolean(signoff)}
                            aria-label={`BDT ${noteVal} note count`}
                            value={qty || ""}
                            placeholder="0"
                            onChange={(e) => {
                              const parsed = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                              updateDenomCount(noteVal, parsed);
                            }}
                            className="h-7 w-16 text-right font-mono text-xs px-1.5"
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-xs">
                    <div>
                      <span className="text-muted-foreground">System Net Cash: </span>
                      <strong className="font-mono text-foreground">{formatTaka(expectedCash)}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Physical Cash Counted: </span>
                      <strong className="font-mono text-foreground">{formatTaka(countedTotal)}</strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Variance: </span>
                      <strong className={`font-mono ${!hasCount ? "text-muted-foreground" : variance === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                        {variance > 0 ? `+${formatTaka(variance)}` : formatTaka(variance)}
                      </strong>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })()}

          {/* Tuition Payments List */}
          {data.tuition_payments && data.tuition_payments.length > 0 && (
            <Card className="bg-card rounded-lg border border-border shadow-none overflow-hidden">
              <CardHeader className="pb-3 border-b border-border bg-muted/30">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Receipt size={16} strokeWidth={2} className="text-foreground" /> Fee Collections ({data.tuition_payments.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="md:hidden divide-y divide-border">
                  {data.tuition_payments.map((p, i) => (
                    <div key={p.receipt || i} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">{p.student}</p>
                          <p className="font-mono text-[11px] text-muted-foreground truncate mt-0.5">{p.receipt}</p>
                        </div>
                        <span className="font-mono font-bold text-sm text-foreground tabular-nums shrink-0">
                          +{formatTaka(Number(p.amount))}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="text-[10px] font-medium border-border text-muted-foreground uppercase tracking-wider shadow-none px-1.5 py-0">{p.class}</Badge>
                        <span className="bg-muted text-muted-foreground px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider">{(p.method || 'cash').replace('_', ' ')}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30 hover:bg-muted/30 border-border">
                        <TableHead className=" w-10">#</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Class</TableHead>
                        <TableHead>Receipt</TableHead>
                        <TableHead>Method</TableHead>
                        <TableHead className=" text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.tuition_payments.map((p, i) => (
                        <TableRow key={p.receipt || i} className="border-border">
                          <TableCell className="text-xs font-medium text-text-muted">{i + 1}</TableCell>
                          <TableCell className="text-xs font-semibold text-foreground">{p.student}</TableCell>
                          <TableCell><Badge variant="outline" className="text-[10px] font-medium border-border text-muted-foreground uppercase tracking-wider shadow-none px-1.5 py-0">{p.class}</Badge></TableCell>
                          <TableCell className="font-mono text-xs font-medium text-muted-foreground">{p.receipt}</TableCell>
                          <TableCell>
                            <span className="bg-muted text-muted-foreground px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider">{(p.method || 'cash').replace('_', ' ')}</span>
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-foreground tabular-nums">+{formatTaka(Number(p.amount))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Expenses List */}
          {data.expenses && data.expenses.length > 0 && (
            <Card className="bg-card rounded-lg border border-border shadow-none overflow-hidden">
              <CardHeader className="pb-3 border-b border-border bg-muted/30">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <TrendingDown size={16} strokeWidth={2} className="text-destructive" /> Expenses ({data.expenses.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="md:hidden divide-y divide-border">
                  {data.expenses.map((e, i) => (
                    <div key={i} className="p-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium text-foreground leading-snug">{e.description}</p>
                        <span className="font-mono font-bold text-sm text-destructive tabular-nums shrink-0">
                          -{formatTaka(Number(e.amount))}
                        </span>
                      </div>
                      <Badge variant="outline" className="text-[10px] font-medium border-border text-muted-foreground uppercase tracking-wider shadow-none px-1.5 py-0">
                        {e.category.replace('_', ' ')}
                      </Badge>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30 hover:bg-muted/30 border-border">
                        <TableHead className=" w-10">#</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className=" text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.expenses.map((e, i) => (
                        <TableRow key={i} className="border-border">
                          <TableCell className="text-xs font-medium text-text-muted">{i + 1}</TableCell>
                          <TableCell><Badge variant="outline" className="text-[10px] font-medium border-border text-muted-foreground uppercase tracking-wider shadow-none px-1.5 py-0">{e.category.replace('_', ' ')}</Badge></TableCell>
                          <TableCell className="text-xs font-medium text-muted-foreground">{e.description}</TableCell>
                          <TableCell className="text-right font-mono font-semibold text-destructive tabular-nums">-{formatTaka(Number(e.amount))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Salary Payments */}
          {data.salary_payments && data.salary_payments.length > 0 && (
            <Card className="bg-card rounded-lg border border-border shadow-none overflow-hidden">
              <CardHeader className="pb-3 border-b border-border bg-muted/30">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Users size={16} strokeWidth={2} className="text-foreground" /> Salary Payments ({data.salary_payments.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="md:hidden divide-y divide-border">
                  {data.salary_payments.map((s, i) => (
                    <div key={s.slip || i} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{s.staff}</p>
                        <p className="font-mono text-[11px] text-muted-foreground truncate mt-0.5">{s.slip}</p>
                      </div>
                      <span className="font-mono font-bold text-sm text-foreground tabular-nums shrink-0">
                        {formatTaka(Number(s.amount))}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30 hover:bg-muted/30 border-border">
                        <TableHead className=" w-10">#</TableHead>
                        <TableHead>Staff</TableHead>
                        <TableHead>Slip</TableHead>
                        <TableHead className=" text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.salary_payments.map((s, i) => (
                        <TableRow key={s.slip || i} className="border-border">
                          <TableCell className="text-xs font-medium text-text-muted">{i + 1}</TableCell>
                          <TableCell className="text-xs font-semibold text-foreground">{s.staff}</TableCell>
                          <TableCell className="font-mono text-xs font-medium text-muted-foreground">{s.slip}</TableCell>
                          <TableCell className="text-right font-mono font-semibold text-foreground tabular-nums">{formatTaka(Number(s.amount))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Empty state */}
          {data.tuition_count === 0 && (!data.expenses || data.expenses.length === 0) && (!data.salary_payments || data.salary_payments.length === 0) && (
            <div className="text-center py-16 text-muted-foreground bg-muted/30 rounded-lg border border-border">
              <CalendarDays size={40} strokeWidth={1.5} className="mx-auto mb-3 text-muted-foreground/40" />
              <p className="font-semibold text-foreground">No transactions found</p>
              <p className="text-xs mt-1 text-muted-foreground">No financial activity recorded for this date.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
