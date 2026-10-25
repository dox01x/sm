CREATE INDEX IF NOT EXISTS idx_attendance_records_att_date
  ON public.attendance_records (att_date);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_payment_date
  ON public.tuition_payments (payment_date DESC);
