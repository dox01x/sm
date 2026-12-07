-- Allow unauthenticated (anon) public visitors to read published public notices
-- on the landing page (/) and public notice board (/notices) without requiring
-- SUPABASE_SERVICE_ROLE_KEY at runtime.

ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notices_public_anon_select" ON public.notices;
CREATE POLICY "notices_public_anon_select"
  ON public.notices
  FOR SELECT
  TO anon
  USING (
    is_published = true
    AND audience IN ('all', 'parents', 'students')
  );
