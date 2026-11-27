export type DoorPosition = "front_left" | "front_right" | "back_left" | "back_right";
export type SeatingStrategy = "interleave" | "sequential";

export interface RoomCapacity {
    id: string;
    name: string;
    tables_count: number;
    seats_per_table: number;
    columns_count?: number;
    rows_count?: number;
    door_position?: DoorPosition;
    order_index: number;
    capacity: number; // calculated as tables_count * seats_per_table
}

export interface SectionDemand {
    class_id: string;
    section_id: string;
    student_count: number;
}

export interface SeatAllocation {
    room_id: string;
    class_id: string;
    section_id: string;
    allocated_students: number;
}

export interface RoomStudentCandidate {
    roll: string;
    name: string;
    classId: string;
    sectionId: string;
    className: string;
    sectionName: string;
}

export interface SeatOccupant extends RoomStudentCandidate {
    seatIndex: number; // 1-based within bench
    positionLabel: string;
    classKey: string;
    colorIndex: number;
}

export interface BenchAssignment {
    benchNo: number; // 1-based
    row: number; // 0-based front to back
    col: number; // 0-based left to right
    seats: Array<SeatOccupant | null>;
}

/**
 * Resolves the column count (number of bench columns across room width).
 */
export function resolveRoomColumns(room: Pick<RoomCapacity, "tables_count" | "columns_count">): number {
    if (room.columns_count && room.columns_count >= 1 && room.columns_count <= 12) {
        return Math.floor(room.columns_count);
    }
    const tables = room.tables_count || 0;
    if (tables <= 8) return 2;
    if (tables <= 24) return 3;
    return 4;
}

/**
 * Resolves the number of bench rows from front to back given total tables and column count.
 */
export function resolveRoomRows(tablesCount: number, columnsCount: number): number {
    const tables = Math.max(1, Math.floor(tablesCount || 1));
    const cols = Math.max(1, Math.floor(columnsCount || 1));
    return Math.max(1, Math.ceil(tables / cols));
}

/**
 * Computes the bench column count required to arrange `tablesCount` tables into `desiredRows` rows.
 */
export function resolveColumnsForRows(
    tablesCount: number,
    desiredRows: number,
    maxCols = 12
): number {
    const tables = Math.max(1, Math.floor(tablesCount || 1));
    const rows = Math.max(1, Math.floor(desiredRows || 1));
    const cols = Math.ceil(tables / rows);
    return Math.min(maxCols, Math.max(1, cols));
}

/**
 * Enumerates distinct row-count options achievable for `tablesCount` tables within `1..maxCols` columns.
 */
export function getRoomRowOptions(
    tablesCount: number,
    maxCols = 12
): Array<{ rows: number; cols: number }> {
    const tables = Math.max(1, Math.floor(tablesCount || 1));
    const upperCol = Math.min(maxCols, tables);
    const byRows = new Map<number, number>();
    for (let cols = 1; cols <= upperCol; cols++) {
        const rows = resolveRoomRows(tables, cols);
        if (!byRows.has(rows)) {
            byRows.set(rows, cols);
        }
    }
    return Array.from(byRows.entries())
        .map(([rows, cols]) => ({ rows, cols }))
        .sort((a, b) => a.rows - b.rows);
}

/**
 * Automatically allocates students to rooms based on capacity (sequential per section).
 * Attempts to keep students from the same section in the same or adjacent rooms.
 */
export function autoAllocateSeats(
    demands: SectionDemand[],
    rooms: RoomCapacity[]
): SeatAllocation[] {
    const allocations: SeatAllocation[] = [];

    // Sort rooms by order_index to try to keep them adjacent
    const sortedRooms = [...rooms].sort((a, b) => a.order_index - b.order_index);

    // Keep track of remaining capacity in each room
    const roomRemaining = new Map<string, number>();
    sortedRooms.forEach((r) => roomRemaining.set(r.id, r.capacity));

    for (const demand of demands) {
        let studentsToPlace = demand.student_count;

        for (const room of sortedRooms) {
            if (studentsToPlace <= 0) break;

            const available = roomRemaining.get(room.id) || 0;
            if (available > 0) {
                const placed = Math.min(studentsToPlace, available);

                allocations.push({
                    room_id: room.id,
                    class_id: demand.class_id,
                    section_id: demand.section_id,
                    allocated_students: placed,
                });

                roomRemaining.set(room.id, available - placed);
                studentsToPlace -= placed;
            }
        }
    }

    return allocations;
}

/**
 * Anti-cheating room allocation:
 * Mixes different classes/sections into each room (paired half-capacity per class group)
 * so every shared bench can seat candidates from different classes whenever >=2 classes exist.
 */
export function autoAllocateAntiCheating(
    demands: SectionDemand[],
    rooms: RoomCapacity[],
    strategy: SeatingStrategy = "interleave"
): SeatAllocation[] {
    const activeDemands = demands.filter((d) => d.student_count > 0);
    if (strategy === "sequential" || activeDemands.length <= 1) {
        return autoAllocateSeats(activeDemands, rooms);
    }

    // Group demands by class_id so different classes are interleaved per room
    const classIds = Array.from(new Set(activeDemands.map((d) => d.class_id)));
    if (classIds.length <= 1) {
        // Multiple sections of the same class: still interleave sections
        return interleaveDemandsAcrossRooms(activeDemands, rooms);
    }

    // Order demands round-robin across distinct classes so consecutive queues differ by class
    const byClass = new Map<string, SectionDemand[]>();
    for (const d of activeDemands) {
        const list = byClass.get(d.class_id) || [];
        list.push({ ...d });
        byClass.set(d.class_id, list);
    }

    const roundRobinDemands: SectionDemand[] = [];
    let added = true;
    while (added) {
        added = false;
        for (const cid of classIds) {
            const list = byClass.get(cid);
            if (list && list.length > 0) {
                roundRobinDemands.push(list.shift()!);
                added = true;
            }
        }
    }

    return interleaveDemandsAcrossRooms(roundRobinDemands, rooms);
}

function interleaveDemandsAcrossRooms(
    demands: SectionDemand[],
    rooms: RoomCapacity[]
): SeatAllocation[] {
    const sortedRooms = [...rooms]
        .filter((r) => r.capacity > 0)
        .sort((a, b) => a.order_index - b.order_index);

    const remainingDemand = new Map<string, number>();
    const demandMeta = new Map<string, SectionDemand>();
    const queueKeys: string[] = [];

    for (const d of demands) {
        if (d.student_count <= 0) continue;
        const key = `${d.class_id}||${d.section_id}`;
        remainingDemand.set(key, (remainingDemand.get(key) || 0) + d.student_count);
        if (!demandMeta.has(key)) {
            demandMeta.set(key, d);
            queueKeys.push(key);
        }
    }

    const allocMap = new Map<string, SeatAllocation>();

    for (const room of sortedRooms) {
        let roomFree = room.capacity;
        if (roomFree <= 0) continue;

        const seatsPerTable = Math.max(1, room.seats_per_table || 2);
        const targetQueues = queueKeys.filter((k) => (remainingDemand.get(k) || 0) > 0);
        if (targetQueues.length === 0) break;

        // Pair up to `seatsPerTable` distinct groups per room (half/fractional capacity each)
        // so left and right seats on every bench belong to different classes/sections.
        const activeInRoom = targetQueues.slice(0, Math.max(2, seatsPerTable));
        const sharePerGroup = Math.max(1, Math.floor(roomFree / activeInRoom.length));

        for (const key of activeInRoom) {
            if (roomFree <= 0) break;
            const rem = remainingDemand.get(key) || 0;
            if (rem <= 0) continue;
            const take = Math.min(rem, sharePerGroup, roomFree);
            if (take > 0) {
                const meta = demandMeta.get(key)!;
                const allocKey = `${room.id}||${key}`;
                allocMap.set(allocKey, {
                    room_id: room.id,
                    class_id: meta.class_id,
                    section_id: meta.section_id,
                    allocated_students: take,
                });
                remainingDemand.set(key, rem - take);
                roomFree -= take;
            }
        }

        // Fill any leftover capacity in the room from remaining active queues
        if (roomFree > 0) {
            for (const key of queueKeys) {
                if (roomFree <= 0) break;
                const rem = remainingDemand.get(key) || 0;
                if (rem <= 0) continue;
                const take = Math.min(rem, roomFree);
                if (take > 0) {
                    const meta = demandMeta.get(key)!;
                    const allocKey = `${room.id}||${key}`;
                    const existing = allocMap.get(allocKey);
                    if (existing) {
                        existing.allocated_students += take;
                    } else {
                        allocMap.set(allocKey, {
                            room_id: room.id,
                            class_id: meta.class_id,
                            section_id: meta.section_id,
                            allocated_students: take,
                        });
                    }
                    remainingDemand.set(key, rem - take);
                    roomFree -= take;
                }
            }
        }
    }

    return Array.from(allocMap.values());
}

/**
 * Maps a room's student list onto physical benches (row, col, seat).
 * When `strategy === "interleave"`, places different classes on Left/Right of each bench
 * (or uses half-offset roll pairing if only 1 class is in the room) to prevent peer copying.
 */
export function assignStudentsToBenches(
    room: RoomCapacity,
    candidates: RoomStudentCandidate[],
    strategy: SeatingStrategy = "interleave"
): BenchAssignment[] {
    const seatsPerBench = Math.max(1, room.seats_per_table || 2);
    const totalBenches =
        room.tables_count > 0
            ? room.tables_count
            : Math.max(1, Math.ceil(candidates.length / seatsPerBench));
    const cols = resolveRoomColumns({ tables_count: totalBenches, columns_count: room.columns_count });

    // Assign stable color index per class+section key
    const classKeys: string[] = [];
    const keyToColor = new Map<string, number>();
    for (const c of candidates) {
        const key = `${c.classId}::${c.sectionId}`;
        if (!keyToColor.has(key)) {
            keyToColor.set(key, classKeys.length);
            classKeys.push(key);
        }
    }

    // Group by classId first (preferred anti-cheating separation) or classKey
    const distinctClasses = Array.from(new Set(candidates.map((c) => c.classId)));
    const orderedSeats: RoomStudentCandidate[] = [];

    if (strategy === "sequential" || candidates.length <= 1) {
        orderedSeats.push(...candidates);
    } else if (distinctClasses.length >= 2) {
        // Interleave queues across distinct classes so bench seat 1 & seat 2 never share a class
        const queues = new Map<string, RoomStudentCandidate[]>();
        for (const c of candidates) {
            const q = queues.get(c.classId) || [];
            q.push(c);
            queues.set(c.classId, q);
        }
        const classOrder = Array.from(queues.keys());
        let cursor = 0;
        let remaining = candidates.length;
        while (remaining > 0) {
            let placedInBench = 0;
            const usedInThisBench = new Set<string>();
            for (let s = 0; s < seatsPerBench && remaining > 0; s++) {
                // Pick a queue not yet used on this bench if possible
                let chosenKey: string | null = null;
                for (let step = 0; step < classOrder.length; step++) {
                    const candidateKey = classOrder[(cursor + step) % classOrder.length];
                    const q = queues.get(candidateKey)!;
                    if (q.length > 0 && !usedInThisBench.has(candidateKey)) {
                        chosenKey = candidateKey;
                        break;
                    }
                }
                if (!chosenKey) {
                    // Fallback to whichever non-empty queue has most left
                    let bestLen = -1;
                    for (const k of classOrder) {
                        const len = queues.get(k)!.length;
                        if (len > bestLen) {
                            bestLen = len;
                            chosenKey = k;
                        }
                    }
                }
                if (chosenKey) {
                    const nextStudent = queues.get(chosenKey)!.shift()!;
                    orderedSeats.push(nextStudent);
                    usedInThisBench.add(chosenKey);
                    remaining--;
                    placedInBench++;
                }
            }
            if (placedInBench === 0) break;
            cursor = (cursor + 1) % classOrder.length;
        }
    } else if (classKeys.length >= 2) {
        // Single class with multiple sections: interleave sections
        const queues = new Map<string, RoomStudentCandidate[]>();
        for (const c of candidates) {
            const key = `${c.classId}::${c.sectionId}`;
            const q = queues.get(key) || [];
            q.push(c);
            queues.set(key, q);
        }
        const keys = Array.from(queues.keys());
        let remaining = candidates.length;
        while (remaining > 0) {
            for (const k of keys) {
                const q = queues.get(k)!;
                if (q.length > 0) {
                    orderedSeats.push(q.shift()!);
                    remaining--;
                }
            }
        }
    } else {
        // Single class & single section: roll-distance pairing (seat i with i + half)
        const half = Math.ceil(candidates.length / seatsPerBench);
        for (let i = 0; i < half; i++) {
            for (let s = 0; s < seatsPerBench; s++) {
                const idx = i + s * half;
                if (idx < candidates.length) {
                    orderedSeats.push(candidates[idx]);
                }
            }
        }
    }

    const benches: BenchAssignment[] = [];
    const minRows = resolveRoomRows(totalBenches, cols);
    const targetRows =
        room.rows_count && room.rows_count >= minRows
            ? Math.floor(room.rows_count)
            : minRows;
    const useColumnFirst = targetRows > minRows && totalBenches <= cols * targetRows;

    let seatCursor = 0;
    for (let b = 0; b < totalBenches; b++) {
        const row = useColumnFirst ? b % targetRows : Math.floor(b / cols);
        const col = useColumnFirst ? Math.floor(b / targetRows) : b % cols;
        const seats: Array<SeatOccupant | null> = [];
        for (let s = 0; s < seatsPerBench; s++) {
            if (seatCursor < orderedSeats.length) {
                const cand = orderedSeats[seatCursor++];
                const classKey = `${cand.classId}::${cand.sectionId}`;
                const posLabel =
                    seatsPerBench === 2
                        ? s === 0
                            ? "Left"
                            : "Right"
                        : `Seat ${s + 1}`;
                seats.push({
                    ...cand,
                    seatIndex: s + 1,
                    positionLabel: posLabel,
                    classKey,
                    colorIndex: keyToColor.get(classKey) ?? 0,
                });
            } else {
                seats.push(null);
            }
        }
        benches.push({
            benchNo: b + 1,
            row,
            col,
            seats,
        });
    }

    return benches;
}
