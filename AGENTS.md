# Project Guidelines: Language & Localization

## Strictly English Policy
1. **Primary Language**:
   - The entire project (frontend UI, backend logic, database comments, logs, reports, and documentation) must always be in **English**.
   - No Bengali text, script, or characters should appear anywhere in the user interface, buttons, titles, tables, forms, labels, modals, tooltips, toasts, or printable documents (invoices, slips, marksheets).

2. **Currency & Financial Representations**:
   - Currency should always be denoted in English characters as **BDT** (or **Tk** where standard), never using the Bengali currency symbol `৳`.
   - Monetary words (e.g. on receipts or payslips) must always be generated in English words (e.g., "Two Thousand Five Hundred Taka Only").

3. **Geographic & Address Fields**:
   - All divisions, districts, upazilas, and address displays must be rendered in English.
   - Any fallback or auto-parsed address must resolve to standard English names.

4. **Code & Comments**:
   - All code, variable names, functions, comments, SQL migrations, commit messages, and PR descriptions must always be written in English.

## Institutional Brand & Anti-Slop Engineering Contract

- **Institution**: Basurhat Model Madrasah (Est. 2012), Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali.
- **Audience**: Bangladeshi parents/guardians, students, teachers, and school administrators using clear, straightforward institutional English (ban Silicon Valley SaaS jargon such as `"unified system"`, `"role-scoped executive dashboard"`, `"clarity and stewardship"`, `"choose your workspace"`).
- **Single Terminology Source**: Centralize navigation, modal, breadcrumb, and role labels in `src/config/terminology.ts`.
- **Visual System**: Preserve the Slate Indigo brand palette (`#3B49DF` light; accessible WCAG 2.2 AA primary with crisp contrast in Dark Mode) and the Google Sans 5-tier variable-font hierarchy (plus ornate luxury serif certificates).

### Hard Bans (Zero Tolerance)
- NEVER ship dummy placeholders (`0123456789`, `example.com`, `name@institution.edu`, fabricated stats). Always read institution contact details from `school_info` / Settings without dummy phone fallbacks.
- NEVER ship low-contrast primary buttons in Dark Mode, unnecessary `backdrop-blur` glassmorphism on overlays/bars, abstract radar SVGs, or decorative `→` on every CTA.
- NEVER render developer chrome (`Database Connected`) in user headers, duplicate `⌘K` triggers, duplicate CTAs, or duplicate breadcrumbs (`X > X`).
- NEVER render dead OAuth buttons (`Continue with Google`) unless explicitly enabled via `NEXT_PUBLIC_ENABLE_GOOGLE_AUTH=true`.
- NEVER use `<div onClick>` or `<span onClick>` for interactive controls. Always use native `<button type="button">` or `<a href>`.
- NEVER hardcode `Full Marks: 100` for exams; always resolve `full_marks` and `pass_marks` per exam term / subject configuration.
- NEVER trigger silent `window.open()` for printable documents without an in-app Print Preview Modal.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
