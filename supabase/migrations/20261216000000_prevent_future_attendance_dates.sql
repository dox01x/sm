-- Prevent future-dated attendance records (in Asia/Dhaka institutional timezone)
-- and clean up any pre-populated future rows.

DELETE FROM public.attendance_records
WHERE att_date > (now() AT TIME ZONE 'Asia/Dhaka')::date;

CREATE OR REPLACE FUNCTION public.prevent_future_attendance_date()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_today_dhaka date;
BEGIN
  v_today_dhaka := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  IF NEW.att_date > v_today_dhaka THEN
    RAISE EXCEPTION 'Attendance cannot be recorded for future dates (% > %)', NEW.att_date, v_today_dhaka
      USING ERRCODE = '22007';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_attendance_records_no_future_date ON public.attendance_records;

CREATE TRIGGER tr_attendance_records_no_future_date
BEFORE INSERT OR UPDATE OF att_date ON public.attendance_records
FOR EACH ROW
EXECUTE FUNCTION public.prevent_future_attendance_date();
