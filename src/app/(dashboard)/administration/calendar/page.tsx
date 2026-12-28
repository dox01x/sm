"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, ChevronLeft, ChevronRight, Megaphone, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SURFACE_CARD } from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { cn } from "@/lib/utils";

interface CalendarEvent {
  id: string;
  title: string;
  category: "Holiday" | "Exam" | "Event" | "Program" | "Meeting" | "Result" | "Other";
  visibility: "Everyone" | "Teachers" | "Students and guardians";
  start_date: string;
  end_date: string;
  is_all_day: boolean;
  start_time: string | null;
  end_time: string | null;
  color: string;
  description: string | null;
  auto_publish_notice: boolean;
  linked_notice_id: string | null;
}

const CATEGORIES: CalendarEvent["category"][] = ["Holiday", "Exam", "Event", "Program", "Meeting", "Result", "Other"];
const VISIBILITIES: CalendarEvent["visibility"][] = ["Everyone", "Teachers", "Students and guardians"];
const CATEGORY_COLORS: Record<CalendarEvent["category"], string> = {
  Holiday: "#dc2626",
  Exam: "#3B49DF",
  Event: "#157A4A",
  Program: "#B45309",
  Meeting: "#2563EB",
  Result: "#4f46e5",
  Other: "#475569",
};
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function getContrastInkColor(hexColor: string): "#ffffff" | "#0f172a" {
  const normalized = hexColor.trim().replace(/^#/, "");
  const fullHex =
    normalized.length === 3
      ? normalized
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : normalized;
  if (!/^[0-9a-fA-F]{6}$/.test(fullHex)) return "#ffffff";

  const r = parseInt(fullHex.slice(0, 2), 16) / 255;
  const g = parseInt(fullHex.slice(2, 4), 16) / 255;
  const b = parseInt(fullHex.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  const contrastWhite = (1.0 + 0.05) / (luminance + 0.05);
  const contrastDark = (luminance + 0.05) / (0.00802 + 0.05);
  return contrastWhite >= contrastDark ? "#ffffff" : "#0f172a";
}

export default function AcademicCalendarPage() {
  const { role } = useUserRole();
  const canEdit = role === "super_admin" || role === "admin";

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "Event" as CalendarEvent["category"],
    visibility: "Everyone" as CalendarEvent["visibility"],
    start_date: toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate()),
    end_date: toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate()),
    is_all_day: true,
    start_time: "09:00",
    end_time: "11:00",
    color: CATEGORY_COLORS.Event,
    description: "",
    auto_publish_notice: false,
  });

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/administration/calendar?year=${year}&month=${month}`);
      const json = (await res.json()) as { success?: boolean; events?: CalendarEvent[]; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to load events");
      setEvents(json.events ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load calendar events");
    } finally {
      setLoading(false);
    }
  }, [year, month, setLoading, setEvents]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells: Array<{ day: number | null; iso: string | null; isFriday: boolean }> = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, iso: null, isFriday: i === 5 });
    }
    for (let d = 1; d <= totalDays; d++) {
      const dow = (firstDayOfWeek + d - 1) % 7;
      cells.push({ day: d, iso: toIsoDate(year, month, d), isFriday: dow === 5 });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, iso: null, isFriday: cells.length % 7 === 5 });
    }
    return cells;
  }, [year, month]);

  const openNewEvent = (iso?: string) => {
    const dateVal = iso || toIsoDate(year, month, 1);
    setEditingId(null);
    setForm({
      title: "",
      category: "Event",
      visibility: "Everyone",
      start_date: dateVal,
      end_date: dateVal,
      is_all_day: true,
      start_time: "09:00",
      end_time: "11:00",
      color: CATEGORY_COLORS.Event,
      description: "",
      auto_publish_notice: false,
    });
    setModalOpen(true);
  };

  const openEditEvent = (ev: CalendarEvent) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      category: ev.category,
      visibility: ev.visibility,
      start_date: ev.start_date,
      end_date: ev.end_date,
      is_all_day: ev.is_all_day,
      start_time: ev.start_time || "09:00",
      end_time: ev.end_time || "11:00",
      color: ev.color || CATEGORY_COLORS[ev.category],
      description: ev.description || "",
      auto_publish_notice: ev.auto_publish_notice,
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.title.trim()) {
      toast.error("Event title is required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/administration/calendar", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, id: editingId || undefined }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save event");
      toast.success(
        editingId
          ? "Calendar event updated"
          : form.auto_publish_notice
            ? "Event created and published to Notice Board"
            : "Calendar event created"
      );
      setModalOpen(false);
      await loadEvents();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save event");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingId) return;
    try {
      const res = await fetch("/api/administration/calendar", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingId }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete event");
      toast.success("Event removed");
      setModalOpen(false);
      await loadEvents();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete event");
    }
  };

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={CalendarDays}
        title={ROUTE_TERMINOLOGY["/administration/calendar"].title}
        subtitle="Plan holidays, examinations, meetings, and events with optional Notice Board publishing."
        actions={
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" onClick={prevMonth} aria-label="Previous month">
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold text-foreground tabular-nums">
              {MONTHS[month - 1]} {year}
            </span>
            <Button type="button" variant="outline" size="icon" onClick={nextMonth} aria-label="Next month">
              <ChevronRight className="size-4" />
            </Button>
            {canEdit && (
              <Button type="button" onClick={() => openNewEvent()} className="gap-1.5 ml-2">
                <Plus className="size-4" /> Add event
              </Button>
            )}
          </div>
        }
      />

      {/* Category Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
        {CATEGORIES.map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[cat] }} />
            {cat}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 ml-auto text-text-muted">
          <span className="size-2.5 rounded-sm bg-destructive/15 border border-destructive/30" />
          Friday (Weekly Holiday)
        </span>
      </div>

      {/* SUN-SAT Grid */}
      <div className={cn(SURFACE_CARD, "overflow-hidden")}>
        <div className="grid grid-cols-7 border-b border-border bg-surface-sunken/80">
          {WEEKDAYS.map((day, idx) => (
            <div
              key={day}
              className={cn(
                "py-2.5 px-2 text-center text-xs font-semibold text-text-secondary",
                idx === 5 && "text-destructive"
              )}
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {calendarCells.map((cell, idx) => {
            const cellEvents = cell.iso
              ? events.filter((ev) => ev.start_date <= cell.iso! && ev.end_date >= cell.iso!)
              : [];
            return (
              <div
                key={idx}
                className={cn(
                  "min-h-28 border-b border-r border-border p-1.5 flex flex-col gap-1",
                  cell.day === null && "bg-surface-sunken/30",
                  cell.isFriday && cell.day !== null && "bg-destructive/5"
                )}
              >
                {cell.day !== null && (
                  <div className="flex items-center justify-between">
                    <span className={cn("text-xs font-semibold tabular-nums px-1", cell.isFriday ? "text-destructive" : "text-foreground")}>
                      {cell.day}
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openNewEvent(cell.iso || undefined)}
                        className="text-text-muted hover:text-primary text-xs px-1 rounded"
                        aria-label={`Add event on ${cell.iso}`}
                      >
                        +
                      </button>
                    )}
                  </div>
                )}
                {!loading &&
                  cellEvents.slice(0, 3).map((ev) => {
                    const bgColor = ev.color || CATEGORY_COLORS[ev.category];
                    const inkColor = getContrastInkColor(bgColor);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => openEditEvent(ev)}
                        className="w-full text-left rounded-md px-1.5 py-0.5 text-[13px] font-medium truncate transition-opacity hover:opacity-90 flex items-center gap-1"
                        style={{ backgroundColor: bgColor, color: inkColor }}
                        title={ev.title}
                      >
                        {ev.auto_publish_notice && <Megaphone className="size-3 shrink-0" />}
                        <span className="truncate">{ev.title}</span>
                      </button>
                    );
                  })}
                {cellEvents.length > 3 && (
                  <span className="text-[13px] text-text-muted px-1">+{cellEvents.length - 3} more</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Event Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit calendar event" : "Add calendar event"}</DialogTitle>
            <DialogDescription>
              Schedule an institutional date and optionally publish it straight to the Notice Board.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="ev-title">Title</Label>
              <Input
                id="ev-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. Annual Sports Day"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => {
                    const cat = v as CalendarEvent["category"];
                    setForm((f) => ({ ...f, category: cat, color: CATEGORY_COLORS[cat] }));
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Visibility</Label>
                <Select
                  value={form.visibility}
                  onValueChange={(v) => setForm((f) => ({ ...f, visibility: v as CalendarEvent["visibility"] }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {VISIBILITIES.map((vis) => (
                      <SelectItem key={vis} value={vis}>{vis}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Start date</Label>
                <DatePicker value={form.start_date} onChange={(v) => setForm((f) => ({ ...f, start_date: v || f.start_date }))} />
              </div>
              <div className="space-y-1.5">
                <Label>End date</Label>
                <DatePicker value={form.end_date} onChange={(v) => setForm((f) => ({ ...f, end_date: v || f.end_date }))} />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Switch
                  id="ev-all-day"
                  checked={form.is_all_day}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, is_all_day: v }))}
                />
                <Label htmlFor="ev-all-day" className="font-normal">All-day event</Label>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="ev-color" className="text-xs text-text-muted">Color</Label>
                <input
                  id="ev-color"
                  type="color"
                  value={form.color}
                  onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                  className="h-8 w-10 rounded border border-border-strong cursor-pointer"
                />
              </div>
            </div>

            {!form.is_all_day && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ev-start-time">Start time</Label>
                  <Input
                    id="ev-start-time"
                    type="time"
                    value={form.start_time}
                    onChange={(e) => setForm((f) => ({ ...f, start_time: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ev-end-time">End time</Label>
                  <Input
                    id="ev-end-time"
                    type="time"
                    value={form.end_time}
                    onChange={(e) => setForm((f) => ({ ...f, end_time: e.target.value }))}
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ev-desc">Description</Label>
              <Textarea
                id="ev-desc"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Optional event details"
              />
            </div>

            {!editingId && canEdit && (
              <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-sunken/50 p-3">
                <Checkbox
                  id="ev-publish-notice"
                  checked={form.auto_publish_notice}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, auto_publish_notice: v === true }))}
                />
                <Label htmlFor="ev-publish-notice" className="text-sm font-medium cursor-pointer">
                  Auto-publish to Notice Board
                </Label>
              </div>
            )}

            {editingId && form.auto_publish_notice && (
              <Badge variant="outline" className="gap-1">
                <Megaphone className="size-3.5" /> Linked to Notice Board
              </Badge>
            )}
          </div>
          <DialogFooter className="flex items-center justify-between sm:justify-between">
            <div>
              {editingId && canEdit && (
                <Button type="button" variant="outline" onClick={handleDelete} className="gap-1.5 text-destructive border-destructive/30">
                  <Trash2 className="size-4" /> Delete
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
              {canEdit && (
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {saving ? "Saving..." : editingId ? "Save changes" : "Create event"}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
