"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bus,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { formatTaka } from "@/lib/finance-utils";
import { cn } from "@/lib/utils";

interface Vehicle {
  id: string;
  vehicle_no: string;
  vehicle_type: string;
  capacity: number;
  driver_name: string;
  driver_phone: string;
  helper_name: string;
  helper_phone: string;
  status: string;
}

interface TransportRoute {
  id: string;
  route_name: string;
  vehicle_id: string | null;
  start_point: string;
  end_point: string;
  stops: string[];
  pickup_time: string;
  drop_time: string;
  monthly_fee: number;
  status: string;
  transport_vehicles?: { vehicle_no?: string; driver_name?: string; driver_phone?: string; capacity?: number } | null;
}

interface TransportAssignment {
  id: string;
  route_id: string;
  student_id: string;
  pickup_stop: string;
  assigned_date: string;
  transport_routes?: { route_name?: string; monthly_fee?: number; transport_vehicles?: { vehicle_no?: string } | null } | null;
  students?: {
    id: string;
    name: string;
    roll: string;
    phone?: string;
    classes?: { name?: string } | null;
    sections?: { name?: string } | null;
  } | null;
}

interface StudentOption {
  id: string;
  name: string;
  roll: string;
  uses_transport?: boolean | null;
  classes?: { name?: string } | null;
}

export function TransportClient() {
  const [activeTab, setActiveTab] = useState<"routes" | "vehicles" | "students">("routes");
  const [loading, setLoading] = useState(true);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [assignments, setAssignments] = useState<TransportAssignment[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);

  // Vehicle dialog
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [vNo, setVNo] = useState("");
  const [vType, setVType] = useState<"bus" | "microbus" | "van" | "auto" | "other">("microbus");
  const [vCap, setVCap] = useState("14");
  const [vDriver, setVDriver] = useState("");
  const [vDriverPhone, setVDriverPhone] = useState("");
  const [vHelper, setVHelper] = useState("");

  // Route dialog
  const [routeOpen, setRouteOpen] = useState(false);
  const [rName, setRName] = useState("");
  const [rVehicleId, setRVehicleId] = useState("");
  const [rStart, setRStart] = useState("");
  const [rStops, setRStops] = useState("");
  const [rPickup, setRPickup] = useState("07:30");
  const [rDrop, setRDrop] = useState("14:00");
  const [rFee, setRFee] = useState("1200");

  // Assign student dialog
  const [assignOpen, setAssignOpen] = useState(false);
  const [aRouteId, setARouteId] = useState("");
  const [aStudentId, setAStudentId] = useState("");
  const [aStop, setAStop] = useState("");

  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/transport", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to load transport data");
      setVehicles((json.vehicles ?? []) as Vehicle[]);
      setRoutes((json.routes ?? []) as TransportRoute[]);
      setAssignments((json.assignments ?? []) as TransportAssignment[]);
      setStudents((json.students ?? []) as StudentOption[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load transport data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const assignedStudentIds = useMemo(
    () => new Set(assignments.map((a) => a.student_id)),
    [assignments]
  );

  const ridersByRoute = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assignments) {
      map.set(a.route_id, (map.get(a.route_id) ?? 0) + 1);
    }
    return map;
  }, [assignments]);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "vehicle",
          vehicle_no: vNo.trim(),
          vehicle_type: vType,
          capacity: Number(vCap),
          driver_name: vDriver.trim(),
          driver_phone: vDriverPhone.trim(),
          helper_name: vHelper.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to add vehicle");
      toast.success(`Vehicle ${vNo} added`);
      setVehicleOpen(false);
      setVNo("");
      setVDriver("");
      setVDriverPhone("");
      setVHelper("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add vehicle");
    } finally {
      setSaving(false);
    }
  };

  const handleAddRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const stopList = rStops
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "route",
          route_name: rName.trim(),
          vehicle_id: rVehicleId || null,
          start_point: rStart.trim(),
          stops: stopList,
          pickup_time: rPickup,
          drop_time: rDrop,
          monthly_fee: Number(rFee || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to create route");
      toast.success(`Route "${rName}" created`);
      setRouteOpen(false);
      setRName("");
      setRStart("");
      setRStops("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create route");
    } finally {
      setSaving(false);
    }
  };

  const handleAssignStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aRouteId) {
      toast.error("Please select a transport route");
      return;
    }
    if (!aStudentId) {
      toast.error("Please select a student");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/transport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: "assignment",
          route_id: aRouteId,
          student_id: aStudentId,
          pickup_stop: aStop.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to assign student");
      toast.success("Student assigned to transport route");
      setAssignOpen(false);
      setAStudentId("");
      setAStop("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to assign student");
    } finally {
      setSaving(false);
    }
  };

  const handleUnassign = async (id: string) => {
    try {
      const res = await fetch(`/api/transport?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to remove assignment");
      toast.success("Student removed from route");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove assignment");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/transport"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant={routes.length === 0 && vehicles.length === 0 ? "default" : "outline"}
              size="sm"
              onClick={() => setVehicleOpen(true)}
              className={routes.length === 0 && vehicles.length === 0 ? SURFACE_MASTHEAD_PRIMARY : SURFACE_MASTHEAD_OUTLINE}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add vehicle</span>
            </Button>
            <Button
              type="button"
              variant={routes.length === 0 && vehicles.length > 0 ? "default" : "outline"}
              size="sm"
              onClick={() => setRouteOpen(true)}
              className={routes.length === 0 && vehicles.length > 0 ? SURFACE_MASTHEAD_PRIMARY : SURFACE_MASTHEAD_OUTLINE}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add route</span>
            </Button>
            {routes.length > 0 && (
              <Button
                type="button"
                size="sm"
                onClick={() => setAssignOpen(true)}
                className={SURFACE_MASTHEAD_PRIMARY}
              >
                <UserPlus className="size-4" aria-hidden="true" />
                <span>Assign student</span>
              </Button>
            )}
          </>
        }
      />

      {/* Tabs */}
      <SegmentedControl<"routes" | "vehicles" | "students">
        ariaLabel="Transport management view"
        size="sm"
        value={activeTab}
        onValueChange={setActiveTab}
        options={[
          { value: "routes", label: "Routes & Stops" },
          { value: "vehicles", label: "Vehicles & Drivers" },
          { value: "students", label: "Assigned Students" },
        ]}
      />

      {/* Tables */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : activeTab === "routes" ? (
            routes.length === 0 ? (
              <div className="py-14 text-center px-6">
                <Bus className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-[15px] font-medium text-foreground">No transport routes configured</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Route Name</th>
                      <th className="py-3 px-4">Vehicle & Driver</th>
                      <th className="py-3 px-4">Stops & Schedule</th>
                      <th className="py-3 px-4 text-right">Students</th>
                      <th className="py-3 px-4 text-right">Monthly Fee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {routes.map((r) => (
                      <tr key={r.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{r.route_name}</div>
                          <div className="text-[12.5px] text-text-muted">
                            {r.start_point || "Start"} to {r.end_point}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground">
                            {r.transport_vehicles?.vehicle_no || "Unassigned"}
                          </div>
                          <div className="text-[12.5px] text-text-secondary">
                            {r.transport_vehicles?.driver_name || "—"}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-[13px] text-foreground">
                            {r.stops.length > 0 ? r.stops.join(" · ") : "Direct route"}
                          </div>
                          <div className="text-[12px] text-text-muted tabular-nums">
                            Pickup {r.pickup_time} · Drop {r.drop_time}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-medium tabular-nums">
                          {ridersByRoute.get(r.id) ?? 0}
                          {r.transport_vehicles?.capacity ? ` / ${r.transport_vehicles.capacity}` : ""}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium">
                          {formatTaka(r.monthly_fee)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : activeTab === "vehicles" ? (
            vehicles.length === 0 ? (
              <div className="py-14 text-center px-6 text-text-secondary">No vehicles added yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Vehicle Number</th>
                      <th className="py-3 px-4">Type & Seats</th>
                      <th className="py-3 px-4">Driver</th>
                      <th className="py-3 px-4">Helper</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {vehicles.map((v) => (
                      <tr key={v.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium text-foreground">{v.vehicle_no}</td>
                        <td className="py-3 px-4 capitalize text-text-secondary tabular-nums">
                          {v.vehicle_type} · {v.capacity} seats
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground">{v.driver_name}</div>
                          {v.driver_phone && (
                            <div className="text-[12px] text-text-muted tabular-nums">{v.driver_phone}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-text-secondary">{v.helper_name || "—"}</td>
                        <td className="py-3 px-4 capitalize text-[13px] text-text-secondary">{v.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : assignments.length === 0 ? (
            <div className="py-14 text-center px-6 text-text-secondary">
              No students currently assigned to a transport route.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Route & Vehicle</th>
                    <th className="py-3 px-4">Pickup Stop</th>
                    <th className="py-3 px-4 text-right">Monthly Fee</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {assignments.map((a) => (
                    <tr key={a.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">{a.students?.name || "Student"}</div>
                        <div className="text-[12.5px] text-text-secondary tabular-nums">
                          {[a.students?.classes?.name, a.students?.roll ? `Roll ${a.students.roll}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-foreground font-medium">
                          {a.transport_routes?.route_name || "Route"}
                        </div>
                        <div className="text-[12px] text-text-muted">
                          {a.transport_routes?.transport_vehicles?.vehicle_no || "—"}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-text-secondary">{a.pickup_stop || "—"}</td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatTaka(a.transport_routes?.monthly_fee ?? 0)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleUnassign(a.id)}
                          aria-label="Remove from transport"
                        >
                          <Trash2 className="size-4 text-text-muted hover:text-destructive" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Vehicle Dialog */}
      <Dialog open={vehicleOpen} onOpenChange={setVehicleOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add transport vehicle</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddVehicle} className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-no">Vehicle Registration No.</Label>
                <Input
                  id="v-no"
                  value={vNo}
                  onChange={(e) => setVNo(e.target.value)}
                  placeholder="e.g. Noakhali-Cha-11-0421"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-type">Type</Label>
                <Select
                  value={vType}
                  onValueChange={(v) => setVType(v as typeof vType)}
                >
                  <SelectTrigger id="v-type" aria-label="Vehicle type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="microbus">Microbus</SelectItem>
                    <SelectItem value="bus">Bus</SelectItem>
                    <SelectItem value="van">Van</SelectItem>
                    <SelectItem value="auto">Auto / CNG</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-driver">Driver Name</Label>
                <Input id="v-driver" value={vDriver} onChange={(e) => setVDriver(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-phone">Driver Phone</Label>
                <Input id="v-phone" value={vDriverPhone} onChange={(e) => setVDriverPhone(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="v-cap">Seat Capacity</Label>
                <Input
                  id="v-cap"
                  type="number"
                  min="1"
                  max="120"
                  value={vCap}
                  onChange={(e) => setVCap(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="v-helper">Helper / Attendant</Label>
                <Input id="v-helper" value={vHelper} onChange={(e) => setVHelper(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVehicleOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Save vehicle</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Route Dialog */}
      <Dialog open={routeOpen} onOpenChange={setRouteOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create transport route</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddRoute} className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="r-name">Route Name</Label>
                <Input
                  id="r-name"
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                  placeholder="e.g. Route A — Bosurhat Bazar"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-vehicle">Assigned Vehicle</Label>
                <Select
                  value={rVehicleId || "_none"}
                  onValueChange={(v) => setRVehicleId(v === "_none" ? "" : v)}
                >
                  <SelectTrigger id="r-vehicle" aria-label="Assigned Vehicle">
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">Optional</SelectItem>
                    {vehicles.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.vehicle_no} ({v.driver_name})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-start">Starting Point</Label>
              <Input
                id="r-start"
                value={rStart}
                onChange={(e) => setRStart(e.target.value)}
                placeholder="e.g. Companiganj Zero Point"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-stops">Pickup Stops (comma-separated)</Label>
              <Input
                id="r-stops"
                value={rStops}
                onChange={(e) => setRStops(e.target.value)}
                placeholder="e.g. Zero Point, College Gate, Hospital Road"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="r-pickup">Pickup Time</Label>
                <Input id="r-pickup" value={rPickup} onChange={(e) => setRPickup(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-drop">Drop Time</Label>
                <Input id="r-drop" value={rDrop} onChange={(e) => setRDrop(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="r-fee">Monthly Fee (BDT)</Label>
                <Input id="r-fee" type="number" min="0" value={rFee} onChange={(e) => setRFee(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRouteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Save route</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Student Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign student to transport route</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssignStudent} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="a-route">Route</Label>
              <Select
                value={aRouteId || undefined}
                onValueChange={setARouteId}
              >
                <SelectTrigger id="a-route" aria-label="Route">
                  <SelectValue placeholder="Select route" />
                </SelectTrigger>
                <SelectContent>
                  {routes.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.route_name} ({formatTaka(r.monthly_fee)}/mo)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-student">Student</Label>
              <Select
                value={aStudentId || undefined}
                onValueChange={setAStudentId}
              >
                <SelectTrigger id="a-student" aria-label="Student">
                  <SelectValue placeholder="Select student" />
                </SelectTrigger>
                <SelectContent>
                  {students
                    .filter((s) => !assignedStudentIds.has(s.id))
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({s.classes?.name || "Class"} · Roll {s.roll})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-stop">Pickup Stop</Label>
              <Input
                id="a-stop"
                value={aStop}
                onChange={(e) => setAStop(e.target.value)}
                placeholder="e.g. College Gate"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Assign student</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
