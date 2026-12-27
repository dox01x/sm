"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Building2,
  Plus,
  Search,
  Trash2,
  Pencil,
  DoorOpen,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  resolveColumnsForRows,
  resolveRoomRows,
  type DoorPosition,
} from "@/lib/exam-seat-utils";
import {
  fetchRoomsWithLayout,
  isMissingLayoutColumnError,
  writeCachedRoomLayout,
} from "@/lib/room-layout-storage";

type Room = {
  id: string;
  name: string;
  capacity: number;
  tables_count: number;
  seats_per_table: number;
  columns_count: number;
  rows_count: number;
  door_position: DoorPosition;
  order_index: number;
};

const DOOR_LABELS: Record<DoorPosition, string> = {
  front_left: "Front left",
  front_right: "Front right",
  back_left: "Back left",
  back_right: "Back right",
};

export function RoomsTab() {
  const supabase = useMemo(() => createClient(), []);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);

  const [roomDialogOpen, setRoomDialogOpen] = useState(false);
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    prefix: "Room ",
    startNumber: "101",
    count: "6",
    tablesCount: "20",
    seatsPerTable: "2",
    columnsCount: "3",
  });
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 300);

  const [roomForm, setRoomForm] = useState({
    id: "",
    name: "",
    capacity: 40,
    tables_count: 20,
    seats_per_table: 2,
    columns_count: 3,
    rows_count: 7,
    door_position: "front_left" as DoorPosition,
    order_index: 0,
  });
  const [rowsDraft, setRowsDraft] = useState("7");
  const [colsDraft, setColsDraft] = useState("3");
  const [formError, setFormError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const [confirmDeleteState, setConfirmDeleteState] = useState<{
    open: boolean;
    room: Room | null;
  }>({ open: false, room: null });

  const loadData = useCallback(async () => {
    try {
      const loadedRooms = await fetchRoomsWithLayout(supabase);
      setRooms(loadedRooms);
    } catch {
      toast.error("Failed to load rooms");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredRooms = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((r) => r.name.toLowerCase().includes(q));
  }, [rooms, debouncedSearch]);

  const metrics = useMemo(() => {
    const totalCapacity = rooms.reduce(
      (acc, r) =>
        acc +
        (r.tables_count * r.seats_per_table > 0
          ? r.tables_count * r.seats_per_table
          : r.capacity),
      0
    );
    const totalTables = rooms.reduce(
      (acc, r) => acc + (r.tables_count || 0),
      0
    );
    return {
      totalRooms: rooms.length,
      totalCapacity,
      totalTables,
    };
  }, [rooms]);

  const kpiItems: ExamKpiItem[] = useMemo(
    () => [
      {
        id: "rooms-count",
        label: "Rooms",
        value: metrics.totalRooms.toLocaleString(),
        primaryFact: "Classrooms & examination halls",
      },
      {
        id: "rooms-capacity",
        label: "Total seating capacity",
        value: metrics.totalCapacity.toLocaleString(),
        badge:
          metrics.totalCapacity > 0
            ? { text: "Ready", tone: "accent" }
            : { text: "Unconfigured", tone: "neutral" },
        primaryFact: "Examinee seats across all rooms",
      },
      {
        id: "rooms-benches",
        label: "Total benches",
        value: metrics.totalTables.toLocaleString(),
        primaryFact: "Benches & desks set",
      },
    ],
    [metrics]
  );

  const openAddRoom = () => {
    setRoomForm({
      id: "",
      name: "",
      capacity: 40,
      tables_count: 20,
      seats_per_table: 2,
      columns_count: 3,
      rows_count: 7,
      door_position: "front_left",
      order_index: rooms.length + 1,
    });
    setRowsDraft("7");
    setColsDraft("3");
    setFormError("");
    setRoomDialogOpen(true);
  };

  const openEditRoom = (room: Room) => {
    const computedCap =
      room.tables_count > 0
        ? room.tables_count * (room.seats_per_table || 2)
        : room.capacity;
    const resolvedCols = room.columns_count ?? 3;
    const resolvedRows =
      room.rows_count ?? resolveRoomRows(room.tables_count ?? 20, resolvedCols);
    setRoomForm({
      id: room.id,
      name: room.name,
      capacity: computedCap,
      tables_count: room.tables_count ?? 20,
      seats_per_table: room.seats_per_table ?? 2,
      columns_count: resolvedCols,
      rows_count: resolvedRows,
      door_position: room.door_position ?? "front_left",
      order_index: room.order_index ?? 1,
    });
    setRowsDraft(String(resolvedRows));
    setColsDraft(String(resolvedCols));
    setFormError("");
    setRoomDialogOpen(true);
  };

  const validateForm = () => {
    if (!roomForm.name.trim()) {
      setFormError("Room name is required.");
      return false;
    }
    if (roomForm.tables_count < 0) {
      setFormError("Number of tables cannot be negative.");
      return false;
    }
    if (roomForm.seats_per_table < 1) {
      setFormError("Seats per table must be at least 1.");
      return false;
    }
    if (roomForm.tables_count === 0 && roomForm.capacity < 0) {
      setFormError("Room capacity cannot be negative.");
      return false;
    }
    setFormError("");
    return true;
  };

  const handleSaveRoom = async () => {
    if (!validateForm()) return;
    setSubmitting(true);
    try {
      const calculatedCap =
        roomForm.tables_count > 0
          ? roomForm.tables_count * roomForm.seats_per_table
          : roomForm.capacity;

      const basePayload = {
        name: roomForm.name.trim(),
        capacity: calculatedCap,
        tables_count: roomForm.tables_count,
        seats_per_table: roomForm.seats_per_table,
        order_index: roomForm.order_index,
      };
      const fullPayload = {
        ...basePayload,
        columns_count: roomForm.columns_count,
        door_position: roomForm.door_position,
      };

      if (roomForm.id) {
        const { error } = await supabase
          .from("rooms")
          .update(fullPayload)
          .eq("id", roomForm.id);
        if (error) {
          if (!isMissingLayoutColumnError(error)) throw error;
          const { error: fallbackErr } = await supabase
            .from("rooms")
            .update(basePayload)
            .eq("id", roomForm.id);
          if (fallbackErr) throw fallbackErr;
        }
        writeCachedRoomLayout(roomForm.id, {
          columns_count: roomForm.columns_count,
          rows_count: roomForm.rows_count,
          door_position: roomForm.door_position,
        });
        toast.success("Room updated");
      } else {
        const { data: inserted, error } = await supabase
          .from("rooms")
          .insert(fullPayload)
          .select("id")
          .single();
        if (error) {
          if (!isMissingLayoutColumnError(error)) throw error;
          const { data: fbInserted, error: fallbackErr } = await supabase
            .from("rooms")
            .insert(basePayload)
            .select("id")
            .single();
          if (fallbackErr) throw fallbackErr;
          if (fbInserted?.id) {
            writeCachedRoomLayout(fbInserted.id, {
              columns_count: roomForm.columns_count,
              rows_count: roomForm.rows_count,
              door_position: roomForm.door_position,
            });
          }
        } else if (inserted?.id) {
          writeCachedRoomLayout(inserted.id, {
            columns_count: roomForm.columns_count,
            rows_count: roomForm.rows_count,
            door_position: roomForm.door_position,
          });
        }
        toast.success("Room added");
      }
      setRoomDialogOpen(false);
      void loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save room");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRoom = async () => {
    const room = confirmDeleteState.room;
    if (!room || deleting) return;

    setDeleting(true);
    try {
      const [seatRes, dutyRes] = await Promise.all([
        supabase
          .from("exam_seat_plans")
          .select("id", { count: "exact", head: true })
          .eq("room_id", room.id),
        supabase
          .from("exam_duties")
          .select("id", { count: "exact", head: true })
          .eq("room_id", room.id),
      ]);
      const linkedSeats = seatRes.count ?? 0;
      const linkedDuties = dutyRes.count ?? 0;
      if (linkedSeats > 0 || linkedDuties > 0) {
        toast.error(
          `Cannot delete "${room.name}": referenced by ${linkedSeats} seat plan(s) and ${linkedDuties} exam duty assignment(s). Clear them first.`
        );
        setConfirmDeleteState({ open: false, room: null });
        return;
      }

      const { error } = await supabase.from("rooms").delete().eq("id", room.id);
      if (error) throw error;
      toast.success(`Room "${room.name}" deleted`);
      setConfirmDeleteState({ open: false, room: null });
      void loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete room");
    } finally {
      setDeleting(false);
    }
  };

  const handleBatchAddRooms = async () => {
    const startNo = Number.parseInt(batchForm.startNumber, 10);
    const count = Number.parseInt(batchForm.count, 10);
    const parsedTables = Number.parseInt(batchForm.tablesCount, 10);
    const parsedSeats = Number.parseInt(batchForm.seatsPerTable, 10);
    const parsedCols = Number.parseInt(batchForm.columnsCount, 10);
    const tables = Number.isFinite(parsedTables) ? Math.max(0, parsedTables) : 20;
    const seats = Number.isFinite(parsedSeats) ? Math.max(1, parsedSeats) : 2;
    const cols = Number.isFinite(parsedCols) ? Math.max(1, Math.min(8, parsedCols)) : 3;
    if (!Number.isFinite(startNo) || !Number.isFinite(count) || count < 1 || count > 30) {
      toast.error("Enter a valid starting room number and count (1â€“30)");
      return;
    }

    setSubmitting(true);
    try {
      const existingNames = new Set(rooms.map((r) => r.name.trim().toLowerCase()));
      const baseOrder = rooms.reduce(
        (max, r) => Math.max(max, Number(r.order_index ?? 0)),
        0
      );
      const payloads: Array<{
        name: string;
        capacity: number;
        tables_count: number;
        seats_per_table: number;
        columns_count: number;
        door_position: DoorPosition;
        order_index: number;
      }> = [];

      for (let i = 0; i < count; i++) {
        const roomName = `${batchForm.prefix}${startNo + i}`.trim();
        if (existingNames.has(roomName.toLowerCase())) continue;
        payloads.push({
          name: roomName,
          capacity: tables * seats,
          tables_count: tables,
          seats_per_table: seats,
          columns_count: cols,
          door_position: "front_left",
          order_index: baseOrder + payloads.length + 1,
        });
      }

      if (payloads.length === 0) {
        toast.info("All rooms in that range already exist.");
        setBatchDialogOpen(false);
        return;
      }

      const { error } = await supabase.from("rooms").insert(payloads);
      if (error) {
        if (error.code === "23505") {
          toast.error("One or more room names already exist. Refresh and try a different range.");
          void loadData();
          return;
        }
        if (!isMissingLayoutColumnError(error)) throw error;
        const legacyPayloads = payloads.map(({ columns_count: _c, door_position: _d, ...rest }) => rest);
        const { data: insertedFallback, error: fbErr } = await supabase
          .from("rooms")
          .insert(legacyPayloads)
          .select("id");
        if (fbErr) {
          if (fbErr.code === "23505") {
            toast.error("One or more room names already exist. Refresh and try a different range.");
            void loadData();
            return;
          }
          throw fbErr;
        }
        for (const row of insertedFallback ?? []) {
          if (row.id) {
            writeCachedRoomLayout(row.id, {
              columns_count: cols,
              door_position: "front_left",
            });
          }
        }
      }

      toast.success(`Added ${payloads.length} room${payloads.length === 1 ? "" : "s"}`);
      setBatchDialogOpen(false);
      void loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to batch add rooms");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  // Mini floor preview metrics capped cleanly so large halls remain legible
  const previewCols = Math.max(1, Math.min(8, roomForm.columns_count || 3));
  const previewRows = Math.max(1, Math.min(8, roomForm.rows_count || 1));
  const totalPreviewBenches = Math.max(0, roomForm.tables_count || 0);

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      <ExamKpiStrip items={kpiItems} ariaLabel="Examination room metrics" />

      {rooms.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No rooms yet"
          description="Add classrooms and examination halls with bench counts and floor layout to build seat plans."
          action={{
            label: "Add first room",
            icon: Plus,
            variant: "default",
            onClick: openAddRoom,
          }}
          secondaryAction={{
            label: "Batch add rooms",
            variant: "outline",
            onClick: () => setBatchDialogOpen(true),
          }}
        />
      ) : (
        <section
          aria-label="Exam halls and classrooms"
          className={cn(DASH_CARD, "overflow-hidden")}
        >
          <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className={DASH_SECTION_TITLE}>Exam halls &amp; classrooms</h2>
              <Badge variant="neutral" className="tabular-nums">
                {filteredRooms.length}{" "}
                {filteredRooms.length === 1 ? "room" : "rooms"}
              </Badge>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 min-w-0 sm:w-60">
                <Search
                  className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                  strokeWidth={1.75}
                />
                <Input
                  type="search"
                  aria-label="Search rooms"
                  placeholder="Search rooms..."
                  className="pl-9 h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Batch add rooms"
                onClick={() => setBatchDialogOpen(true)}
                className="h-11 sm:h-10 px-3 rounded-lg border-border-strong bg-card gap-1.5 shrink-0"
              >
                <Wand2 className="size-4 text-primary" strokeWidth={1.75} />
                <span className="hidden sm:inline">Batch add</span>
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={openAddRoom}
                className="h-11 sm:h-10 px-3.5 sm:px-4 rounded-lg gap-1.5 font-semibold shrink-0"
              >
                <Plus className="size-4" strokeWidth={1.75} />
                <span>Add room</span>
              </Button>
            </div>
          </div>

          {filteredRooms.length === 0 ? (
            <div className="py-12 px-5 text-center space-y-2">
              <p className="text-[14px] text-text-muted">
                No rooms match &quot;{searchQuery}&quot;.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSearchQuery("")}
              >
                Clear search
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block w-full max-w-full overflow-x-auto thin-scrollbar">
                <Table variant="plain">
                  <TableHeader>
                    <TableRow className="border-b border-border-strong hover:bg-transparent">
                      <TableHead className="w-12 text-center">#</TableHead>
                      <TableHead>Room name</TableHead>
                      <TableHead className="text-center">Benches</TableHead>
                      <TableHead className="text-center">
                        Seats / bench
                      </TableHead>
                      <TableHead className="text-center">Grid layout</TableHead>
                      <TableHead className="text-center">Door</TableHead>
                      <TableHead className="text-center">Capacity</TableHead>
                      <TableHead className="text-center">Order</TableHead>
                      <TableHead className="text-right w-24">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRooms.map((room, idx) => {
                      const seatCap =
                        room.tables_count > 0
                          ? room.tables_count * room.seats_per_table
                          : room.capacity;
                      return (
                        <TableRow
                          key={room.id}
                          className="hover:bg-surface-hover transition-colors"
                        >
                          <TableCell className="text-center tabular-nums text-[13px] text-text-muted">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="font-semibold text-foreground text-[14px]">
                            {room.name}
                          </TableCell>
                          <TableCell className="text-center tabular-nums text-[13.5px] text-foreground">
                            {room.tables_count ?? "â€”"}
                          </TableCell>
                          <TableCell className="text-center tabular-nums text-[13.5px] text-foreground">
                            {room.seats_per_table ?? "â€”"}
                          </TableCell>
                          <TableCell className="text-center tabular-nums text-[13px] text-text-muted">
                            {room.tables_count > 0
                              ? `${room.rows_count} rows Ã— ${room.columns_count} cols`
                              : "â€”"}
                          </TableCell>
                          <TableCell className="text-center text-[13px] text-text-secondary">
                            {DOOR_LABELS[room.door_position] || "Front left"}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="default" className="tabular-nums">
                              {seatCap} seats
                            </Badge>
                          </TableCell>
                          <TableCell className="text-center tabular-nums text-[13px] text-text-muted">
                            {room.order_index ?? idx + 1}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="size-9 text-text-secondary hover:text-foreground"
                                onClick={() => openEditRoom(room)}
                                aria-label={`Edit ${room.name}`}
                                title="Edit room"
                              >
                                <Pencil className="size-3.5" strokeWidth={1.75} />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() =>
                                  setConfirmDeleteState({ open: true, room })
                                }
                                aria-label={`Delete ${room.name}`}
                                title="Delete room"
                              >
                                <Trash2 className="size-3.5" strokeWidth={1.75} />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Hairline List */}
              <div className="md:hidden divide-y divide-border">
                {filteredRooms.map((room, idx) => {
                  const seatCap =
                    room.tables_count > 0
                      ? room.tables_count * room.seats_per_table
                      : room.capacity;
                  return (
                    <div key={room.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[13px] text-text-muted tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="text-[15px] font-semibold text-foreground truncate">
                              {room.name}
                            </span>
                          </div>
                          <p className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                            {room.tables_count > 0
                              ? `${room.tables_count} benches Ã— ${room.seats_per_table} seats Â· ${room.rows_count}Ã—${room.columns_count} grid`
                              : "Manual capacity"}
                          </p>
                        </div>
                        <Badge variant="default" className="tabular-nums shrink-0">
                          {seatCap} seats
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[13px] text-text-secondary">
                          Door: {DOOR_LABELS[room.door_position] || "Front left"}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-11 sm:h-9 px-3 sm:px-2.5 text-text-secondary"
                            onClick={() => openEditRoom(room)}
                          >
                            <Pencil className="size-3.5 mr-1" /> Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-11 sm:h-9 px-3 sm:px-2.5 text-destructive hover:bg-destructive/10"
                            onClick={() =>
                              setConfirmDeleteState({ open: true, room })
                            }
                          >
                            <Trash2 className="size-3.5 mr-1" /> Delete
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* Dialog: Add / Edit Room */}
      <Dialog open={roomDialogOpen} onOpenChange={setRoomDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold flex items-center gap-2">
              <Building2 className="size-4 text-primary" strokeWidth={1.75} />
              <span>{roomForm.id ? "Edit room" : "Add room"}</span>
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Define room name, bench count, seat capacity, and floor grid.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveRoom();
            }}
            className="space-y-4 py-2"
          >
            <div className="space-y-1.5">
              <Label htmlFor="room-name-input" className="font-semibold">
                Room name *
              </Label>
              <Input
                id="room-name-input"
                value={roomForm.name}
                onChange={(e) => {
                  setRoomForm((p) => ({ ...p, name: e.target.value }));
                  if (formError) setFormError("");
                }}
                placeholder="e.g. Room 101, Main Auditorium, Hall A"
                className="h-11 rounded-lg border-border-strong bg-background text-base md:text-sm font-medium"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="room-tables-input" className="font-semibold">
                  Number of benches
                </Label>
                <Input
                  id="room-tables-input"
                  type="number"
                  min="0"
                  value={roomForm.tables_count}
                  onChange={(e) => {
                    const nextTables = parseInt(e.target.value, 10) || 0;
                    setRoomForm((p) => ({
                      ...p,
                      tables_count: nextTables,
                      rows_count: resolveRoomRows(
                        Math.max(1, nextTables),
                        p.columns_count
                      ),
                    }));
                  }}
                  placeholder="20"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm font-medium"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-seats-input" className="font-semibold">
                  Seats per bench
                </Label>
                <Input
                  id="room-seats-input"
                  type="number"
                  min="1"
                  value={roomForm.seats_per_table}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setRoomForm((p) => ({
                      ...p,
                      seats_per_table: Number.isFinite(parsed)
                        ? Math.max(1, parsed)
                        : 1,
                    }));
                  }}
                  placeholder="2"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="room-capacity-input" className="font-semibold">
                  Total capacity
                </Label>
                <Input
                  id="room-capacity-input"
                  type="number"
                  min="0"
                  value={
                    roomForm.tables_count > 0
                      ? roomForm.tables_count * roomForm.seats_per_table
                      : roomForm.capacity
                  }
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setRoomForm((p) => ({
                      ...p,
                      capacity: Number.isFinite(parsed)
                        ? Math.max(0, parsed)
                        : 0,
                    }));
                  }}
                  disabled={roomForm.tables_count > 0}
                  className={cn(
                    "h-11 rounded-lg border-border-strong tabular-nums text-base md:text-sm font-medium",
                    roomForm.tables_count > 0
                      ? "bg-surface-sunken text-text-secondary font-semibold"
                      : "bg-background"
                  )}
                />
                {roomForm.tables_count > 0 && (
                  <span className="text-[13px] text-text-muted tabular-nums">
                    Calculated: {roomForm.tables_count} Ã—{" "}
                    {roomForm.seats_per_table}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-order-input" className="font-semibold">
                  Sort order
                </Label>
                <Input
                  id="room-order-input"
                  type="number"
                  value={roomForm.order_index}
                  onChange={(e) =>
                    setRoomForm((p) => ({
                      ...p,
                      order_index: parseInt(e.target.value, 10) || 0,
                    }))
                  }
                  placeholder="1"
                  className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="room-rows-input" className="font-semibold">
                  Rows
                </Label>
                <Input
                  id="room-rows-input"
                  type="number"
                  min={1}
                  max={50}
                  value={rowsDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setRowsDraft(raw);
                    const parsed = parseInt(raw, 10);
                    if (!Number.isFinite(parsed) || parsed < 1) return;
                    const clampedRows = Math.min(50, parsed);
                    const effectiveTables = Math.max(
                      1,
                      roomForm.tables_count || 1
                    );
                    const nextCols =
                      clampedRows * roomForm.columns_count < effectiveTables
                        ? resolveColumnsForRows(
                          effectiveTables,
                          clampedRows,
                          12
                        )
                        : roomForm.columns_count;
                    setColsDraft(String(nextCols));
                    setRoomForm((p) => ({
                      ...p,
                      rows_count: clampedRows,
                      columns_count: nextCols,
                    }));
                  }}
                  onBlur={() => setRowsDraft(String(roomForm.rows_count))}
                  className="h-11 rounded-lg border-border-strong bg-background font-medium tabular-nums text-base md:text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="room-cols-input" className="font-semibold">
                  Columns
                </Label>
                <Input
                  id="room-cols-input"
                  type="number"
                  min={1}
                  max={12}
                  value={colsDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setColsDraft(raw);
                    const parsed = parseInt(raw, 10);
                    if (!Number.isFinite(parsed) || parsed < 1) return;
                    const clampedCols = Math.min(12, parsed);
                    const effectiveTables = Math.max(
                      1,
                      roomForm.tables_count || 1
                    );
                    const nextRows = resolveRoomRows(
                      effectiveTables,
                      clampedCols
                    );
                    setRowsDraft(String(nextRows));
                    setRoomForm((p) => ({
                      ...p,
                      columns_count: clampedCols,
                      rows_count: nextRows,
                    }));
                  }}
                  onBlur={() => setColsDraft(String(roomForm.columns_count))}
                  className="h-11 rounded-lg border-border-strong bg-background font-medium tabular-nums text-base md:text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="room-door-select" className="font-semibold">
                  Entrance door
                </Label>
                <Select
                  value={roomForm.door_position}
                  onValueChange={(v) =>
                    setRoomForm((p) => ({
                      ...p,
                      door_position: v as DoorPosition,
                    }))
                  }
                >
                  <SelectTrigger
                    id="room-door-select"
                    className="h-11 rounded-lg border-border-strong bg-card font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="front_left">Front left</SelectItem>
                    <SelectItem value="front_right">Front right</SelectItem>
                    <SelectItem value="back_left">Back left</SelectItem>
                    <SelectItem value="back_right">Back right</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Live Mini Floor Schematic */}
            <div className="rounded-xl border border-border bg-background p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[12.5px] text-text-muted tabular-nums">
                <span className="font-semibold text-text-secondary">
                  Floor layout preview
                </span>
                <span>
                  {totalPreviewBenches > 0
                    ? `${roomForm.rows_count} rows Ã— ${roomForm.columns_count} cols Â· ${DOOR_LABELS[roomForm.door_position]} door`
                    : `${DOOR_LABELS[roomForm.door_position]} door`}
                </span>
              </div>

              {totalPreviewBenches === 0 ? (
                <p className="text-[13px] text-text-muted py-2">
                  Manual capacity (no bench grid). Set benches above 0 to
                  preview seating rows.
                </p>
              ) : (
                <div className="space-y-2">
                  {(roomForm.door_position === "front_left" ||
                    roomForm.door_position === "front_right") && (
                      <div
                        className={cn(
                          "flex items-center text-[13px] font-medium text-primary",
                          roomForm.door_position === "front_right"
                            ? "justify-end"
                            : "justify-start"
                        )}
                      >
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--primary-tint)] px-2 py-0.5 text-[var(--accent-foreground)]">
                          <DoorOpen className="size-3" /> Front door
                        </span>
                      </div>
                    )}

                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${previewCols}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({
                      length: Math.min(
                        previewRows * previewCols,
                        totalPreviewBenches
                      ),
                    }).map((_, i) => (
                      <div
                        key={i}
                        className="h-3 rounded-sm border border-border-strong bg-card"
                      />
                    ))}
                  </div>

                  {(roomForm.door_position === "back_left" ||
                    roomForm.door_position === "back_right") && (
                      <div
                        className={cn(
                          "flex items-center text-[13px] font-medium text-primary",
                          roomForm.door_position === "back_right"
                            ? "justify-end"
                            : "justify-start"
                        )}
                      >
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--primary-tint)] px-2 py-0.5 text-[var(--accent-foreground)]">
                          <DoorOpen className="size-3" /> Back door
                        </span>
                      </div>
                    )}
                </div>
              )}
            </div>

            {formError && (
              <p
                role="alert"
                className="text-[13px] text-[var(--danger-text)] font-medium"
              >
                {formError}
              </p>
            )}

            <DialogFooter className="gap-2 pt-2">
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="border-border-strong"
                >
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? "Saving..."
                  : roomForm.id
                    ? "Update room"
                    : "Save room"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Batch Add Rooms Dialog */}
      <Dialog open={batchDialogOpen} onOpenChange={setBatchDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              Batch add exam rooms
            </DialogTitle>
            <DialogDescription className="text-[13.5px]">
              Create multiple numbered rooms with identical bench layouts in one step.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="batch-room-prefix" className="text-[13px]">Prefix</Label>
              <Input
                id="batch-room-prefix"
                value={batchForm.prefix}
                onChange={(e) => setBatchForm((p) => ({ ...p, prefix: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-room-start" className="text-[13px]">Start number</Label>
              <Input
                id="batch-room-start"
                type="number"
                value={batchForm.startNumber}
                onChange={(e) => setBatchForm((p) => ({ ...p, startNumber: e.target.value }))}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-room-count" className="text-[13px]">Rooms to create</Label>
              <Input
                id="batch-room-count"
                type="number"
                min="1"
                max="30"
                value={batchForm.count}
                onChange={(e) => setBatchForm((p) => ({ ...p, count: e.target.value }))}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-room-benches" className="text-[13px]">Benches / room</Label>
              <Input
                id="batch-room-benches"
                type="number"
                min="1"
                value={batchForm.tablesCount}
                onChange={(e) => setBatchForm((p) => ({ ...p, tablesCount: e.target.value }))}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-room-seats" className="text-[13px]">Seats / bench</Label>
              <Input
                id="batch-room-seats"
                type="number"
                min="1"
                max="6"
                value={batchForm.seatsPerTable}
                onChange={(e) => setBatchForm((p) => ({ ...p, seatsPerTable: e.target.value }))}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-room-cols" className="text-[13px]">Columns</Label>
              <Input
                id="batch-room-cols"
                type="number"
                min="1"
                max="8"
                value={batchForm.columnsCount}
                onChange={(e) => setBatchForm((p) => ({ ...p, columnsCount: e.target.value }))}
                className="tabular-nums"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button type="button" variant="outline" className="border-border-strong">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => void handleBatchAddRooms()}
            >
              {submitting ? "Creating rooms..." : "Create rooms"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteState.open}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setConfirmDeleteState((prev) => ({ ...prev, open: false }));
          }
        }}
        title={
          confirmDeleteState.room?.name
            ? `Delete room "${confirmDeleteState.room.name}"?`
            : "Delete this room?"
        }
        description="This room will be deleted. Seat plans or room duties using it may be affected."
        confirmLabel="Delete room"
        variant="destructive"
        loading={deleting}
        onConfirm={handleDeleteRoom}
      />
    </div>
  );
}
