# Configurable Final Result Semester Weights — Design Spec

**Date:** 2026-12-30
**Size:** Small change

## Intent & Why
Move the annual final result semester percentages (currently hardcoded as `25% / 25% / 50%` in `SEMESTER_WEIGHTS`) into `Settings > Academic & rules` so school administrators can adjust each semester's contribution without code changes.

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Provide one school-wide weight configuration for 1st, 2nd, and 3rd Semester in `Settings > Academic & rules`.
  - Validate that weights are whole numbers `0–100` summing to exactly `100%`.
  - Allow `0%` on any term so 2-semester (`50 / 50 / 0`) or final-only (`0 / 0 / 100`) schedules work cleanly.
  - Wire the saved weights into all final result calculations, the Results page info banner, printed marksheets (already dynamic via `semesterBreakdown`), and certificate/merit calculations.
  - Preserve safe fallback to `25% / 25% / 50%` when unset or before the DB migration is applied.
- **Non-Goals:**
  - Per-class weight overrides (user confirmed school-wide single set).
  - Retroactively mutating already-saved `final_result_details` rows (historical rows already store their `weight_percent`).
  - Changing per-subject MCT vs Semester `weight_percent` (already configurable in `Examinations > Subject config`).
- **Anti-Goals:**
  - Saving totals other than `100%`.
  - Producing `NaN` or cluttering marksheets with `0%`-weight terms.
  - Introducing unrequested UI bloat, SaaS jargon, or breaking the existing `Academic & rules` design system.

## Constraints
- Strictly English UI, code, comments, and SQL (`AGENTS.md`).
- Reuse existing `Settings > Academic & rules` card system (`SURFACE_CARD`, `SURFACE_SECTION_TITLE`, footer save/discard pattern), Slate Indigo palette, WCAG 2.2 AA contrast in light/dark mode, `tabular-nums`, and native accessible form controls.
- Backward-compatible `school_info` queries in `master-data-cache.ts` and `settings/page.tsx` so the app never breaks if the new column is not yet migrated in an environment.

## Approaches Considered
1. **Single `semester_weights` JSONB column on `school_info` (Chosen):**
   - Stores percentage integers `{"1": 25, "2": 25, "3": 50}` with a Postgres `CHECK` constraint enforcing numeric `0–100` values summing to `100`.
   - Matches existing `school_info` JSONB settings (`board_subject_pairs`, `guest_invigilators`), adds only one column, and inherits `getCachedSchoolInfo()` caching and invalidation automatically.
2. **Three separate integer columns (`term1_weight`, `term2_weight`, `term3_weight`) on `school_info` (Rejected):**
   - Adds three columns and extra fallback plumbing while remaining rigid at 3 terms.
3. **Separate `semester_weight_settings` table (Rejected):**
   - Over-engineered for a single school-wide row when all other academic rules already live on `school_info`.

## Design Summary

### 1. Database Migration
- Add `semester_weights JSONB NOT NULL DEFAULT '{"1": 25, "2": 25, "3": 50}'::jsonb` to `public.school_info` with a `CHECK` constraint verifying keys `"1"`, `"2"`, `"3"` are finite numbers in `[0, 100]` whose sum equals `100`.
- Update `src/lib/database.types.ts` (`school_info` Row/Insert/Update) and `SCHOOL_INFO_COLUMNS` in `src/lib/supabase/select-columns.ts`.

### 2. Shared Resolution & Calculation Logic
- Keep `DEFAULT_SEMESTER_WEIGHT_PERCENTS = { 1: 25, 2: 25, 3: 50 }` and `SEMESTER_WEIGHTS = { 1: 0.25, 2: 0.25, 3: 0.5 }` in `src/lib/constants/exam-defaults.ts`.
- Add `resolveSemesterWeightPercents(raw)` and `resolveSemesterWeights(raw)` in `src/lib/academic-calculator.ts`:
  - Validates `raw` (accepting numeric or numeric-string values for keys `"1"`, `"2"`, `"3"` in `0..100` summing to `100`); falls back to `{ 1: 25, 2: 25, 3: 50 }` if invalid/null.
- Update `calculateStudentFinalSummary()`:
  - Skip terms whose resolved weight `w <= 0` so excluded (`0%`) semesters do not appear in `semesterBreakdown` or distort totals.
  - Keep existing partial-term normalization (`actualWeightSum`) when only a subset of weighted semesters have marks.

### 3. Consumers
- `src/app/(dashboard)/results/page.tsx`:
  - Pass `resolveSemesterWeights(schoolInfo?.semester_weights)` to `calculateStudentFinalSummary()`.
  - Replace hardcoded `1st Semester (25%) + 2nd Semester (25%) + 3rd Semester (50%)` banner text with dynamically formatted active terms (`> 0%`) and a quiet `Edit in Settings` link to `/settings?tab=academic`.
- `src/lib/certificates-merit-engine.ts`:
  - Pass `resolveSemesterWeights(schoolInfo?.semester_weights)` to `calculateStudentFinalSummary()`.

### 4. Settings UI (`Settings > Academic & rules`)
- Add a **`Final result weighting`** card (cleanly extracted to `src/app/(dashboard)/settings/_components/FinalResultWeightsCard.tsx` to avoid bloating the 2,470-line `settings/page.tsx`) placed in the `Academic & rules` tab alongside `Exam marking rules`.
- Contents:
  - Header with `Final result weighting` title and live total badge (`Total: 100%` neutral/success when valid, `Total: X% — must equal 100%` destructive when invalid).
  - 3-column responsive input grid (`1st Semester`, `2nd Semester`, `3rd Semester`) with native `<Label>`, numeric `<Input>` (`inputMode="numeric"`, `min={0}`, `max={100}`, `tabular-nums`, `%` unit adornment), inline field error if out of bounds.
  - One quiet proportional stacked bar below the inputs reflecting the active split (`0%` segments omitted) with crisp Slate Indigo + stepped neutral fills (WCAG AA contrast in light & dark mode, zero gradients/glows).
  - Footer bar matching `Exam marking rules`: dirty/saved status indicator, `Reset default` (only when values differ from 25/25/50), `Discard` (when dirty), and `Save weights` (disabled unless dirty and total equals 100%).
- Include `isWeightsDirty` in the `Academic & rules` nav rail dirty dot and reload confirmation guard in `settings/page.tsx`.

### 5. Verification
- Unit tests in `tests/unit/academic-calculator.test.ts` covering `resolveSemesterWeights`, custom weights (e.g., `20 / 30 / 50`), `0%` excluded term (`50 / 50 / 0`), and invalid fallback handling.
- Typecheck (`npm run typecheck` / `tsc --noEmit`) and visual verification of `Settings > Academic & rules` and `Results` in light & dark mode.
