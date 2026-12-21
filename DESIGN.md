---
name: Basurhat Model Madrasah Design System
description: Unified Editorial Slate and Indigo institutional design system ("The Orderly Academy") spanning the public gateway, authentication, staff ERP operations, and Guardian Portal.
colors:
  primary: "#3B49DF"
  primary-hover: "#2F3CC4"
  secondary: "#e5e7eb"
  accent: "#e0e7ff"
  accent-foreground: "#3730a3"
  background: "#f8fafc"
  card: "#ffffff"
  foreground: "#1e293b"
  sidebar: "#f1f5f9"
  border: "#d1d5db"
  border-strong: "#8592a6"
  text-secondary: "#475569"
  text-muted: "#475569"
  destructive: "#dc2626"
  destructive-text: "#b91c1c"
  success: "#157A4A"
  warning: "#B45309"
  info: "#2563EB"
  dark-background: "#0f172a"
  dark-card: "#1e293b"
  dark-sidebar: "#0b1120"
  dark-foreground: "#f1f5f9"
  dark-primary: "#818cf8"
  dark-link: "#a5b4fc"
  dark-border: "#334155"
  dark-border-strong: "#7c8ba1"
  dark-accent-foreground: "#c7d2fe"
  dark-text-secondary: "#cbd5e1"
  dark-text-muted: "#94a3b8"
  dark-destructive: "#f87171"
typography:
  display:
    fontFamily: "Young Serif, Georgia, Times New Roman, serif"
    fontSize: "clamp(2.5rem, 5.8vw, 5rem)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Young Serif, Georgia, Times New Roman, serif"
    fontSize: "clamp(1.9rem, 3.4vw, 2.75rem)"
    fontWeight: 400
    lineHeight: 1.06
    letterSpacing: "-0.02em"
  masthead:
    fontFamily: "Young Serif, Georgia, Times New Roman, serif"
    fontSize: "clamp(1.75rem, 2.4vw, 2.125rem)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  programme-title:
    fontFamily: "Young Serif, Georgia, Times New Roman, serif"
    fontSize: "1.75rem"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  kpi-value:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "1.9375rem"
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  section-title:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 600
    lineHeight: 1.375
    letterSpacing: "0em"
  lead:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "1.15625rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  body:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  body-compact:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "0.96875rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  ui:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "0.90625rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  table-header:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  label:
    fontFamily: "Google Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0em"
  bengali-notice:
    fontFamily: "SolaimanLipi, Nikosh, Google Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.72
    letterSpacing: "0em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  card: "16px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  section-sm: "64px"
  section-lg: "80px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.card}"
    typography: "{typography.ui}"
    rounded: "{rounded.md}"
    padding: "0 24px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.card}"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.ui}"
    rounded: "{rounded.md}"
    padding: "0 24px"
    height: "48px"
  button-masthead:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.ui}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "40px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.card}"
    padding: "24px"
  kpi-strip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.kpi-value}"
    rounded: "{rounded.card}"
    padding: "24px"
  tab-underline:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    typography: "{typography.ui}"
    padding: "0 10px"
    height: "42px"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "48px"
  pill-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "10px 8px"
  calendar-popover:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.card}"
    padding: "14px"
    width: "300px"
---

# Design System: Basurhat Model Madrasah

## Overview

**Creative North Star: "The Orderly Academy"**

Basurhat Model Madrasah's interface pairs calm editorial typography (`Young Serif`) with disciplined institutional clarity (`Google Sans`) on an alternating Slate canvas (`#f8fafc` and `#ffffff` in Light Mode; `#0f172a` and `#1e293b` in Dark Mode). Rather than imitating noisy SaaS dashboards or saturated gradient templates, every surface—across the public gateway (`/`), authentication (`/login`, `/portal/login`), staff ERP operations (`/dashboard`, `/exams`, `/students`, finance, attendance, marks, results, administration, and settings), and the Student & Guardian Portal (`/portal`)—prioritizes legibility, fast scanning, and predictable controls.

Indigo (`#3B49DF` light, `#818cf8` dark) acts exclusively as an action and interaction signal—primary buttons, links, active underlines, tab indicators, icons, and focus rings—leaving reading surfaces restful and neutral. Decorative clutter is rejected: no full-bleed slicing lines across landing sections, no sunken grey cards on light backgrounds, no `backdrop-blur` glassmorphism, no generic startup copy, and zero dummy placeholder data.

**Key Characteristics:**
- Editorial `Young Serif` display and page masthead headings (`gw-display`) grounded by crisp `Google Sans` body copy, tabular numerals, and calibrated `GRAD` axes.
- Calm Slate surfaces alternating between `#f8fafc` and `#ffffff` (Light Mode) and `#0f172a` and `#1e293b` (Dark Mode), with a cooler/deeper sidebar rail (`#f1f5f9` / `#0b1120`).
- Indigo accent reserved strictly for actionable triggers, links, active states, and focus outlines.
- Single unified card surface (`SURFACE_CARD` / `GW_CARD` / `DASH_CARD` / `Card`) with consistent `16px` (`rounded-2xl`) corners and quiet Slate-tinted ambient depth (`--shadow-card`).
- Single hairline-divided `KpiStrip` pattern across `/dashboard`, `/exams`, `/students`, and module summaries.
- Accessible by default: WCAG 2.2 AA/AAA contrast, `44px–48px` mobile touch targets (`40px` desktop masthead controls), semantic `<button type="button">` / `<Link>` controls, and reduced-motion support.

## Colors

A disciplined Slate and Indigo palette where neutrals own structural space and Indigo signals interactivity.

### Primary
- **Indigo Signal** (`#3B49DF` light / `#818cf8` dark): Used for primary action buttons (`Apply online`, `Verify document`, `Add student`, `Enter marks`), active tab underlines, progress bars, and active focus rings. Hover shifts to Deeper Indigo (`#2F3CC4`) in Light Mode and Soft Indigo (`#a5b4fc`) in Dark Mode.
- **Indigo Link & Underline** (`#3B49DF` light / `#a5b4fc` dark): Used for editorial text links, section navigation active states, feature icons, numbered admission markers, interactive KPI hover titles, and dark-mode WCAG AAA text links.
- **Indigo Accent Tint** (`#e0e7ff` light / `rgba(129, 140, 248, 0.16)` dark): Paired with Deep Indigo Ink (`#3730a3` light / `#c7d2fe` dark) on icon wells, weekday attendance pills, active class/filter badges, interactive row hovers (`--primary-pale` / `--accent`), and the `#verify` section tint.
- **Text Selection** (`#e0e7ff` background with `#1e293b` text in Light Mode; `rgba(129, 140, 248, 0.35)` with `#f8fafc` text in Dark Mode): Applied globally across public, portal, and dashboard layouts.

### Neutral
- **Canvas & Alternating Section Surfaces** (`#f8fafc` / `#0f172a` paired with `#ffffff` / `#1e293b`): Public Hero, Services, Admission, and Footer sit on Canvas (`#f8fafc` / `#0f172a`); About, Programmes, Notices, and Contact sit on Elevated White/Slate (`#ffffff` / `#1e293b`). Inside the authenticated ERP and Guardian Portal, Canvas (`#f8fafc` / `#0f172a`) holds elevated `SURFACE_CARD` containers (`#ffffff` / `#1e293b`), anchored beside the Sidebar rail (`#f1f5f9` / `#0b1120`).
- **Primary Ink** (`#1e293b` light / `#f1f5f9` dark): Used for headings, primary labels, KPI values, table cell values, and button borders/text on neutral surfaces.
- **Secondary & Muted Ink** (`#475569` secondary and `#64748b` muted in Light Mode; `#cbd5e1` secondary and `#94a3b8` muted in Dark Mode): Used for supporting descriptions, metadata labels (`Established`, `Academic session`, `Location`), table headers, and muted directional chevrons.
- **Secondary Control Surface** (`#e5e7eb` light / `#334155` dark): Used for subtle secondary fills and progress track backgrounds.
- **Structural & Interactive Borders** (`#d1d5db` / `#334155` structural `--border`; `#8592a6` / `#7c8ba1` interactive `--border-strong`): Structural borders trace cards, masthead dividers, and table hairlines, while stronger borders (`--border-strong`) frame buttons, inputs, selects, and segmented controls to satisfy WCAG 1.4.11 non-text contrast in both themes.

### Semantic & Destructive
- **Success** (`#157A4A` / `#ECFDF5` light; `#6EE7B7` / `rgba(52, 211, 153, 0.12)` dark): Used for cleared dues, passing thresholds, and active status badges.
- **Warning** (`#B45309` / `#FEF8EC` light; `#FCD34D` / `rgba(251, 191, 36, 0.12)` dark): Used for attention alerts, pending dues, and partial completion states.
- **Info** (`#2563EB` / `#EFF6FF` light; `#93C5FD` / `rgba(96, 165, 250, 0.13)` dark): Used for informational status chips (`MCT`, sync status, routine notices).
- **Destructive & Validation Error** (`#ef4444` solid, `#dc2626` text in Light Mode; `#f87171` / `#FCA5A5` in Dark Mode): Used solely for required-field indicators, inline validation alerts, urgent notice badges, error banners (`SURFACE_ALERT_DANGER`), and destructive confirmations.

### Named Rules
**The Quiet Canvas Rule.** Neutrals occupy roughly 90% of every viewport; Indigo (`#6366f1` / `#818cf8`) appears only on clickable controls, links, status icons, and active accents—never as full-bleed background fills.
**The Accessible Control Rule.** Structural hairlines use subtle `--border`, whereas every interactive input, select, checkbox, and secondary button uses `--border-strong` (`#8592a6` light / `#7c8ba1` dark) to preserve crisp non-text boundary contrast across Light and Dark modes.

## Typography

**Display & Masthead Font:** `Young Serif` (with Georgia, Times New Roman, serif fallbacks) via `--font-landing-display`.
**Body, Data & UI Font:** `Google Sans` variable font (with `GRAD` axis, system-ui, sans-serif fallbacks) via `--font-app-sans`.
**Bengali Script Fallback (`U+0980–09FF`):** Self-hosted `SolaimanLipi` (`/fonts/SolaimanLipi.woff`) with `Nikosh` local fallback via `--font-bengali-stack` and `.font-bengali` for notices, circulars, and printed notice PDFs authored in Bengali.

**Character:** Warm, authoritative serif display headings establish institutional permanence for Basurhat Model Madrasah on public gateways and every operational page masthead (`PageHeader`), while clean geometric `Google Sans` handles forms, navigation, KPI metrics (`GRAD 25`), tables, and tabular numbers (`tabular-nums`) for dates, serial numbers, currency (`BDT` / `Tk`), and GPA scales.

### Hierarchy
- **Hero Display (`h1` on `/`)** (`400`, `clamp(2.5rem, 5.8vw, 5rem)`, `1.0` line-height, `-0.02em` tracking): Exclusively used for the institution title on the landing hero.
- **Section Headline (`h2`, `GW_H2`)** (`400`, `clamp(1.9rem, 3.4vw, 2.75rem)`, `1.06` line-height, `-0.02em` tracking): Used once per major homepage section.
- **Operational Masthead (`h1` via `PageHeader`)** (`400`, `28px` mobile / `34px` desktop, `1.1` line-height, `-0.02em` tracking): Used uniformly on `/dashboard`, `/exams`, `/students`, `/students/[studentId]`, and every module page masthead.
- **Programme Division Title** (`400`, `25px` mobile / `28px` desktop, `1.25` line-height): Reserved for the four clickable study divisions (`Noorani`, `Ebtedayee`, `Dakhil`, `Hifz ul-Quran`) and numeric step counters.
- **KPI Figure (`.kpi-value`)** (`500`, `28px` mobile / `31px` desktop, `1.08` line-height, `-0.025em` tracking, `GRAD 25`, `tabular-nums`): Standardized across every `KpiStrip` cell on `/dashboard`, `/exams`, `/students`, and detail views.
- **Card & Section Title (`SURFACE_SECTION_TITLE`, `CardTitle`)** (`600`, `17px`, `1.35` line-height, `-0.015em` tracking): Standardized across dashboard cards, student roster toolbars, exam panels, and module cards (`19px` on landing editorial subsections).
- **Editorial Lead** (`400`, `17px` mobile / `18.5px` desktop, `1.6–1.7` line-height, max `50ch`): Used exclusively in Hero and About introductory paragraphs.
- **Section Intro, Contact Values & Form Inputs** (`400`, `16px`, `1.6` line-height): Prevents iOS Safari zoom on inputs and keeps reading prose effortless (`60ch`–`70ch` max measure).
- **Body, Tables & Controls** (`400–500`, `13.5px–15.5px`): `14px` masthead meta/subtitles and dropdown options, `13.5px` table cells and masthead buttons, `14.5px–15px` landing buttons and nav links.
- **Captions, Table Headers, Facts & Badges** (`600`, `13px`, `1.4` line-height): Used for `KpiStrip` labels, table `<th />` headers, metadata keys, weekday pills, and priority badges.

### Named Rules
**The Sentence-Case Rule.** Use clean Sentence case for section headings, masthead titles, card titles, form labels, tab labels, and action buttons (`Apply online`, `Verify document`, `Add student`, `Enter marks`, `New exam`, `Promote students`), reserving Title Case strictly for formal institutional/portal names (`Staff Sign In`, `Guardian Portal`, `Basurhat Model Madrasah`).
**The Tabular Numerals Rule.** Apply `tabular-nums` to all dates, grade points, percentage marks, currency totals (`BDT`), phone numbers, academic years, and serial references (`TC-2026-000042`) so figures align vertically without jitter.

## Layout

- **Public Gateway (`GW_WRAP`)**: Single centered container (`max-width: 1240px`) with synchronized horizontal gutter padding (`20px` mobile, `24px` tablet, `48px` at `xl` `1280px`) so header branding, hero copy, and lower sections share flush left/right edges.
- **Staff ERP Shell (`(dashboard)/layout.tsx`)**: Persistent collapsible Sidebar (`248px` expanded / `64px` collapsed on `lg+`, slide-out `280px` drawer below `lg`) paired with a `68px` top header bar, `MobileBottomNav` on mobile, and a centered `max-width: 1440px` workspace (`px-4 py-5 sm:px-6 lg:px-8`) with `space-y-6` vertical rhythm.
- **Guardian Portal (`/portal`)**: Dedicated `68px` `PortalHeader` (`max-width: 1280px`), priority-first `PortalSummaryStrip`, `VercelTabs` navigation, and `PortalBottomNav` on mobile.
- **Unified Page Masthead (`PageHeader`)**: Every operational page opens with `<PageHeader />` (`pb-5 border-b border-border`), pairing the `gw-display` `h1` + live institution/session metadata (`meta` or `subtitle`) on the left with `h-11 sm:h-10` right-aligned filter selects, outline utilities, refresh icon button, and primary Indigo CTA.
- **Responsive Breakpoints & Zero Overflow**: Stacks cleanly below `lg` (`1024px`); buttons and inline links enforce `min-h-11` (`44px`) on mobile (`40px` desktop masthead controls, `48px` landing CTAs), `max-w-full`, and `0px` horizontal overflow (`scrollWidth <= innerWidth`) across `390px`, `768px`, `1024px`, and `1440px`.

## Elevation & Depth

Depth relies primarily on tonal alternation (`#f8fafc` Canvas vs `#ffffff` Card in Light Mode; `#0f172a` Canvas vs `#1e293b` Card in Dark Mode) supplemented by a single restrained ambient shadow (`--shadow-card`) across every elevated card (`SURFACE_CARD`, `GW_CARD`, `DASH_CARD`, `Card`, `Table` card container, `EmptyState`, and `KpiStrip`), keeping page flow calm and uniform.

### Shadow Vocabulary
- **Card Elevation (`--shadow-card`)** (`box-shadow: 0 6px 24px -12px rgba(15, 23, 42, 0.10)` in Light Mode; `0 10px 28px -14px rgba(2, 6, 23, 0.45)` in Dark Mode): Used uniformly on `SURFACE_CARD`, `GW_CARD`, `DASH_CARD`, `Card`, `Table`, `EmptyState`, and `KpiStrip`.
- **Popover & Calendar Menu (`--shadow-menu`)** (`box-shadow: 0 8px 24px -4px rgba(15, 23, 42, 0.09), 0 2px 6px rgba(15, 23, 42, 0.04)` light / `0 12px 32px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.05)` dark): Used on `SelectContent`, `DropdownMenuContent`, `DatePicker` calendar popover, and header popovers (`z-50`–`z-[60]`).
- **Modal Dialog (`--shadow-modal`)** (`box-shadow: 0 20px 44px -8px rgba(15, 23, 42, 0.16), 0 4px 12px rgba(15, 23, 42, 0.05)` light / `0 24px 56px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.06)` dark): Used on `DialogContent`, `ConfirmDialog`, `Credenza`, and mobile navigation drawers.

### Named Rules
**The Single Card Surface Rule.** Every elevated card, KPI strip, data table container, empty state, and modal across the public gateway, Guardian Portal, and staff ERP must consume the unified `16px` (`rounded-2xl`) + `--shadow-card` surface (`SURFACE_CARD` / `GW_CARD` / `Card`)—never ad-hoc per-card shadows or mismatched `rounded-xl` outer card shells.

## Shapes

A soft architectural corner system keeps surfaces approachable without looking playful or pill-heavy:

- **16px (`rounded-2xl`)**: All elevated cards (`SURFACE_CARD`, `GW_CARD`, `Card`, `KpiStrip`), `Table` card containers, `EmptyState`, `DialogContent`, `SelectContent`, `DatePicker` calendar popover, and alert banners (`SURFACE_ALERT_*`).
- **12px (`rounded-xl`)**: File upload dropzones, `lg` institution crest containers, and `EmptyState` icon wells.
- **8px (`rounded-lg`)**: Primary and secondary buttons, masthead controls (`SURFACE_MASTHEAD_*`), form text/select/date trigger inputs, `SegmentedControl` tracks, icon wells, weekday attendance pills (`Sat`–`Thu`), and calendar day/month/year cells.
- **6px (`rounded-md`)**: Badges (`Urgent`, `Important`, status pills), active pill tab indicators, and compact calendar footer controls (`Clear`, `Today`).
- **Border Restraint**: Decorative horizontal dividers use `1px solid var(--border)` inside container bounds rather than full-viewport edge-to-edge rules. Nested cards or bordered tables inside cards automatically flatten via structural CSS anti-nesting rules (`globals.css`).
- **Motif**: Subtle eight-point geometric lattice (`StarLattice`) at `7%` opacity masked behind the Hero right column (`lg+` only) and Auth showcase panel, echoing Islamic architectural geometry without competing with foreground text.

## Components

Canonical implementations live in [surface.ts](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/surface.ts), [kpi-strip.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/kpi-strip.tsx), [page-header.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/layout/page-header.tsx), [card.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/card.tsx), [table.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/table.tsx), [tabs.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/tabs.tsx), [vercel-tabs.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/vercel-tabs.tsx), [empty-state.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/empty-state.tsx), [gateway-chrome.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/landing/gateway-chrome.tsx), [date-picker.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/date-picker.tsx), and [calendar.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/ui/calendar.tsx).

### Page Masthead (`PageHeader`)
- **Structure:** `pb-5 border-b border-border` bottom rule, optional breadcrumb, optional leading avatar/crest, `gw-display` `h1` (`28px`–`34px`), inline `meta` / `subtitle` row with semantic badges, and responsive right-aligned action toolbar.
- **Action Bar Tokens:** Masthead controls share unified heights (`h-11 sm:h-10`, `rounded-lg`): `SURFACE_MASTHEAD_SELECT`, `SURFACE_MASTHEAD_OUTLINE`, `SURFACE_MASTHEAD_ICON`, and `SURFACE_MASTHEAD_PRIMARY`.

### Hairline KPI Strip (`KpiStrip`)
- **Structure:** Single `SURFACE_CARD` container divided internally by `1px solid var(--border)` hairlines into `2`, `3`, or `4` equal columns (`p-5 sm:p-6`, `gap-3`).
- **Cell Anatomy:** Top row pairs `13px` semibold label with an optional semantic badge; middle row pairs `kpi-value` (`28px`–`31px`) with optional `BDT` prefix, unit, or progress bar; bottom row displays `primaryFact` (`text-text-secondary`) and `secondaryFact` (`text-text-muted`).
- **Interactive Cells:** Navigational (`href`) or filter-toggle (`onClick` with `aria-pressed`) cells highlight with `hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]` and shift their label to `--link`.

### Buttons (`Button`, `GW_BTN_PRIMARY`, `GW_BTN_SECONDARY`)
- **Shape:** Gently rounded rectangle (`8px` radius), `48px` height on landing CTAs (`44px` mobile / `38px–40px` desktop operational controls), `1px` active press depth (`active:translate-y-px`).
- **Primary:** Indigo fill (`#3B49DF` / `#818cf8`) with high-contrast label (`#ffffff` / `#0f172a`), hovering to `#2F3CC4` / `#a5b4fc`.
- **Outline / Secondary:** Card fill (`#ffffff` / `#1e293b`) with `1px solid var(--border-strong)` (`#8592a6` / `#7c8ba1`), hovering border and text to `--link` over a subtle Indigo pale wash (`--primary-pale` / `--accent`).

### Navigation Tabs (`VercelTabs`, `Tabs`, `SegmentedControl`)
- **Underline Tabs (`VercelTabs` & Radix `TabsList` default):** `42px` height with `border-b border-border`, `2px` Indigo bottom bar (`bg-primary`) on the active tab, and subtle Indigo pale hover pill (`--primary-pale` / `--accent`).
- **Pill & Segmented Switchers (`SegmentedControl`, `TabsList variant="pill"`):** `rounded-lg border border-border-strong bg-background p-1` track with solid `bg-primary text-primary-foreground` active pill (`rounded-md`).

### Cards, Tables & Empty States (`SURFACE_CARD`, `Card`, `Table`, `EmptyState`)
- **Corner & Surface:** Uniform `16px` (`rounded-2xl`) radius, `1px solid var(--border)`, `#ffffff` / `#1e293b` card fill, and `--shadow-card` elevation.
- **Tables:** `13px` semibold `text-text-muted` headers on subtle `bg-surface-sunken/85` strip; body rows highlight with `hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40` and selected rows with `bg-[var(--primary-tint)]`.
- **Empty States:** `rounded-2xl` card framing an `11x11` Indigo-tinted icon well (`bg-[var(--accent)] text-[var(--accent-foreground)]`), `16px` semibold title, `14px` explanation, and clear action button.

### Inputs, Selects & Custom DatePicker
- **Style:** `48px` (`h-12`) on public/auth forms and `44px sm:38px–40px` in dense ERP toolbars, `8px` (`rounded-lg`) corners, `1px solid var(--border-strong)`, `16px` mobile text to prevent Safari auto-zoom.
- **Custom DatePicker (`DatePicker` + `Calendar`):** `rounded-lg` button trigger paired with a `300px`-wide `rounded-2xl` calendar popover featuring a `Month Year` grid switcher, `42`-cell day matrix, Indigo Today ring, and `Clear` + `Today` footer actions.

### Editorial Underline Links (`.taste-link`)
- **Behavior:** Inline-flex text + icon action links (`min-h-11` on landing, `min-h-10 sm:min-h-8` via `DASH_LINK`) featuring a `2.5px` rounded Indigo underline (`::after`) that reveals smoothly on hover (`transform: scaleX`).

## Do's and Don'ts

### Do:
- **Do** use `PageHeader`, `KpiStrip`, `SURFACE_CARD` (or `Card` / `DASH_CARD` / `GW_CARD`), `Table`, `VercelTabs` / `Tabs`, and `EmptyState` across every route so Home, Dashboard, Exams, Students, Portal, and all other modules remain 100% visually unified.
- **Do** use `GW_WRAP`, `GW_H2`, `GW_BRAND_TEXT`, `GW_BTN_PRIMARY`, `GW_BTN_SECONDARY`, `GW_CARD`, `GatewayThemeSwitch`, and `GatewayFooter` from [gateway-chrome.tsx](file:///c:/Users/Mahdi/Desktop/sm-main/src/components/landing/gateway-chrome.tsx) on every public-facing route.
- **Do** read school name, established year, academic session, address, phone, email, EIIN, and logo live from `school_info` / `branding` without hardcoded fallbacks or dummy numbers.
- **Do** keep all UI, labels, buttons, placeholders, validation messages, receipts, and code strictly in plain institutional English (`BDT` or `Tk`, English class names like `Class 1`–`Class 10`, zero Bengali script or Taka symbols).
- **Do** test every view in both Light (`#f8fafc` / `#ffffff`) and Dark (`#0f172a` / `#1e293b`) modes and verify `0px` horizontal overflow across `390px`, `1024px`, and `1440px`.
- **Do** use native `<button type="button">`, `<a href>`, `<Link>`, and `@/components/ui/checkbox` / `DatePicker` rather than raw HTML date inputs, raw checkboxes, or clickable `<div>` elements.

### Don't:
- **Don't** introduce full-bleed edge-to-edge border lines beneath the public Hero facts strip or between same-background bands; let whitespace and `#f8fafc` ↔ `#ffffff` section alternation separate content cleanly.
- **Don't** place bright saturated fills, `backdrop-blur` glassmorphism, `rgba(20,20,22,...)` shadows, yellow `#ffd84d` selections, or sunken grey cards (`bg-muted`) inside light white cards or table hover rows.
- **Don't** create standalone `rounded-xl` outer cards or ad-hoc per-page `<h1>` headers when `PageHeader` and `SURFACE_CARD` / `Card` (`rounded-2xl`) exist.
- **Don't** invent placeholder phone numbers (`0123456789`), fake emails (`example.com`), fabricated metrics, Roman numeral classes (`Class I–V`), or SaaS marketing buzzwords (`"unified workspace"`, `"role-scoped dashboard"`, `"seamless clarity"`).
- **Don't** mix Heading/CTA capitalization arbitrarily; follow Sentence case for controls, headings, tabs, and labels.
- **Don't** use `overflow: hidden` on `<html>` while keeping a `sticky` header; always switch the open mobile drawer `<header>` to `fixed inset-x-0 top-0 z-50`.
