-- ==============================================================================
-- MIGRATION: 20261215000000_site_appearance_settings.sql
-- DESCRIPTION:
--   1. Adds Super Admin-managed `site_theme`, `site_font`, and `site_display_font`
--      columns to `public.school_info`.
--   2. Adds idempotent CHECK constraints for allowed theme and font identifiers.
--   3. Adds a BEFORE UPDATE trigger ensuring only `super_admin` authenticated
--      sessions can modify appearance columns.
-- ==============================================================================

ALTER TABLE public.school_info
  ADD COLUMN IF NOT EXISTS site_theme TEXT NOT NULL DEFAULT 'slate-indigo',
  ADD COLUMN IF NOT EXISTS site_font TEXT NOT NULL DEFAULT 'google-sans',
  ADD COLUMN IF NOT EXISTS site_display_font TEXT NOT NULL DEFAULT 'young-serif';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'school_info_site_theme_check'
      AND conrelid = 'public.school_info'::regclass
  ) THEN
    ALTER TABLE public.school_info
      ADD CONSTRAINT school_info_site_theme_check
      CHECK (
        site_theme IN (
          'slate-indigo',
          'royal-cobalt',
          'emerald-mint',
          'terracotta-navy',
          'warm-parchment',
          'sage-stone',
          'monochrome-ink'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'school_info_site_font_check'
      AND conrelid = 'public.school_info'::regclass
  ) THEN
    ALTER TABLE public.school_info
      ADD CONSTRAINT school_info_site_font_check
      CHECK (
        site_font IN (
          'google-sans',
          'inter',
          'plus-jakarta-sans',
          'dm-sans',
          'ibm-plex-sans',
          'source-sans-3',
          'geist',
          'manrope'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'school_info_site_display_font_check'
      AND conrelid = 'public.school_info'::regclass
  ) THEN
    ALTER TABLE public.school_info
      ADD CONSTRAINT school_info_site_display_font_check
      CHECK (
        site_display_font IN (
          'young-serif',
          'newsreader',
          'lora',
          'merriweather',
          'playfair-display',
          'match-sans'
        )
      );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_school_info_appearance_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
    NEW.site_theme IS DISTINCT FROM OLD.site_theme
    OR NEW.site_font IS DISTINCT FROM OLD.site_font
    OR NEW.site_display_font IS DISTINCT FROM OLD.site_display_font
  ) THEN
    IF auth.role() = 'authenticated' AND public.profile_role() IS DISTINCT FROM 'super_admin' THEN
      RAISE EXCEPTION 'Only Super Admin can change site theme or font settings'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_school_info_appearance_super_admin_only ON public.school_info;
CREATE TRIGGER tr_school_info_appearance_super_admin_only
  BEFORE UPDATE ON public.school_info
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_school_info_appearance_super_admin();
