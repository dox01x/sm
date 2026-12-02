---
trigger: glob
description: Enforces Basurhat Model Madrasah Slate Indigo design tokens, Google Sans 5-tier typography, WCAG 2.2 AA contrast, responsive tables, accessible modals, and official print layout rules on all UI files.
globs: "src/**/*.tsx, src/**/*.jsx, src/**/*.ts, src/**/*.css"
---

## Visual Tokens, Typography & Contrast (WCAG 2.2 AA)
- **Language**: Strictly English across every UI label, toast, error, modal, and print template (zero Bengali script, zero `৳`; always use `BDT` or `Tk`).
- **Primary Accent**: Slate Indigo (`#3B49DF` with `#FFFFFF` text in Light Mode; WCAG 2.2 AA >= 4.5:1 contrast in Dark Mode — never low-contrast muted indigo with illegible dark/black text).
- **Typography**: Preserve the existing 5-tier `Google Sans` variable-font hierarchy (`GRAD` 200 headings > `660` subheadings > `650 / GRAD 50` KPIs > `600` table headers > `450` body) and keep ornate luxury serif certificates untouched.
- **Surfaces**: Clean hairline borders and solid surfaces; avoid unnecessary `backdrop-blur` glassmorphism on headers, modals, or cards.

## Layout, Tables, Modals & Print Rules
- **Tables**: Every wide table (Attendance 1-31 grid, Payment History, Fee Structure, Subject Difficulty) MUST wrap in `overflow-x-auto` with sticky leading/action columns where needed, always-visible action buttons (`opacity-100`, not hidden until hover), and `whitespace-nowrap` on action controls. Avoid nested vertical scrollbars.
- **Modals**: Every dialog/modal MUST mount with an immediate opaque scrim (`bg-black/60` or solid overlay token), immediately clickable `Cancel` and `×` close controls on first click, and `Escape` key support.
- **Print Documents**: Every printable document (Payment Receipt, Report Card, ID Card, Admit Card, Class Roster, Admission Form, Routine, Tabulation Sheet) MUST open in an In-App A4 Print Preview Modal (with explicit Print / Save PDF action), display the real school logo from Settings when configured, never emit dummy `0123456789` phone fallbacks, and align signature blocks with `grid-cols-3 gap-12 items-start`.
- **Accessibility**: Single `<h1>` per page, sequential heading hierarchy, static `<label>` above every `<input>` (no border-colliding floating labels), native `<button type="button">` / `<a>` instead of `<div onClick>`, >= 24x24px interactive targets (44x44px mobile), and zero horizontal overflow at `375px`.
