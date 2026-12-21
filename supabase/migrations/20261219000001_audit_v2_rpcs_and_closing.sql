-- Second-Pass Audit Hardening Migration (2026-12-19)
-- Adds:
--   1. public.daily_cash_closings table (replaces browser-only localStorage cash-closing lock)
--   2. public.claim_portal_otp_attempt(UUID) atomic OTP attempt increment RPC
--   3. public.profiles last-super_admin advisory-locked guard trigger
--   4. public.payment_idempotency_keys.lock_token fencing column

BEGIN;

-- 1. Persistent Daily Cash Closings table
CREATE TABLE IF NOT EXISTS public.daily_cash_closings (
  closing_date DATE PRIMARY KEY,
  system_net_cash NUMERIC(14, 2) NOT NULL DEFAULT 0,
  physical_cash NUMERIC(14, 2) NOT NULL DEFAULT 0,
  variance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  denominations JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'unlocked')),
  signed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  signed_by_name TEXT,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unlocked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unlocked_reason TEXT,
  unlocked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.daily_cash_closings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_cash_closings_finance_select ON public.daily_cash_closings;
CREATE POLICY daily_cash_closings_finance_select ON public.daily_cash_closings
  FOR SELECT TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'));

DROP POLICY IF EXISTS daily_cash_closings_finance_insert ON public.daily_cash_closings;
CREATE POLICY daily_cash_closings_finance_insert ON public.daily_cash_closings
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'accountant'));

DROP POLICY IF EXISTS daily_cash_closings_admin_update ON public.daily_cash_closings;
CREATE POLICY daily_cash_closings_admin_update ON public.daily_cash_closings
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

-- 2. Atomic OTP attempt claim RPC (prevents concurrent brute-force race)
CREATE OR REPLACE FUNCTION public.claim_portal_otp_attempt(
  p_challenge_id UUID
)
RETURNS TABLE (
  id UUID,
  student_id UUID,
  code_hash TEXT,
  attempts INT,
  max_attempts INT,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.portal_otp_challenges AS c
  SET attempts = c.attempts + 1
  WHERE c.id = p_challenge_id
    AND c.consumed_at IS NULL
    AND c.expires_at > NOW()
    AND c.attempts < c.max_attempts
  RETURNING c.id, c.student_id, c.code_hash, c.attempts, c.max_attempts, c.expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_portal_otp_attempt(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_portal_otp_attempt(UUID) TO service_role;

-- 3. Last super_admin protection trigger (serialized via transaction advisory lock)
CREATE OR REPLACE FUNCTION public.guard_last_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_remaining INT;
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.role = 'super_admin')
     OR (TG_OP = 'UPDATE' AND OLD.role = 'super_admin' AND NEW.role IS DISTINCT FROM 'super_admin')
  THEN
    PERFORM pg_advisory_xact_lock(hashtext('public.profiles.super_admin_guard'));
    SELECT COUNT(*) INTO v_remaining
    FROM public.profiles
    WHERE role = 'super_admin' AND id <> OLD.id;

    IF v_remaining < 1 THEN
      RAISE EXCEPTION 'Cannot demote or delete the last remaining Super Admin account'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_last_super_admin ON public.profiles;
CREATE TRIGGER tr_guard_last_super_admin
  BEFORE UPDATE OF role OR DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_last_super_admin();

-- 4. Fencing lock_token column on payment_idempotency_keys
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'payment_idempotency_keys'
  ) THEN
    ALTER TABLE public.payment_idempotency_keys
      ADD COLUMN IF NOT EXISTS lock_token UUID;
  END IF;
END $$;

COMMIT;
