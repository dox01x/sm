-- Migration: 20260119000000_sync_rooms_capacity.sql
-- Description: Synchronize room capacities where tables_count > 0 so that capacity = tables_count * seats_per_table.

UPDATE rooms
SET capacity = tables_count * COALESCE(NULLIF(seats_per_table, 0), 2)
WHERE tables_count > 0 AND (capacity IS NULL OR capacity = 0);
