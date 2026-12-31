# Configurable Final Result Semester Weights Implementation Plan

> **For agentic workers:** Implementing inline per approved spec (`docs/superpowers/specs/2026-12-30-configurable-semester-weights-design.md`).

**Goal:** Move final combined result semester percentages (`25% / 25% / 50%`) from hardcoded constants to `Settings > Academic & rules` backed by `school_info.semester_weights`, and consume them across Results and Merit/Certificates calculation.

**Architecture:** Store school-wide term percentages in a single `semester_weights` JSONB column on `school_info` (default `{"1": 25, "2": 25, "3": 50}` with a Postgres `CHECK` constraint). Resolve and validate via shared helpers in `src/lib/academic-calculator.ts`, expose editing in a focused `FinalResultWeightsCard` component inside `Settings > Academic & rules`, and wire `results/page.tsx` and `certificates-merit-engine.ts` to read from `schoolInfo.semester_weights`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Supabase (PostgreSQL), `tsx` unit tests.

**Spec:** `docs/superpowers/specs/2026-12-30-configurable-semester-weights-design.md`

## Global Constraints
- Strictly English UI, code, comments, and SQL (`AGENTS.md`).
- Reuse `SURFACE_CARD`, `SURFACE_SECTION_TITLE`, Slate Indigo tokens, WCAG 2.2 AA contrast in light and dark mode, `tabular-nums`, and native `<label>` / `<input>` / `<button type="button">`.
- Backward-compatible `school_info` queries and safe fallback to `25 / 25 / 50` when the column is absent or null.

## Review Focus
- Corrupted/partial/non-100 JSONB in DB (`{"1": 40, "2": 40, "3": 40}` or `null` or missing keys) -> safely falls back to `{ 1: 25, 2: 25, 3: 50 }` / `{ 1: 0.25, 2: 0.25, 3: 0.5 }`.
- Zero-weight term (e.g., 2-semester `50 / 50 / 0` or final-only `0 / 0 / 100`) -> excluded from `semesterBreakdown` and weighted calculation with zero divide-by-zero risk.
- All held terms having `0%` weight (e.g. only Term 1 marks entered while weights are `0 / 0 / 100`) -> returns `0` marks/GPA cleanly without `NaN`.
- Unmigrated DB environment -> `school_info` read falls back cleanly and Save surfaces a clear migration-needed error without crashing.
- Unsaved edits in Settings -> `Academic & rules` nav dot and Reload guard reflect `isWeightsDirty`, and Save stays disabled unless total equals `100%`.

---

### Task 1: Database Migration, Types, and Select Columns
- Create `supabase/migrations/20261230000001_configurable_semester_weights.sql` adding `semester_weights JSONB NOT NULL DEFAULT '{"1": 25, "2": 25, "3": 50}'::jsonb` and a `CHECK` constraint validating `0..100` whole numbers summing to `100`.
- Update `src/lib/database.types.ts` (`school_info` Row/Insert/Update) with `semester_weights?: Record<string, number> | null`.
- Update `SCHOOL_INFO_COLUMNS` in `src/lib/supabase/select-columns.ts`.

### Task 2: Weight Resolver & Zero-Weight Calculation Logic (TDD)
- Update `src/lib/constants/exam-defaults.ts` with `DEFAULT_SEMESTER_WEIGHT_PERCENTS`.
- Add failing unit tests in `tests/unit/academic-calculator.test.ts` for `resolveSemesterWeightPercents`, `resolveSemesterWeights`, `formatSemesterWeightsSummary`, custom weights, `0%` excluded term, and all-zero held-term guard.
- Implement helpers and update `calculateStudentFinalSummary` in `src/lib/academic-calculator.ts`.
- Run `npx tsx tests/unit/academic-calculator.test.ts`.

### Task 3: Settings UI (`FinalResultWeightsCard` + `settings/page.tsx`)
- Create `src/app/(dashboard)/settings/_components/FinalResultWeightsCard.tsx` matching `Exam marking rules` card chrome and footer bar, with 3 numeric `%` inputs, live total badge, quiet proportional stacked bar, inline validation, `Reset default`, `Discard`, and `Save weights`.
- Wire state, load, save (with `invalidateMasterCache("schoolInfo")`), discard, and dirty tracking (`isWeightsDirty`) into `src/app/(dashboard)/settings/page.tsx`.

### Task 4: Wire Consumers (`results/page.tsx` & `certificates-merit-engine.ts`)
- Update `src/app/(dashboard)/results/page.tsx` to use `resolveSemesterWeights(schoolInfo?.semester_weights)` in `generateFinalResult` and display dynamic active weights + `Edit in Settings` link in the Final Result banner.
- Update `src/lib/certificates-merit-engine.ts` to use `resolveSemesterWeights(schoolInfo?.semester_weights)`.

### Task 5: Full Verification
- Run `npm test`, `npm run type-check`, and `npm run lint`.
- Inspect rendered `Settings > Academic & rules` and `Results` UI if a dev server is available or check diff carefully.
