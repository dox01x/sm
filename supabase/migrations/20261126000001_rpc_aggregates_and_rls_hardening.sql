-- Wave 2: Postgres aggregate RPC for portal classes and stricter leave_requests RLS

CREATE OR REPLACE FUNCTION public.get_active_portal_classes()
RETURNS TABLE (
  id UUID,
  name TEXT,
  numeric_value INTEGER,
  student_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.name,
    c.numeric_value,
    COUNT(s.id)::BIGINT AS student_count
  FROM public.classes c
  LEFT JOIN public.students s ON s.class_id = c.id
  GROUP BY c.id, c.name, c.numeric_value
  ORDER BY c.numeric_value ASC NULLS LAST, c.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_active_portal_classes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_portal_classes() TO service_role, authenticated;

DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
CREATE POLICY "leave_requests_select" ON public.leave_requests
  FOR SELECT TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));
