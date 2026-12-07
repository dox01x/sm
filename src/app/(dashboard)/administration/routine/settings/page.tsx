// Routine Settings page — admin can configure working days, periods, etc.
"use client";

import { useCallback, useEffect, useState } from "react";
import type { RoutineSettings } from "@/types/routine";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { Settings as Gear, ArrowLeft, Save as FloppyDisk, Clock, CalendarDays as CalendarBlank, AlertCircle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";

const ALL_DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

function formatSlotTime12(totalMinutes: number): string {
    const minsWrapped = ((totalMinutes % 1440) + 1440) % 1440;
    const h24 = Math.floor(minsWrapped / 60);
    const m = minsWrapped % 60;
    const period = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 || 12;
    return `${h12}:${m.toString().padStart(2, "0")} ${period}`;
}

export default function RoutineSettingsPage() {
    const [, setSettings] = useState<RoutineSettings | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    // Local form state
    const [workingDays, setWorkingDays] = useState<string[]>([]);
    const [periodsPerDay, setPeriodsPerDay] = useState(7);
    const [periodDuration, setPeriodDuration] = useState(45);
    const [periodDurations, setPeriodDurations] = useState<number[]>([]);
    const [breakAfterPeriod, setBreakAfterPeriod] = useState(3);
    const [breakDuration, setBreakDuration] = useState(20);
    const [classStartTime, setClassStartTime] = useState("08:00");

    const loadSettings = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const res = await fetch("/api/administration/routine/settings");
            if (!res.ok) {
                let errMsg = `Failed to load routine settings (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                throw new Error(errMsg);
            }
            const result = await res.json();
            if (!result.success) {
                throw new Error(result.error || "Failed to load routine settings");
            }
            if (result.data) {
                const d = result.data;
                setSettings(d);
                setWorkingDays(d.working_days || ALL_DAYS.slice(0, 6));
                setPeriodsPerDay(d.periods_per_day || 7);
                setPeriodDuration(d.period_duration_minutes || 45);
                setPeriodDurations(d.period_durations || []);
                setBreakAfterPeriod(d.break_after_period || 3);
                setBreakDuration(d.break_duration_minutes || 20);
                setClassStartTime(d.class_start_time || "08:00");
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load settings";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadSettings();
    }, [loadSettings]);

    const toggleDay = (day: string) => {
        setWorkingDays((prev) =>
            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
        );
    };

    const handlePeriodDurationChange = (index: number, value: number) => {
        setPeriodDurations((prev) => {
            const newDurations = [...prev];
            // Fill array up to the index if it's currently shorter
            for (let i = 0; i <= index; i++) {
                if (newDurations[i] === undefined) {
                    newDurations[i] = periodDuration;
                }
            }
            newDurations[index] = value;
            return newDurations;
        });
    };

    const handleSave = async () => {
        if (workingDays.length === 0) {
            toast.error("Please select at least one working day");
            return;
        }
        if (periodsPerDay < 1 || periodsPerDay > 12) {
            toast.error("Periods per day must be between 1 and 12");
            return;
        }

        setSaving(true);
        try {
            // Trim or pad periodDurations to exactly match periodsPerDay
            const finalDurations = Array.from({ length: periodsPerDay }).map((_, i) => periodDurations[i] ?? periodDuration);

            const res = await fetch("/api/administration/routine/settings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    working_days: workingDays,
                    periods_per_day: periodsPerDay,
                    period_duration_minutes: periodDuration,
                    period_durations: finalDurations,
                    break_after_period: breakAfterPeriod,
                    break_duration_minutes: breakDuration,
                    class_start_time: classStartTime,
                }),
            });
            if (!res.ok) {
                let errMsg = `Failed to save settings (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const result = await res.json();
            if (result.success) {
                toast.success("Settings saved successfully");
                setSettings(result.data);
                setPeriodDurations(result.data.period_durations || []);
            } else {
                toast.error(result.error || "Failed to save settings");
            }
        } catch {
            toast.error("Failed to save settings");
        } finally {
            setSaving(false);
        }
    };

    // Compute generated time slots preview
    const timeSlots = (() => {
        const slots: { period: number; start: string; end: string; isBreak?: boolean }[] = [];
        const [startH, startM] = classStartTime.split(":").map(Number);
        let currentMinutes = startH * 60 + startM;

        for (let p = 1; p <= periodsPerDay; p++) {
            const startMin = currentMinutes;
            const currentDuration = periodDurations[p - 1] ?? periodDuration;
            const endMin = startMin + currentDuration;
            slots.push({
                period: p,
                start: formatSlotTime12(startMin),
                end: formatSlotTime12(endMin),
            });
            currentMinutes = endMin;

            // Add break after specified period
            if (p === breakAfterPeriod && breakDuration > 0 && p < periodsPerDay) {
                slots.push({
                    period: 0,
                    start: formatSlotTime12(currentMinutes),
                    end: formatSlotTime12(currentMinutes + breakDuration),
                    isBreak: true,
                });
                currentMinutes += breakDuration;
            }
        }
        return slots;
    })();

    if (loading) {
        return (
            <div className="space-y-6">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-64" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <PageHeader
                icon={Gear}
                title="Routine Settings"
                actions={
                    <Button asChild variant="outline" size="sm">
                        <Link href="/administration/routine">
                            <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Routine
                        </Link>
                    </Button>
                }
            />

            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>{loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadSettings()}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* Working Days */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm flex items-center gap-2">
                            <CalendarBlank className="h-4 w-4 text-muted-foreground" />
                            Working Days
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <p className="text-xs text-muted-foreground">Select the days when classes will be held:</p>
                        <div className="flex flex-wrap gap-2">
                            {ALL_DAYS.map((day) => {
                                const isActive = workingDays.includes(day);
                                return (
                                    <button
                                        type="button"
                                        aria-pressed={isActive}
                                        key={day}
                                        onClick={() => toggleDay(day)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                                            isActive
                                                ? "bg-primary text-primary-foreground border-primary"
                                                : "bg-background text-muted-foreground border-border hover:border-primary/50"
                                        }`}
                                    >
                                        {day}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Selected: <span className="font-medium">{workingDays.length}</span> days
                        </p>
                    </CardContent>
                </Card>

                {/* Period Configuration */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm flex items-center gap-2">
                            <Clock size={16} strokeWidth={1.5} className=" text-muted-foreground" />
                            Period Configuration
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="routine-periods-per-day" className="text-xs">Periods Per Day</Label>
                                <Input
                                    id="routine-periods-per-day"
                                    name="periods_per_day"
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={periodsPerDay}
                                    onChange={(e) => setPeriodsPerDay(Number(e.target.value))}
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="routine-default-period-duration" className="text-xs">Default Period Duration (minutes)</Label>
                                <Input
                                    id="routine-default-period-duration"
                                    name="period_duration_minutes"
                                    type="number"
                                    min={20}
                                    max={90}
                                    value={periodDuration}
                                    onChange={(e) => setPeriodDuration(Number(e.target.value))}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="col-span-2 space-y-3">
                                <p className="text-xs font-medium text-text-muted border-b pb-1 mb-2 block">Individual Period Durations</p>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    {Array.from({ length: periodsPerDay }).map((_, i) => (
                                        <div key={i} className="grid gap-1">
                                            <Label htmlFor={`routine-period-duration-${i + 1}`} className="text-xs text-text-muted uppercase">Period {i + 1}</Label>
                                            <Input
                                                id={`routine-period-duration-${i + 1}`}
                                                name={`period_duration_${i + 1}`}
                                                type="number"
                                                min={10}
                                                max={120}
                                                className="h-8 text-sm"
                                                value={periodDurations[i] ?? periodDuration}
                                                onChange={(e) => handlePeriodDurationChange(i, Number(e.target.value))}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="routine-class-start-time" className="text-xs">Class Start Time</Label>
                                <Input
                                    id="routine-class-start-time"
                                    name="class_start_time"
                                    type="time"
                                    value={classStartTime}
                                    onChange={(e) => setClassStartTime(e.target.value)}
                                />
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="routine-break-after-period" className="text-xs">Break After Period</Label>
                                <Input
                                    id="routine-break-after-period"
                                    name="break_after_period"
                                    type="number"
                                    min={0}
                                    max={periodsPerDay}
                                    value={breakAfterPeriod}
                                    onChange={(e) => setBreakAfterPeriod(Number(e.target.value))}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-1.5">
                                <Label htmlFor="routine-break-duration" className="text-xs">Break Duration (minutes)</Label>
                                <Input
                                    id="routine-break-duration"
                                    name="break_duration_minutes"
                                    type="number"
                                    min={0}
                                    max={60}
                                    value={breakDuration}
                                    onChange={(e) => setBreakDuration(Number(e.target.value))}
                                />
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Time Slots Preview */}
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle className="text-sm flex items-center gap-2">
                            <Gear size={16} strokeWidth={1.5} className=" text-muted-foreground" />
                            Time Slots Preview
                            <Badge variant="secondary" className="text-[10px] px-1.5">{periodsPerDay} periods</Badge>
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-wrap gap-2">
                            {timeSlots.map((slot, i) => (
                                <div
                                    key={i}
                                    className={`rounded-lg px-3 py-2 text-center border ${
                                        slot.isBreak
                                            ? "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30"
                                            : "bg-accent/50 border-border"
                                    }`}
                                >
                                    <div className="text-xs text-text-muted font-medium">
                                        {slot.isBreak ? "Break" : `Period ${slot.period}`}
                                    </div>
                                    <div className="text-xs font-medium mt-0.5">
                                        {slot.start} — {slot.end}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Save Button */}
            <div className="flex justify-end">
                <Button onClick={handleSave} disabled={saving} className="gap-1.5">
                    <FloppyDisk size={16} strokeWidth={1.5} />
                    {saving ? "Saving..." : "Save Settings"}
                </Button>
            </div>
        </div>
    );
}
