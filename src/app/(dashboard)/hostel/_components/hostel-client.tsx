"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BedDouble,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { getDhakaDateString } from "@/lib/date-utils";
import { formatTaka } from "@/lib/finance-utils";
import { cn } from "@/lib/utils";

interface HostelRoom {
  id: string;
  building_name: string;
  room_number: string;
  floor_label: string;
  gender_wing: "boys" | "girls" | "mixed";
  capacity: number;
  monthly_fee: number;
  warden_name: string;
  warden_phone: string;
  status: "active" | "maintenance" | "inactive";
}

interface HostelAllocation {
  id: string;
  room_id: string;
  student_id: string;
  bed_number: string;
  check_in_date: string;
  meal_plan: string;
  status: string;
  hostel_rooms?: { building_name?: string; room_number?: string; gender_wing?: string } | null;
  students?: {
    id: string;
    name: string;
    roll: string;
    phone?: string;
    classes?: { name?: string } | null;
    sections?: { name?: string } | null;
  } | null;
}

interface StudentBrief {
  id: string;
  name: string;
  roll: string;
  residence_type?: string | null;
  classes?: { name?: string } | null;
  sections?: { name?: string } | null;
}

interface DailyLogState {
  night_status: "present" | "absent" | "home_leave" | "sick";
  breakfast: boolean;
  lunch: boolean;
  dinner: boolean;
  note: string;
}

export function HostelClient() {
  const todayIso = useMemo(() => getDhakaDateString(), []);
  const [activeTab, setActiveTab] = useState<"rooms" | "boarders" | "daily">("rooms");
  const [logDate, setLogDate] = useState(todayIso);
  const [loading, setLoading] = useState(true);

  const [rooms, setRooms] = useState<HostelRoom[]>([]);
  const [allocations, setAllocations] = useState<HostelAllocation[]>([]);
  const [students, setStudents] = useState<StudentBrief[]>([]);
  const [dailyMap, setDailyMap] = useState<Record<string, DailyLogState>>({});
  const [savingLogs, setSavingLogs] = useState(false);

  // Add Room Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [buildingName, setBuildingName] = useState("Main Hostel");
  const [roomNumber, setRoomNumber] = useState("");
  const [floorLabel, setFloorLabel] = useState("1st Floor");
  const [genderWing, setGenderWing] = useState<"boys" | "girls" | "mixed">("boys");
  const [capacity, setCapacity] = useState("6");
  const [monthlyFee, setMonthlyFee] = useState("3500");
  const [wardenName, setWardenName] = useState("");
  const [wardenPhone, setWardenPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Allocate Student Modal
  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [allocRoomId, setAllocRoomId] = useState("");
  const [allocStudentId, setAllocStudentId] = useState("");
  const [allocBed, setAllocBed] = useState("");
  const [allocMealPlan, setAllocMealPlan] = useState<"full_board" | "two_meals" | "breakfast_dinner" | "custom">("full_board");

  const loadData = useCallback(async (targetDate: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/hostel?date=${encodeURIComponent(targetDate)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load hostel data");
      }
      const loadedRooms = (json.rooms ?? []) as HostelRoom[];
      const loadedAllocs = (json.allocations ?? []) as HostelAllocation[];
      setRooms(loadedRooms);
      setAllocations(loadedAllocs);
      setStudents((json.students ?? []) as StudentBrief[]);

      const existingLogs = new Map<string, DailyLogState>();
      for (const l of (json.daily_logs ?? []) as Array<Record<string, unknown>>) {
        existingLogs.set(String(l.student_id), {
          night_status: (l.night_status as DailyLogState["night_status"]) || "present",
          breakfast: Boolean(l.breakfast),
          lunch: Boolean(l.lunch),
          dinner: Boolean(l.dinner),
          note: String(l.note || ""),
        });
      }

      const nextDaily: Record<string, DailyLogState> = {};
      for (const alloc of loadedAllocs) {
        nextDaily[alloc.student_id] = existingLogs.get(alloc.student_id) ?? {
          night_status: "present",
          breakfast: true,
          lunch: true,
          dinner: true,
          note: "",
        };
      }
      setDailyMap(nextDaily);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load hostel data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(logDate);
  }, [logDate, loadData]);

  const occupancyByRoom = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of allocations) {
      map.set(a.room_id, (map.get(a.room_id) ?? 0) + 1);
    }
    return map;
  }, [allocations]);

  const allocatedStudentIds = useMemo(
    () => new Set(allocations.map((a) => a.student_id)),
    [allocations]
  );

  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/hostel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "room",
          building_name: buildingName.trim(),
          room_number: roomNumber.trim(),
          floor_label: floorLabel.trim(),
          gender_wing: genderWing,
          capacity: Number(capacity),
          monthly_fee: Number(monthlyFee || 0),
          warden_name: wardenName.trim(),
          warden_phone: wardenPhone.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to create room");
      toast.success(`Room ${roomNumber} added`);
      setRoomModalOpen(false);
      setRoomNumber("");
      await loadData(logDate);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create room");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocRoomId) {
      toast.error("Please select a hostel room");
      return;
    }
    if (!allocStudentId) {
      toast.error("Please select a student to allocate");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/hostel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "allocation",
          room_id: allocRoomId,
          student_id: allocStudentId,
          bed_number: allocBed.trim(),
          meal_plan: allocMealPlan,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to allocate bed");
      toast.success("Student assigned to hostel room");
      setAllocModalOpen(false);
      setAllocStudentId("");
      setAllocBed("");
      await loadData(logDate);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to allocate bed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVacate = async (allocationId: string) => {
    try {
      const res = await fetch("/api/hostel", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "vacate", id: allocationId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to vacate bed");
      toast.success("Boarder checked out from room");
      await loadData(logDate);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to vacate bed");
    }
  };

  const handleSaveDailyLogs = async () => {
    if (allocations.length === 0) return;
    setSavingLogs(true);
    try {
      const entries = allocations.map((a) => {
        const d = dailyMap[a.student_id] ?? {
          night_status: "present" as const,
          breakfast: true,
          lunch: true,
          dinner: true,
          note: "",
        };
        return {
          student_id: a.student_id,
          room_id: a.room_id,
          ...d,
        };
      });
      const res = await fetch("/api/hostel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "daily_logs", log_date: logDate, entries }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save daily log");
      toast.success(`Saved meal & night attendance for ${json.saved} boarders`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save daily log");
    } finally {
      setSavingLogs(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/hostel"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadData(logDate)}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant={rooms.length === 0 ? "default" : "outline"}
              size="sm"
              onClick={() => setRoomModalOpen(true)}
              className={rooms.length === 0 ? SURFACE_MASTHEAD_PRIMARY : SURFACE_MASTHEAD_OUTLINE}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add room</span>
            </Button>
            {rooms.length > 0 && (
              <Button
                type="button"
                size="sm"
                onClick={() => setAllocModalOpen(true)}
                className={SURFACE_MASTHEAD_PRIMARY}
              >
                <BedDouble className="size-4" aria-hidden="true" />
                <span>Allocate bed</span>
              </Button>
            )}
          </>
        }
      />

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<"rooms" | "boarders" | "daily">
          ariaLabel="Hostel management view"
          size="sm"
          value={activeTab}
          onValueChange={setActiveTab}
          options={[
            { value: "rooms", label: "Rooms & Capacity" },
            { value: "boarders", label: "Active Boarders" },
            { value: "daily", label: "Daily Meals & Night Roll Call" },
          ]}
        />

        {activeTab === "daily" && (
          <div className="flex items-center gap-2">
            <DatePicker
              value={logDate}
              max={todayIso}
              onChange={setLogDate}
              aria-label="Hostel log date"
              inputSize="sm"
              required
              className="w-44"
            />
            <Button type="button" size="sm" onClick={handleSaveDailyLogs} disabled={savingLogs || allocations.length === 0}>
              {savingLogs ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              <span>Save daily log</span>
            </Button>
          </div>
        )}
      </div>

      {/* Tab Content */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : activeTab === "rooms" ? (
            rooms.length === 0 ? (
              <div className="py-14 text-center px-6">
                <BedDouble className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-[15px] font-medium text-foreground">No hostel rooms configured</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Building & Room</th>
                      <th className="py-3 px-4">Wing</th>
                      <th className="py-3 px-4">Warden</th>
                      <th className="py-3 px-4 text-right">Occupancy</th>
                      <th className="py-3 px-4 text-right">Monthly Fee</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {rooms.map((r) => {
                      const used = occupancyByRoom.get(r.id) ?? 0;
                      return (
                        <tr key={r.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-medium text-foreground">
                              {r.building_name} — Room {r.room_number}
                            </div>
                            {r.floor_label && <div className="text-[12.5px] text-text-muted">{r.floor_label}</div>}
                          </td>
                          <td className="py-3 px-4 capitalize text-text-secondary">{r.gender_wing}</td>
                          <td className="py-3 px-4">
                            <div className="text-foreground">{r.warden_name || "—"}</div>
                            {r.warden_phone && (
                              <div className="text-[12px] text-text-muted tabular-nums">{r.warden_phone}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-medium tabular-nums">
                            {used} / {r.capacity} beds
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">{formatTaka(r.monthly_fee)}</td>
                          <td className="py-3 px-4 capitalize text-[13px] text-text-secondary">{r.status}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : activeTab === "boarders" ? (
            allocations.length === 0 ? (
              <div className="py-14 text-center px-6">
                <p className="text-[15px] font-medium text-foreground">No active boarders</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Room & Bed</th>
                      <th className="py-3 px-4">Meal Plan</th>
                      <th className="py-3 px-4">Check-in Date</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {allocations.map((a) => (
                      <tr key={a.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{a.students?.name || "Student"}</div>
                          <div className="text-[12.5px] text-text-secondary tabular-nums">
                            {[a.students?.classes?.name, a.students?.sections?.name, a.students?.roll ? `Roll ${a.students.roll}` : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground font-medium">
                            {a.hostel_rooms?.building_name} — Room {a.hostel_rooms?.room_number}
                          </div>
                          {a.bed_number && <div className="text-[12.5px] text-text-muted">Bed {a.bed_number}</div>}
                        </td>
                        <td className="py-3 px-4 capitalize text-text-secondary">
                          {a.meal_plan.replace(/_/g, " ")}
                        </td>
                        <td className="py-3 px-4 text-text-secondary tabular-nums">{a.check_in_date}</td>
                        <td className="py-3 px-4 text-right">
                          <Button type="button" variant="outline" size="sm" onClick={() => handleVacate(a.id)}>
                            <LogOut className="size-3.5" aria-hidden="true" />
                            <span>Vacate</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : allocations.length === 0 ? (
            <div className="py-14 text-center px-6">
              <Utensils className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No boarders to track today</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Boarder & Room</th>
                    <th className="py-3 px-4">Night Attendance</th>
                    <th className="py-3 px-4 text-center">Breakfast</th>
                    <th className="py-3 px-4 text-center">Lunch</th>
                    <th className="py-3 px-4 text-center">Dinner</th>
                    <th className="py-3 px-4">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {allocations.map((a) => {
                    const entry = dailyMap[a.student_id] ?? {
                      night_status: "present",
                      breakfast: true,
                      lunch: true,
                      dinner: true,
                      note: "",
                    };
                    const update = (patch: Partial<DailyLogState>) =>
                      setDailyMap((prev) => ({
                        ...prev,
                        [a.student_id]: { ...entry, ...patch },
                      }));
                    return (
                      <tr key={a.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{a.students?.name || "Student"}</div>
                          <div className="text-[12.5px] text-text-secondary">
                            Room {a.hostel_rooms?.room_number}
                            {a.bed_number ? ` · Bed ${a.bed_number}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <Select
                            value={entry.night_status}
                            onValueChange={(v) =>
                              update({ night_status: v as DailyLogState["night_status"] })
                            }
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label={`Night attendance for ${a.students?.name || "boarder"}`}
                              className="w-[150px]"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="present">Present</SelectItem>
                              <SelectItem value="absent">Absent</SelectItem>
                              <SelectItem value="home_leave">Home Leave</SelectItem>
                              <SelectItem value="sick">Sick / Infirmary</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex justify-center">
                            <Checkbox
                              checked={entry.breakfast}
                              onCheckedChange={(checked) => update({ breakfast: checked === true })}
                              aria-label="Breakfast"
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex justify-center">
                            <Checkbox
                              checked={entry.lunch}
                              onCheckedChange={(checked) => update({ lunch: checked === true })}
                              aria-label="Lunch"
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex justify-center">
                            <Checkbox
                              checked={entry.dinner}
                              onCheckedChange={(checked) => update({ dinner: checked === true })}
                              aria-label="Dinner"
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <Input
                            value={entry.note}
                            onChange={(e) => update({ note: e.target.value })}
                            placeholder="Optional note"
                            className="h-8 text-[13px] max-w-[180px]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Room Dialog */}
      <Dialog open={roomModalOpen} onOpenChange={setRoomModalOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add hostel room</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddRoom} className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hostel-building">Building / Block</Label>
                <Input
                  id="hostel-building"
                  value={buildingName}
                  onChange={(e) => setBuildingName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hostel-room-no">Room Number</Label>
                <Input
                  id="hostel-room-no"
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  placeholder="e.g. 101"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hostel-floor">Floor</Label>
                <Input id="hostel-floor" value={floorLabel} onChange={(e) => setFloorLabel(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hostel-wing">Wing</Label>
                <Select
                  value={genderWing}
                  onValueChange={(v) => setGenderWing(v as "boys" | "girls" | "mixed")}
                >
                  <SelectTrigger id="hostel-wing" aria-label="Wing">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="boys">Boys</SelectItem>
                    <SelectItem value="girls">Girls</SelectItem>
                    <SelectItem value="mixed">Mixed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hostel-capacity">Beds</Label>
                <Input
                  id="hostel-capacity"
                  type="number"
                  min="1"
                  max="100"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hostel-fee">Monthly Fee (BDT)</Label>
                <Input
                  id="hostel-fee"
                  type="number"
                  min="0"
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hostel-warden">Warden Name</Label>
                <Input id="hostel-warden" value={wardenName} onChange={(e) => setWardenName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hostel-warden-phone">Warden Phone</Label>
                <Input id="hostel-warden-phone" value={wardenPhone} onChange={(e) => setWardenPhone(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRoomModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Save room</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Allocate Student Dialog */}
      <Dialog open={allocModalOpen} onOpenChange={setAllocModalOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Allocate hostel bed</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAllocate} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="alloc-room">Hostel Room</Label>
              <Select
                value={allocRoomId || undefined}
                onValueChange={setAllocRoomId}
              >
                <SelectTrigger id="alloc-room" aria-label="Hostel Room">
                  <SelectValue placeholder="Select room" />
                </SelectTrigger>
                <SelectContent>
                  {rooms
                    .filter((r) => r.status === "active")
                    .map((r) => {
                      const used = occupancyByRoom.get(r.id) ?? 0;
                      return (
                        <SelectItem key={r.id} value={r.id} disabled={used >= r.capacity}>
                          {r.building_name} — Room {r.room_number} ({used}/{r.capacity} beds)
                        </SelectItem>
                      );
                    })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="alloc-student">Student</Label>
              <Select
                value={allocStudentId || undefined}
                onValueChange={setAllocStudentId}
              >
                <SelectTrigger id="alloc-student" aria-label="Student">
                  <SelectValue placeholder="Select student" />
                </SelectTrigger>
                <SelectContent>
                  {students
                    .filter((s) => !allocatedStudentIds.has(s.id))
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.classes?.name || "Class"} · Roll {s.roll})
                        {s.residence_type === "residential" ? " [Residential]" : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="alloc-bed">Bed Number</Label>
                <Input
                  id="alloc-bed"
                  value={allocBed}
                  onChange={(e) => setAllocBed(e.target.value)}
                  placeholder="e.g. B-2"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alloc-meal">Meal Plan</Label>
                <Select
                  value={allocMealPlan}
                  onValueChange={(v) => setAllocMealPlan(v as typeof allocMealPlan)}
                >
                  <SelectTrigger id="alloc-meal" aria-label="Meal Plan">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="full_board">Full Board (3 Meals)</SelectItem>
                    <SelectItem value="two_meals">Two Meals</SelectItem>
                    <SelectItem value="breakfast_dinner">Breakfast & Dinner</SelectItem>
                    <SelectItem value="custom">Custom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAllocModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Assign bed</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
