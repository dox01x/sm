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
   - All code, variable names, functions, comments, SQL migrations, commit messages, and PR descriptions must be written in English.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
