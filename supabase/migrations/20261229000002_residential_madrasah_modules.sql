-- ==============================================================================
-- MIGRATION: 20261229000002_residential_madrasah_modules.sql
-- DESCRIPTION:
--   Full database schema & strict RLS for optional / residential madrasah modules:
--     1. Hostel & Boarding (hostel_rooms, hostel_allocations, hostel_daily_logs)
--     2. Hifz & Nazera Progress Tracker (hifz_progress_logs)
--     3. Transport Routes & Vehicles (transport_vehicles, transport_routes, transport_assignments)
--     4. Homework, Syllabus & Lesson Plans (academic_materials)
--     5. Library (library_books, library_issues)
--     6. Inventory / Store (inventory_items, inventory_transactions)
--     7. Student Discipline & Health Records (student_discipline_health_logs)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. RESIDENTIAL HOSTEL / BOARDING MANAGEMENT
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hostel_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  building_name TEXT NOT NULL,
  room_number TEXT NOT NULL,
  floor_label TEXT DEFAULT '',
  gender_wing TEXT NOT NULL DEFAULT 'boys' CHECK (gender_wing IN ('boys', 'girls', 'mixed')),
  capacity INTEGER NOT NULL DEFAULT 6 CHECK (capacity > 0 AND capacity <= 100),
  monthly_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  warden_name TEXT DEFAULT '',
  warden_phone TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'inactive')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (building_name, room_number)
);

CREATE TABLE IF NOT EXISTS public.hostel_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.hostel_rooms(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  bed_number TEXT NOT NULL DEFAULT '',
  check_in_date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_out_date DATE,
  meal_plan TEXT NOT NULL DEFAULT 'full_board' CHECK (meal_plan IN ('full_board', 'two_meals', 'breakfast_dinner', 'custom')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'vacated')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_hostel_active_student
  ON public.hostel_allocations (student_id)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.hostel_daily_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  room_id UUID REFERENCES public.hostel_rooms(id) ON DELETE SET NULL,
  log_date DATE NOT NULL,
  night_status TEXT NOT NULL DEFAULT 'present' CHECK (night_status IN ('present', 'absent', 'home_leave', 'sick')),
  breakfast BOOLEAN NOT NULL DEFAULT true,
  lunch BOOLEAN NOT NULL DEFAULT true,
  dinner BOOLEAN NOT NULL DEFAULT true,
  note TEXT DEFAULT '',
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, log_date)
);

-- ------------------------------------------------------------------------------
-- 2. HIFZ / NAZERA PROGRESS TRACKER
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hifz_progress_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  track_type TEXT NOT NULL DEFAULT 'hifz' CHECK (track_type IN ('hifz', 'nazera', 'qaida')),
  para_number INTEGER CHECK (para_number IS NULL OR (para_number >= 1 AND para_number <= 30)),
  surah_name TEXT DEFAULT '',
  sabaq TEXT DEFAULT '',          -- Daily new lesson
  sabqi TEXT DEFAULT '',          -- Recent revision (last 7 days / current Para)
  amukhta TEXT DEFAULT '',        -- Old revision (Manzil)
  lines_memorized INTEGER NOT NULL DEFAULT 0 CHECK (lines_memorized >= 0),
  quality_rating TEXT NOT NULL DEFAULT 'good' CHECK (quality_rating IN ('excellent', 'good', 'needs_practice')),
  completed_paras INTEGER NOT NULL DEFAULT 0 CHECK (completed_paras >= 0 AND completed_paras <= 30),
  remarks TEXT DEFAULT '',
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hifz_progress_student_date
  ON public.hifz_progress_logs (student_id, log_date DESC);

-- ------------------------------------------------------------------------------
-- 3. TRANSPORT ROUTES & VEHICLES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transport_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_no TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL DEFAULT 'microbus' CHECK (vehicle_type IN ('bus', 'microbus', 'van', 'auto', 'other')),
  capacity INTEGER NOT NULL DEFAULT 14 CHECK (capacity > 0 AND capacity <= 120),
  driver_name TEXT NOT NULL,
  driver_phone TEXT DEFAULT '',
  helper_name TEXT DEFAULT '',
  helper_phone TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'maintenance', 'inactive')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transport_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_name TEXT NOT NULL UNIQUE,
  vehicle_id UUID REFERENCES public.transport_vehicles(id) ON DELETE SET NULL,
  start_point TEXT NOT NULL DEFAULT '',
  end_point TEXT NOT NULL DEFAULT 'Madrasah Campus',
  stops TEXT[] NOT NULL DEFAULT '{}',
  pickup_time TEXT DEFAULT '07:30',
  drop_time TEXT DEFAULT '14:00',
  monthly_fee NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.transport_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES public.transport_routes(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  pickup_stop TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_transport_active_student
  ON public.transport_assignments (student_id)
  WHERE status = 'active';

-- ------------------------------------------------------------------------------
-- 4. HOMEWORK, SYLLABUS & LESSON PLANS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.academic_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_type TEXT NOT NULL CHECK (material_type IN ('homework', 'syllabus', 'lesson_plan')),
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.sections(id) ON DELETE SET NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_date DATE,
  academic_year TEXT DEFAULT '',
  attachment_url TEXT DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_academic_materials_class_type
  ON public.academic_materials (class_id, material_type, created_at DESC);

-- ------------------------------------------------------------------------------
-- 5. LIBRARY MANAGEMENT
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.library_books (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  isbn TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  shelf_code TEXT DEFAULT '',
  total_copies INTEGER NOT NULL DEFAULT 1 CHECK (total_copies >= 0),
  available_copies INTEGER NOT NULL DEFAULT 1 CHECK (available_copies >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.library_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id UUID NOT NULL REFERENCES public.library_books(id) ON DELETE RESTRICT,
  borrower_type TEXT NOT NULL DEFAULT 'student' CHECK (borrower_type IN ('student', 'teacher', 'staff')),
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  borrower_name TEXT NOT NULL,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  return_date DATE,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'returned', 'lost')),
  fine_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (fine_amount >= 0),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 6. INVENTORY / STORE (BOOKS, UNIFORMS, INSTITUTIONAL ASSETS)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'books' CHECK (category IN ('books', 'uniforms', 'stationery', 'furniture', 'electronics', 'other')),
  unit TEXT NOT NULL DEFAULT 'pcs',
  quantity_in_stock INTEGER NOT NULL DEFAULT 0 CHECK (quantity_in_stock >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  location TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('stock_in', 'stock_out', 'adjustment')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  reference_note TEXT DEFAULT '',
  recipient_name TEXT DEFAULT '',
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 7. STUDENT DISCIPLINE & HEALTH RECORDS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_discipline_health_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL CHECK (record_type IN ('merit', 'discipline', 'health')),
  severity TEXT NOT NULL DEFAULT 'normal' CHECK (severity IN ('low', 'normal', 'high', 'critical')),
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  action_taken TEXT DEFAULT '',
  record_date DATE NOT NULL DEFAULT CURRENT_DATE,
  guardian_notified BOOLEAN NOT NULL DEFAULT false,
  recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_by_name TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_dh_logs_student
  ON public.student_discipline_health_logs (student_id, record_date DESC);

-- ------------------------------------------------------------------------------
-- ENABLE RLS & POLICIES FOR ALL NEW TABLES
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  admin_tables TEXT[] := ARRAY[
    'hostel_rooms',
    'hostel_allocations',
    'hostel_daily_logs',
    'transport_vehicles',
    'transport_routes',
    'transport_assignments',
    'library_books',
    'library_issues',
    'inventory_items',
    'inventory_transactions'
  ];
  teacher_tables TEXT[] := ARRAY[
    'hifz_progress_logs',
    'academic_materials',
    'student_discipline_health_logs'
  ];
BEGIN
  FOREACH t IN ARRAY admin_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS %I_admin_all ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_admin_all ON public.%I FOR ALL TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant'')) WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))',
      t, t
    );
  END LOOP;

  FOREACH t IN ARRAY teacher_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS %I_staff_select ON public.%I', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_staff_write ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_staff_select ON public.%I FOR SELECT TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller'', ''class_teacher'', ''subject_teacher''))',
      t, t
    );
    EXECUTE format(
      'CREATE POLICY %I_staff_write ON public.%I FOR ALL TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''class_teacher'', ''subject_teacher'')) WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''class_teacher'', ''subject_teacher''))',
      t, t
    );
  END LOOP;
END $$;

COMMIT;
