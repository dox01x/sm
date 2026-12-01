"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2, Plus, Search, Trash2 as Trash, Pencil, Users, Hash } from "lucide-react";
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

export function RoomsTab() {
    const supabase = useMemo(() => createClient(), []);

    const [rooms, setRooms] = useState<Room[]>([]);
    const [loading, setLoading] = useState(true);

    const [roomDialogOpen, setRoomDialogOpen] = useState(false);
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
    const [formError, setFormError] = useState("");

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
        loadData();
    }, [loadData]);

    const filteredRooms = useMemo(() => {
        const q = debouncedSearch.trim().toLowerCase();
        if (!q) return rooms;
        return rooms.filter((r) => r.name.toLowerCase().includes(q));
    }, [rooms, debouncedSearch]);

    const metrics = useMemo(() => {
        const totalCapacity = rooms.reduce(
            (acc, r) => acc + (r.tables_count * r.seats_per_table > 0 ? r.tables_count * r.seats_per_table : r.capacity),
            0
        );
        const totalTables = rooms.reduce((acc, r) => acc + (r.tables_count || 0), 0);
        return {
            totalRooms: rooms.length,
            totalCapacity,
            totalTables,
        };
    }, [rooms]);

    const validateForm = () => {
        if (!roomForm.name.trim()) {
            setFormError("Room name is required");
            return false;
        }
        if (roomForm.tables_count < 0) {
            setFormError("Number of tables cannot be negative");
            return false;
        }
        if (roomForm.seats_per_table < 1) {
            setFormError("Seats per table must be at least 1");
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
                const { error } = await supabase.from("rooms").update(fullPayload).eq("id", roomForm.id);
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
                toast.success("Room updated successfully");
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
                toast.success("Room added successfully");
            }
            setRoomDialogOpen(false);
            loadData();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to save room");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDeleteRoom = async () => {
        const room = confirmDeleteState.room;
        if (!room) return;

        try {
            const { error } = await supabase.from("rooms").delete().eq("id", room.id);
            if (error) throw error;
            toast.success(`Room "${room.name}" deleted`);
            setConfirmDeleteState({ open: false, room: null });
            loadData();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to delete room");
        }
    };

    if (loading) {
        return (
            <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-64 rounded-lg" />
            </div>
        );
    }

    return (
        <div className="space-y-6 w-full max-w-full min-w-0">
            {/* Top Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 rounded-lg border border-border">
                <div className="relative w-full sm:w-64">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input type="search" placeholder="Search rooms..." className="pl-9 h-10 sm:h-9 text-xs bg-muted/40 border-border/80" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
 />
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end sm:self-center">
                    <Button className="bg-primary text-primary-foreground font-medium text-xs rounded-md hover:bg-primary/90 h-10 sm:h-9 w-full sm:w-auto px-4 shadow-none gap-1.5" onClick={() => {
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
 setFormError("");
 setRoomDialogOpen(true);
 }}
 >
                        <Plus size={15} /> Add Room
                    </Button>
                </div>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <Card className="bg-card rounded-lg border-border shadow-none">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div className="space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Configured Rooms</p>
                            <p className="kpi-value text-xl font-bold text-foreground">{metrics.totalRooms}</p>
                            <p className="text-[11px] text-muted-foreground font-medium">Classrooms &amp; Halls</p>
                        </div>
                        <div className="h-10 w-10 rounded-md bg-primary/10 text-primary flex items-center justify-center">
                            <Building2 size={18} />
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-card rounded-lg border-border shadow-none">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div className="space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Seating Capacity</p>
                            <p className="kpi-value text-xl font-bold text-foreground">{metrics.totalCapacity}</p>
                            <p className="text-[11px] text-muted-foreground font-medium">Examinees capacity</p>
                        </div>
                        <div className="h-10 w-10 rounded-md bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] flex items-center justify-center">
                            <Users size={18} />
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-card rounded-lg border-border shadow-none col-span-2 md:col-span-1">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div className="space-y-0.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Tables</p>
                            <p className="kpi-value text-xl font-bold text-foreground">{metrics.totalTables}</p>
                            <p className="text-[11px] text-muted-foreground font-medium">Benches &amp; Desks</p>
                        </div>
                        <div className="h-10 w-10 rounded-md bg-[var(--info-bg)] text-[var(--info-text)] border border-[var(--info-border)] flex items-center justify-center">
                            <Hash size={18} />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {filteredRooms.length === 0 ? (
                <Card className="border-dashed border-2 border-border bg-transparent shadow-none rounded-lg">
                    <CardContent className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                        <Building2 size={40} strokeWidth={1.2} className="text-muted-foreground/40" />
                        <h3 className="font-semibold text-lg text-foreground">No Rooms Configured</h3>
                        <p className="text-xs text-muted-foreground max-w-sm">
                            Click &quot;Add Room&quot; to configure classrooms and examination halls with seating tables.
                        </p>
                    </CardContent>
                </Card>
            ) : (
                <Card className="rounded-lg shadow-none border-border bg-card overflow-hidden">
                    <CardHeader className="py-3 px-4 bg-muted/20 border-b border-border flex flex-row items-center justify-between">
                        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                            <Building2 size={14} className="text-primary" /> Exam Halls &amp; Classrooms
                        </CardTitle>
                        <Badge variant="secondary" className="text-[10px] font-bold">
                            {filteredRooms.length} Rooms
                        </Badge>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="w-full max-w-full overflow-x-auto">
                            <Table variant="plain">
                                <TableHeader>
                                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                                        <TableHead className=" w-12 text-center">#</TableHead>
                                        <TableHead>Room Name</TableHead>
                                        <TableHead className=" text-center">Tables / Benches</TableHead>
                                        <TableHead className=" text-center">Seats / Table</TableHead>
                                        <TableHead className=" text-center">Layout</TableHead>
                                        <TableHead className=" text-center">Total Capacity</TableHead>
                                        <TableHead className=" text-center">Sort Order</TableHead>
                                        <TableHead className=" text-right w-24">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredRooms.map((room, idx) => (
                                        <TableRow key={room.id} className="hover:bg-muted/20">
                                            <TableCell className="text-center font-sans tabular-nums text-xs text-muted-foreground">
                                                {idx + 1}
                                            </TableCell>
                                            <TableCell className="font-semibold text-foreground text-xs">
                                                {room.name}
                                            </TableCell>
                                            <TableCell className="text-center font-sans tabular-nums text-xs text-foreground">
                                                {room.tables_count ?? "—"}
                                            </TableCell>
                                            <TableCell className="text-center font-sans tabular-nums text-xs text-foreground">
                                                {room.seats_per_table ?? "—"}
                                            </TableCell>
                                            <TableCell className="text-center font-sans tabular-nums text-xs text-muted-foreground">
                                                {room.tables_count > 0
                                                    ? `${room.rows_count} Rows × ${room.columns_count} Cols`
                                                    : "—"}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Badge variant="outline" className="font-sans tabular-nums text-xs font-bold border-primary/30 text-primary">
                                                    {(room.tables_count > 0 ? room.tables_count * room.seats_per_table : room.capacity)} seats
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-center font-sans tabular-nums text-xs text-muted-foreground">
                                                {room.order_index ?? idx + 1}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button variant="ghost" size="sm" className="h-10 w-10 sm:h-8 sm:w-8 p-0 text-muted-foreground hover:text-foreground" onClick={() => {
 const computedCap = room.tables_count > 0
 ? room.tables_count * (room.seats_per_table || 2)
 : room.capacity;
 setRoomForm({
 id: room.id,
 name: room.name,
 capacity: computedCap,
 tables_count: room.tables_count ?? 20,
 seats_per_table: room.seats_per_table ?? 2,
 columns_count: room.columns_count ?? 3,
 rows_count: room.rows_count ?? resolveRoomRows(room.tables_count ?? 20, room.columns_count ?? 3),
 door_position: room.door_position ?? "front_left",
 order_index: room.order_index ?? 1,
 });
 setFormError("");
 setRoomDialogOpen(true);
 }}
 >
                                                        <Pencil size={13} />
                                                    </Button>
                                                    <Button variant="ghost" size="sm" className="h-10 w-10 sm:h-8 sm:w-8 p-0 text-muted-foreground hover:text-destructive" onClick={() => setConfirmDeleteState({ open: true, room })}
 >
                                                        <Trash size={13} />
                                                    </Button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Dialog: Add/Edit Room */}
            <Dialog open={roomDialogOpen} onOpenChange={setRoomDialogOpen}>
                <DialogContent className="sm:max-w-md ">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold flex items-center gap-2">
                            <Building2 size={18} className="text-primary" />
                            {roomForm.id ? "Edit Room" : "Add Room"}
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Define hall name, table count, and seating arrangement.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveRoom();
                        }}
                        className="space-y-4 py-2"
                    >
                        <div className="space-y-1.5">
                            <Label className="text-xs font-semibold">Room Name / Number *</Label>
                            <Input value={roomForm.name} onChange={(e) => {
 setRoomForm((p) => ({ ...p, name: e.target.value }));
 if (formError) setFormError("");
 }}
 placeholder="e.g. Room 101, Main Auditorium, Hall A"
 className=" h-9 text-xs font-medium"
 />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Number of Tables</Label>
                                <Input type="number" min="0" value={roomForm.tables_count} onChange={(e) => {
 const nextTables = parseInt(e.target.value, 10) || 0;
 setRoomForm((p) => ({
 ...p,
 tables_count: nextTables,
 rows_count: resolveRoomRows(Math.max(1, nextTables), p.columns_count),
 }));
 }}
 placeholder="20"
 className=" h-9 text-xs font-medium"
 />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Seats per Table</Label>
                                <Input type="number" min="1" value={roomForm.seats_per_table} onChange={(e) =>
 setRoomForm((p) => ({
 ...p,
 seats_per_table: parseInt(e.target.value, 10) || 1,
 }))
 }
 placeholder="2"
 className=" h-9 text-xs font-medium"
 />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Total Capacity</Label>
                                <Input type="number" min="0" value={ roomForm.tables_count > 0
 ? roomForm.tables_count * roomForm.seats_per_table
 : roomForm.capacity
 }
 onChange={(e) =>
 setRoomForm((p) => ({
 ...p,
 capacity: parseInt(e.target.value, 10) || 0,
 }))
 }
 disabled={roomForm.tables_count > 0}
 className={` h-9 text-xs font-medium ${
 roomForm.tables_count > 0 ? "bg-muted text-muted-foreground font-semibold" : ""
 }`}
 />
                                {roomForm.tables_count > 0 && (
                                    <span className="text-[10px] text-muted-foreground italic">
                                        Calculated: {roomForm.tables_count} × {roomForm.seats_per_table}
                                    </span>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Sort Order</Label>
                                <Input type="number" value={roomForm.order_index} onChange={(e) =>
 setRoomForm((p) => ({
 ...p,
 order_index: parseInt(e.target.value, 10) || 0,
 }))
 }
 placeholder="1"
 className=" h-9 text-xs font-medium"
 />
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Rows</Label>
                                <Input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={roomForm.rows_count}
                                    onChange={(e) => {
                                        const parsed = parseInt(e.target.value, 10);
                                        if (!Number.isFinite(parsed) || parsed < 1) return;
                                        const clampedRows = Math.min(50, parsed);
                                        const effectiveTables = Math.max(1, roomForm.tables_count || 1);
                                        const nextCols =
                                            clampedRows * roomForm.columns_count < effectiveTables
                                                ? resolveColumnsForRows(effectiveTables, clampedRows, 12)
                                                : roomForm.columns_count;
                                        setRoomForm((p) => ({
                                            ...p,
                                            rows_count: clampedRows,
                                            columns_count: nextCols,
                                        }));
                                    }}
                                    className="h-9 text-xs font-medium tabular-nums"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Columns</Label>
                                <Input
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={roomForm.columns_count}
                                    onChange={(e) => {
                                        const parsed = parseInt(e.target.value, 10);
                                        if (!Number.isFinite(parsed) || parsed < 1) return;
                                        const clampedCols = Math.min(12, parsed);
                                        const effectiveTables = Math.max(1, roomForm.tables_count || 1);
                                        const nextRows = resolveRoomRows(effectiveTables, clampedCols);
                                        setRoomForm((p) => ({
                                            ...p,
                                            columns_count: clampedCols,
                                            rows_count: nextRows,
                                        }));
                                    }}
                                    className="h-9 text-xs font-medium tabular-nums"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Entrance Door</Label>
                                <Select
                                    value={roomForm.door_position}
                                    onValueChange={(v) => setRoomForm((p) => ({ ...p, door_position: v as DoorPosition }))}
                                >
                                    <SelectTrigger className="h-9 text-xs font-medium">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="front_left">Front Left</SelectItem>
                                        <SelectItem value="front_right">Front Right</SelectItem>
                                        <SelectItem value="back_left">Back Left</SelectItem>
                                        <SelectItem value="back_right">Back Right</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {formError && (
                            <p className="text-xs text-destructive font-medium">{formError}</p>
                        )}

                        <DialogFooter className="gap-2 pt-2">
                            <DialogClose asChild>
                                <Button type="button" variant="outline" className="rounded-md text-xs font-medium h-9" >
                                    Cancel
                                </Button>
                            </DialogClose>
                            <Button type="submit" disabled={submitting} className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-md font-medium text-xs shadow-none h-9" >
                                {submitting ? "Saving..." : roomForm.id ? "Update Room" : "Save Room"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Confirm Delete Dialog */}
            <ConfirmDialog
                open={confirmDeleteState.open}
                onOpenChange={(open) => {
                    if (!open) setConfirmDeleteState({ open: false, room: null });
                }}
                title={`Delete Room "${confirmDeleteState.room?.name}"?`}
                description="This room will be removed. Existing seat plans or invigilation duties scheduled for this room may be affected."
                confirmLabel="Delete Room"
                variant="destructive"
                onConfirm={handleDeleteRoom}
            />
        </div>
    );
}
