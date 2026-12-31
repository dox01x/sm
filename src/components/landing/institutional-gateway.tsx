"use client";

import * as React from "react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  ChevronRight,
  ExternalLink,
  FileText,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { CrossfadeIcon } from "@/components/motion/ux-primitives";
import {
  formatOfficeDaysFromWorkingDays,
  interpolateHomepageCopy,
} from "@/config/homepage-content";
import {
  cn,
  formatInstitutionName,
  hasBengaliScript,
  sanitizeInstitutionalPhone,
  sanitizeLogoUrl,
} from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import type { AdmissionProgramme } from "@/lib/admission";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import type { PublicNoticeItem } from "@/lib/supabase/public-notices";
import type { PublicGradeScaleRow } from "@/lib/supabase/public-homepage";
import { landingDisplay } from "./landing-fonts";
import {
  GW_BRAND_TEXT,
  GW_BTN_PRIMARY,
  GW_BTN_SECONDARY,
  GW_CARD,
  GW_H2,
  GW_WRAP,
  GatewayFooter,
  GatewayThemeSwitch,
  StarLattice,
  getDhakaYear,
  useGatewayDrawer,
} from "./gateway-chrome";

interface InstitutionalGatewayProps {
  branding: PublicSchoolBranding;
  publicNotices?: PublicNoticeItem[];
  gradingScale?: PublicGradeScaleRow[];
  workingDays?: string[];
  isStaffSignedIn: boolean;
  currentYear?: string;
}

const MAX_SERIAL_LENGTH = 128;

const NAV_LINKS = [
  { href: "#notices", id: "notices", label: "Notices" },
  { href: "#services", id: "services", label: "Services" },
  { href: "#programmes", id: "programmes", label: "Programmes" },
  { href: "#contact", id: "contact", label: "Contact" },
] as const;

const PROGRAMMES: ReadonlyArray<{ name: AdmissionProgramme; text: string }> = [
  {
    name: "Noorani",
    text: "Early reading, writing, maths, and Quran reading for young children.",
  },
  {
    name: "Ebtedayee",
    text: "Primary classes in Quran, Bangla, English, maths, and daily Islam.",
  },
  {
    name: "Dakhil",
    text: "High school classes for the Board Dakhil exam, Arabic, science, and ICT.",
  },
  {
    name: "Hifz ul-Quran",
    text: "Full Quran memorisation with daily Sabaq, Sabqi, Manzil, and Tajweed.",
  },
];

const CAMPUS_SERVICES = [
  {
    title: "Hostel",
    text: "Supervised study, meals, and prayer for hostel and Hifz students.",
  },
  {
    title: "Certificates",
    text: "Transfer certificates, testimonials, marksheets, and receipts with a checkable serial.",
  },
  {
    title: "Parent meetings and activities",
    text: "Parent-teacher meetings, Qirat, Hamd-Naat, debate, and sports.",
  },
] as const;

const ADMISSION_STEPS = [
  {
    title: "Visit or call the office",
    text: "Ask about open seats, needed papers, and fees.",
  },
  {
    title: "Submit an application",
    text: "Apply online or pick up a paper form at the office.",
  },
  {
    title: "Short test and meeting",
    text: "The office sets a short test and meets parents before selection.",
  },
  {
    title: "Finish admission",
    text: "Pay the fee, take the receipt, and get a roll number.",
  },
] as const;

const RECEIPT_FIELDS = [
  "Student and class",
  "Month and fee head",
  "Amount (numbers and words)",
  "Serial number",
] as const;

function deriveShortLocation(address: string): string {
  const parts = address
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts.slice(-2).join(", ");
  }
  return address;
}

function abbreviateDay(day: string): string {
  const cleaned = day.trim();
  if (cleaned.length <= 3) return cleaned;
  return cleaned.slice(0, 3);
}

function noticeDateParts(raw: string): { day: string; month: string; year: string } {
  if (!raw) return { day: "—", month: "Notice", year: "" };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { day: "—", month: "Notice", year: "" };
  const opts = { timeZone: "Asia/Dhaka" } as const;
  return {
    day: d.toLocaleDateString("en-US", { ...opts, day: "2-digit" }),
    month: d.toLocaleDateString("en-US", { ...opts, month: "short" }),
    year: d.toLocaleDateString("en-US", { ...opts, year: "numeric" }),
  };
}

function formatNoticeDate(raw: string): string {
  const formatted = formatDhakaDate(raw);
  return formatted === "-" ? "" : formatted;
}

export function InstitutionalGateway({
  branding,
  publicNotices = [],
  gradingScale = [],
  workingDays = [],
  isStaffSignedIn,
  currentYear: serverCurrentYear,
}: InstitutionalGatewayProps) {
  const router = useRouter();
  const serialInputRef = useRef<HTMLInputElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pendingSectionRef = useRef<string | null>(null);
  const [serial, setSerial] = useState("");
  const [serialError, setSerialError] = useState<string | null>(null);
  const [isVerifying, startVerifyTransition] = useTransition();
  const [activeNotice, setActiveNotice] = useState<PublicNoticeItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");

  const about = branding.homepage_content;
  const schoolName = formatInstitutionName(branding.name, "");
  const currentYear = serverCurrentYear || getDhakaYear();
  const academicYear = branding.current_academic_year?.trim() || currentYear;
  const establishedYear =
    branding.established_year?.trim().replace(/^est\.?\s*/i, "").trim() || "";
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const address = branding.address?.trim() || "";
  const shortLocation = address ? deriveShortLocation(address) : "";
  const email = branding.email?.trim() || "";
  const eiin = branding.eiin?.trim() || "";
  const govText = branding.government_text?.trim() || "";
  const mainWebsiteUrl = sanitizeLogoUrl(branding.website);
  const admissionUrl = sanitizeLogoUrl(branding.admission_url) || mainWebsiteUrl;
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";

  const copyVars = useMemo(
    () => ({
      institutionName: schoolName,
      location: shortLocation || address,
      establishedYear,
      academicYear,
    }),
    [schoolName, shortLocation, address, establishedYear, academicYear]
  );

  const maxGpa = useMemo(() => {
    if (gradingScale.length === 0) return null;
    const max = Math.max(...gradingScale.map((row) => row.grade_point));
    return Number.isFinite(max) && max > 0 ? max : null;
  }, [gradingScale]);

  const officeDaysLabel = useMemo(
    () => formatOfficeDaysFromWorkingDays(workingDays),
    [workingDays]
  );

  const hasAboutSection = Boolean(
    about.about_heading ||
      about.about_paragraphs.length > 0 ||
      about.principles.length > 0 ||
      about.branches.length > 0
  );

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = serial.trim();
    if (!cleaned) {
      setSerialError("Enter the serial number printed on the document.");
      serialInputRef.current?.focus();
      return;
    }
    if (cleaned.length > MAX_SERIAL_LENGTH) {
      setSerialError(`Serial number must be ${MAX_SERIAL_LENGTH} characters or fewer.`);
      serialInputRef.current?.focus();
      return;
    }
    setSerialError(null);
    startVerifyTransition(() => {
      router.push(`/verify/${encodeURIComponent(cleaned)}`);
    });
  };

  const quickAccess = [
    {
      href: "/portal/login",
      icon: Users,
      title: "Guardian Portal",
      text: "Attendance, results, and fee receipts",
    },
    {
      href: "#verify",
      icon: ShieldCheck,
      title: "Verify document",
      text: "Check a certificate or receipt serial",
    },
    {
      href: "#notices",
      icon: Bell,
      title: "Notice board",
      text:
        publicNotices.length > 0
          ? `${publicNotices.length} recent ${publicNotices.length === 1 ? "notice" : "notices"} posted`
          : "Circulars, exam dates, and holidays",
    },
  ];

  const facts = useMemo(() => {
    const items: Array<{ label: string; value: string }> = [];
    if (establishedYear) {
      items.push({ label: "Established", value: establishedYear });
    }
    if (academicYear) {
      items.push({ label: "Academic session", value: academicYear });
    }
    if (shortLocation) {
      items.push({ label: "Location", value: shortLocation });
    }
    if (eiin) {
      items.push({ label: "EIIN", value: eiin });
    } else if (maxGpa !== null) {
      items.push({ label: "Grading scale", value: `GPA ${maxGpa.toFixed(2)}` });
    }
    return items;
  }, [establishedYear, academicYear, shortLocation, eiin, maxGpa]);

  const closeMenu = () => setMenuOpen(false);

  const handleMobileHashClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string
  ) => {
    e.preventDefault();
    pendingSectionRef.current = sectionId;
    setActiveSection(sectionId);
    setMenuOpen(false);
  };

  useGatewayDrawer(menuOpen, setMenuOpen, menuButtonRef);

  useEffect(() => {
    if (menuOpen || !pendingSectionRef.current) return;
    const sectionId = pendingSectionRef.current;
    pendingSectionRef.current = null;
    const target = document.getElementById(sectionId);
    if (!target) return;
    target.scrollIntoView({ behavior: "instant", block: "start" });
    if (window.location.hash !== `#${sectionId}`) {
      window.history.replaceState(null, "", `#${sectionId}`);
    }
  }, [menuOpen]);

  useEffect(() => {
    const navIds = NAV_LINKS.map((link) => link.id);
    let rafId = 0;

    const updateActiveSection = () => {
      rafId = 0;
      const scrollY = window.scrollY;
      const docHeight = document.documentElement.scrollHeight;
      const viewportHeight = window.innerHeight;

      if (scrollY > 120 && scrollY + viewportHeight >= docHeight - 24) {
        setActiveSection(navIds[navIds.length - 1]);
        return;
      }

      const threshold = 140;
      const firstEl = document.getElementById(navIds[0]);
      if (!firstEl || firstEl.getBoundingClientRect().top > threshold) {
        setActiveSection("");
        return;
      }

      let current = "";
      for (const id of navIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= threshold) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  const factsColsClass =
    facts.length >= 4
      ? "grid-cols-2 lg:grid-cols-4"
      : facts.length === 3
        ? "grid-cols-2 lg:grid-cols-3"
        : facts.length === 2
          ? "grid-cols-2"
          : "grid-cols-1";

  const workingDayColsClass =
    workingDays.length >= 7
      ? "grid-cols-4 sm:grid-cols-7"
      : workingDays.length === 6
        ? "grid-cols-3 sm:grid-cols-6"
        : workingDays.length === 5
          ? "grid-cols-3 sm:grid-cols-5"
          : workingDays.length === 4
            ? "grid-cols-2 sm:grid-cols-4"
            : workingDays.length === 3
              ? "grid-cols-3"
              : "grid-cols-2";

  const cleanGovText = govText.replace(/\.+$/, "");
  const heroSubtitle = [
    cleanGovText ? `${cleanGovText}.` : "",
    shortLocation ? `Quran and general classes in ${shortLocation}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const gradingCategory = gradingScale[0]?.marks_category ?? 100;
  const gradingMarksHeader =
    gradingCategory === 100 ? "Marks (%)" : `Marks (/${gradingCategory})`;

  const hasContactDetails = Boolean(
    address || officeDaysLabel || safePhone || email || admissionUrl
  );

  return (
    <div
      className={cn(
        landingDisplay.variable,
        "gw flex min-h-dvh flex-col bg-background text-foreground"
      )}
    >
      {/* ───────── Header ───────── */}
      {menuOpen && <div aria-hidden="true" className="h-[69px] shrink-0 lg:hidden" />}
      <header
        className={cn(
          menuOpen ? "fixed inset-x-0 top-0 z-50" : "sticky top-0 z-30",
          "border-b border-border bg-background"
        )}
      >
        <div className={cn(GW_WRAP, "flex h-[68px] items-center justify-between gap-3")}>
          <Link
            href="/"
            onClick={closeMenu}
            className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 xl:gap-3"
          >
            <InstitutionCrest
              logoUrl={branding.logo_url}
              institutionName={schoolName || "Institution"}
              size="md"
            />
            {schoolName && <span className={GW_BRAND_TEXT}>{schoolName}</span>}
          </Link>

          <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-1">
            <div className="mr-2 hidden items-center gap-5 lg:flex xl:mr-4 xl:gap-7">
              {NAV_LINKS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "taste-link whitespace-nowrap py-2 text-[14.5px] font-medium xl:text-[15px]",
                      isActive
                        ? "text-[var(--gw-link)] after:scale-x-100"
                        : "text-text-secondary hover:text-[var(--gw-link)]"
                    )}
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
            <GatewayThemeSwitch />
            <Link
              href={staffHref}
              className="hidden min-h-11 items-center whitespace-nowrap rounded-lg px-2.5 text-[14px] font-semibold text-foreground transition-colors hover:text-[var(--gw-link)] sm:inline-flex xl:px-3 xl:text-[14.5px] motion-reduce:transition-none"
            >
              {isStaffSignedIn ? "Dashboard" : "Staff Sign In"}
            </Link>
            <Link
              href="/admission"
              className="hidden min-h-11 items-center whitespace-nowrap rounded-lg border border-border-strong bg-card px-3.5 text-[14px] font-semibold text-foreground transition-colors hover:border-[var(--gw-link)] hover:text-[var(--gw-link)] sm:inline-flex xl:px-4 xl:text-[14.5px] motion-reduce:transition-none"
            >
              Apply online
            </Link>
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="gw-mobile-nav"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="ux-pressable inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong lg:hidden"
            >
              <CrossfadeIcon
                active={menuOpen}
                first={<Menu className="size-5" strokeWidth={1.75} />}
                second={<X className="size-5" strokeWidth={1.75} />}
                className="text-[20px]"
              />
            </button>
          </nav>
        </div>

        {menuOpen && (
          <nav
            id="gw-mobile-nav"
            aria-label="Mobile navigation"
            className="ux-mask-reveal fixed inset-x-0 top-[69px] bottom-0 z-40 overflow-y-auto overscroll-contain bg-background lg:hidden"
          >
            <div className={cn(GW_WRAP, "flex flex-col py-4")}>
              {NAV_LINKS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "location" : undefined}
                    onClick={(e) => handleMobileHashClick(e, item.id)}
                    className={cn(
                      "flex min-h-12 items-center border-b border-border text-[16px] font-medium",
                      isActive && "text-[var(--gw-link)]"
                    )}
                  >
                    {item.label}
                  </a>
                );
              })}
              <Link
                href="/portal/login"
                onClick={closeMenu}
                className="flex min-h-12 items-center border-b border-border text-[16px] font-medium"
              >
                Guardian Portal
              </Link>
              <Link
                href="/verify"
                onClick={closeMenu}
                className="flex min-h-12 items-center text-[16px] font-medium"
              >
                Verify document
              </Link>
              <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:hidden">
                <Link href="/admission" onClick={closeMenu} className={GW_BTN_PRIMARY}>
                  Apply online
                </Link>
                <Link href={staffHref} onClick={closeMenu} className={GW_BTN_SECONDARY}>
                  {isStaffSignedIn ? "Dashboard" : "Staff Sign In"}
                </Link>
              </div>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 scroll-mt-20 outline-none">
        {/* ───────── Hero ───────── */}
        <section
          aria-labelledby="gateway-hero-heading"
          className="relative flex flex-col justify-between overflow-hidden lg:min-h-[calc(100svh-69px)]"
        >
          <StarLattice className="absolute inset-y-0 right-0 hidden w-[58%] opacity-[0.07] [mask-image:linear-gradient(to_left,black,transparent_85%)] lg:block" />
          <div
            className={cn(
              GW_WRAP,
              "relative my-auto grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-12 lg:gap-12 lg:py-14"
            )}
          >
            <div className="lg:col-span-7">
              <h1
                id="gateway-hero-heading"
                className="gw-display taste-hero-rise text-balance text-[clamp(2.5rem,5.8vw,5rem)] leading-[1.0]"
              >
                {schoolName || "Academic Portal"}
              </h1>
              {heroSubtitle && (
                <p className="taste-hero-rise-delay-1 mt-6 max-w-[50ch] text-pretty text-[17px] leading-[1.6] text-text-secondary sm:text-[18.5px]">
                  {heroSubtitle}
                </p>
              )}
              <div className="taste-hero-rise-delay-2 mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/admission" className={GW_BTN_PRIMARY}>
                  Apply online
                </Link>
                {hasAboutSection ? (
                  <a href="#about" className={GW_BTN_SECONDARY}>
                    About the madrasah
                  </a>
                ) : (
                  <a href="#notices" className={GW_BTN_SECONDARY}>
                    Notice board
                  </a>
                )}
              </div>
            </div>

            <div className="taste-hero-rise-delay-2 lg:col-span-5">
              <h2 className="sr-only">Quick access</h2>
              <ul className={cn(GW_CARD, "divide-y divide-border overflow-hidden")}>
                {quickAccess.map((item) => {
                  const Icon = item.icon;
                  const isHash = item.href.startsWith("#");
                  const inner = (
                    <>
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[var(--gw-tint)] text-[var(--gw-link)]">
                        <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] font-semibold leading-snug transition-colors group-hover:text-[var(--gw-link)] motion-reduce:transition-none">
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-[14.5px] leading-snug text-text-secondary">
                          {item.text}
                        </span>
                      </span>
                      <ArrowRight
                        className="size-5 shrink-0 text-text-muted transition-[transform,color] group-hover:translate-x-1 group-hover:text-[var(--gw-link)] motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </>
                  );
                  const cls =
                    "group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-[var(--gw-tint)] focus-visible:outline-offset-[-3px] motion-reduce:transition-none sm:px-6";
                  return (
                    <li key={item.title}>
                      {isHash ? (
                        <a href={item.href} className={cls}>
                          {inner}
                        </a>
                      ) : (
                        <Link href={item.href} className={cls}>
                          {inner}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {facts.length > 0 && (
            <div className={cn(GW_WRAP, "relative")}>
              <dl
                className={cn(
                  "grid gap-x-6 gap-y-4 border-t border-border py-5",
                  factsColsClass
                )}
              >
                {facts.map((fact) => (
                  <div key={fact.label}>
                    <dt className="text-[13px] font-medium text-text-secondary">{fact.label}</dt>
                    <dd className="mt-1 text-[16px] font-semibold tabular-nums">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </section>

        {/* ───────── Notice board ───────── */}
        <section
          id="notices"
          aria-labelledby="notices-heading"
          className="scroll-mt-20 bg-card py-16 sm:py-20"
        >
          <div className={cn(GW_WRAP, "grid gap-10 lg:grid-cols-12 lg:gap-14")}>
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-28">
                <h2 id="notices-heading" className={GW_H2}>
                  Notice board
                </h2>
                <p className="mt-4 max-w-[34ch] text-pretty text-[16px] leading-[1.6] text-text-secondary">
                  Circulars, exam schedules, and holiday announcements from the office.
                </p>
                <Link
                  href="/notices"
                  className="taste-link mt-5 min-h-11 text-[15px] font-semibold text-[var(--gw-link)]"
                >
                  <span>All notices</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-8">
              {publicNotices.length > 0 ? (
                <ul className="divide-y divide-border border-y border-border">
                  {publicNotices.map((notice) => {
                    const isHigh = notice.priority === "urgent" || notice.priority === "high";
                    const parts = noticeDateParts(notice.created_at);
                    const hasBnTitle = hasBengaliScript(notice.title);
                    const hasBnContent = hasBengaliScript(notice.content);
                    return (
                      <li key={notice.id}>
                        <button
                          type="button"
                          onClick={() => setActiveNotice(notice)}
                          className="group grid w-full cursor-pointer grid-cols-[72px_1fr_auto] items-start gap-4 px-2 py-5 text-left transition-colors hover:bg-[var(--gw-tint)] focus-visible:outline-offset-[-2px] motion-reduce:transition-none sm:grid-cols-[88px_1fr_auto] sm:gap-6 sm:px-4"
                        >
                          <span className="flex flex-col items-start leading-none tabular-nums">
                            <span className="gw-display text-[28px] sm:text-[31px]">{parts.day}</span>
                            <span className="mt-1.5 whitespace-nowrap text-[13px] font-medium text-text-secondary">
                              {parts.month} {parts.year}
                            </span>
                          </span>
                          <span className="min-w-0">
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span
                                lang={hasBnTitle ? "bn" : undefined}
                                className={cn(
                                  "text-[19px] font-semibold leading-snug transition-colors group-hover:text-[var(--gw-link)] motion-reduce:transition-none",
                                  hasBnTitle && "font-bengali"
                                )}
                              >
                                {notice.title}
                              </span>
                              {isHigh && (
                                <span className="rounded-md bg-[var(--danger-bg)] px-2 py-0.5 text-[13px] font-semibold text-[var(--danger-text)]">
                                  {notice.priority === "urgent" ? "Urgent" : "Important"}
                                </span>
                              )}
                            </span>
                            <span
                              lang={hasBnContent ? "bn" : undefined}
                              className={cn(
                                "mt-1.5 line-clamp-2 max-w-[68ch] whitespace-pre-line text-[15.5px] leading-[1.6] text-text-secondary",
                                hasBnContent && "font-bengali"
                              )}
                            >
                              {notice.content}
                            </span>
                          </span>
                          <ChevronRight
                            className="mt-1.5 size-5 text-text-muted transition-transform group-hover:translate-x-1 group-hover:text-[var(--gw-link)] motion-reduce:transition-none"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-2xl border border-border bg-background p-6 sm:p-8">
                  <p className="text-[19px] font-semibold leading-snug">
                    No public notices at the moment
                  </p>
                  <p className="mt-2.5 max-w-[52ch] text-pretty text-[15.5px] leading-[1.6] text-text-secondary">
                    Exam schedules, holiday announcements, and circulars
                    {schoolName ? ` from ${schoolName}` : ""} appear here as soon as the
                    office publishes them.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
                    <Link
                      href="/portal/login"
                      className="taste-link min-h-11 text-[14.5px] font-semibold text-[var(--gw-link)]"
                    >
                      <span>Open Guardian Portal</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                    <a
                      href="#contact"
                      className="taste-link min-h-11 text-[14.5px] font-semibold text-foreground hover:text-[var(--gw-link)]"
                    >
                      <span>Contact campus office</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ───────── Services & Online Records ───────── */}
        <section
          id="services"
          aria-labelledby="services-heading"
          className="scroll-mt-20 bg-background py-16 sm:py-20"
        >
          <div className={GW_WRAP}>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 id="services-heading" className={cn(GW_H2, "max-w-[24ch]")}>
                  Services and records
                </h2>
                <p className="mt-4 max-w-[60ch] text-[16px] leading-[1.6] text-text-secondary">
                  Attendance, results, fees, and certificates kept by the office.
                </p>
              </div>
              <Link
                href="/portal/login"
                className={cn(GW_BTN_PRIMARY, "shrink-0 self-start lg:self-auto")}
              >
                Open Guardian Portal
              </Link>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-12">
              <article className={cn(GW_CARD, "flex flex-col p-6 sm:p-8 lg:col-span-7")}>
                <h3 className="text-[19px] font-semibold leading-snug">
                  Exams and marksheets
                </h3>
                <p className="mt-2.5 max-w-[56ch] text-pretty text-[15.5px] leading-[1.65] text-text-secondary">
                  {maxGpa !== null
                    ? `Grades follow the GPA ${maxGpa.toFixed(2)} scale. `
                    : ""}
                  Admit cards and marksheets carry a checkable serial.
                </p>
                {gradingScale.length > 0 ? (
                  <table className="mt-6 w-full max-w-[520px] border-collapse text-left text-[15.5px] tabular-nums">
                    <caption className="sr-only">
                      {maxGpa !== null
                        ? `GPA ${maxGpa.toFixed(2)} grading scale`
                        : "Institutional grading scale"}
                    </caption>
                    <thead>
                      <tr className="border-b border-border-strong text-[13px] text-text-secondary">
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          Grade
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          {gradingMarksHeader}
                        </th>
                        <th scope="col" className="py-2 text-right font-semibold">
                          Grade point
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {gradingScale.map((row) => (
                        <tr
                          key={`${row.grade}-${row.min_marks}-${row.max_marks}`}
                          className="border-b border-border last:border-0"
                        >
                          <th scope="row" className="py-2 pr-4 font-semibold">
                            {row.grade}
                          </th>
                          <td className="py-2 pr-4 text-text-secondary">
                            {row.min_marks} – {row.max_marks}
                          </td>
                          <td className="py-2 text-right font-semibold">
                            {row.grade_point.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="mt-5 text-[14.5px] text-text-muted">
                    Grading rules will appear here once configured in Examinations.
                  </p>
                )}
                <div className="mt-auto pt-6">
                  <p className="border-t border-border pt-4 text-[14.5px] text-text-secondary">
                    <span className="font-semibold text-foreground">Includes: </span>
                    Admit cards, result sheets, and marksheets.
                  </p>
                </div>
              </article>

              <div className="flex flex-col gap-5 lg:col-span-5">
                <article className={cn(GW_CARD, "p-6 sm:p-8")}>
                  <h3 className="text-[19px] font-semibold leading-snug">
                    Daily attendance and routine
                  </h3>
                  <p className="mt-2.5 text-pretty text-[15.5px] leading-[1.65] text-text-secondary">
                    Morning roll call with monthly attendance totals and class routines.
                  </p>
                  {workingDays.length > 0 && (
                    <ul
                      className={cn("mt-5 grid gap-2", workingDayColsClass)}
                      aria-label={`Working days: ${workingDays.join(", ")}`}
                    >
                      {workingDays.map((day) => (
                        <li
                          key={day}
                          className="flex flex-col items-center gap-2 rounded-lg bg-[var(--gw-tint)] py-2.5 text-[13px] font-semibold text-[var(--gw-link)]"
                        >
                          {abbreviateDay(day)}
                          <Check
                            className="size-4 text-[var(--gw-link)]"
                            strokeWidth={2.5}
                            aria-hidden="true"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </article>

                <article className={cn(GW_CARD, "flex flex-1 flex-col p-6 sm:p-8")}>
                  <h3 className="text-[19px] font-semibold leading-snug">
                    Tuition and receipts
                  </h3>
                  <p className="mt-2.5 text-[15.5px] leading-[1.65] text-text-secondary">
                    Each receipt shows:
                  </p>
                  <ul className="mt-4 divide-y divide-border border-y border-border text-[15.5px]">
                    {RECEIPT_FIELDS.map((field) => (
                      <li key={field} className="py-2">
                        {field}
                      </li>
                    ))}
                  </ul>
                </article>
              </div>
            </div>

            <div className="mt-12 grid gap-x-10 gap-y-7 border-t border-border pt-8 md:grid-cols-3">
              {CAMPUS_SERVICES.map((service) => (
                <div key={service.title}>
                  <h3 className="text-[19px] font-semibold leading-snug">{service.title}</h3>
                  <p className="mt-2 text-pretty text-[15.5px] leading-[1.65] text-text-secondary">
                    {service.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ───────── About (100% DB-backed via school_info.homepage_content) ───────── */}
        {hasAboutSection && (
          <section
            id="about"
            aria-labelledby="about-heading"
            className="scroll-mt-20 bg-card py-16 sm:py-20"
          >
            <div className={GW_WRAP}>
              {(about.about_heading || about.about_paragraphs.length > 0) && (
                <div className="grid gap-8 lg:grid-cols-12 lg:gap-14">
                  {about.about_heading && (
                    <div className="lg:col-span-5">
                      <h2 id="about-heading" className={GW_H2}>
                        {interpolateHomepageCopy(about.about_heading, copyVars)}
                      </h2>
                    </div>
                  )}
                  {about.about_paragraphs.length > 0 && (
                    <div
                      className={cn(
                        "space-y-4 text-pretty text-[16px] leading-[1.7] text-text-secondary sm:text-[17px]",
                        about.about_heading ? "lg:col-span-7" : "lg:col-span-12"
                      )}
                    >
                      {about.about_paragraphs.map((paragraph, index) => (
                        <p key={index}>
                          {interpolateHomepageCopy(paragraph, copyVars)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {about.principles.length > 0 && (
                <div
                  className={cn(
                    "grid gap-x-10 gap-y-7 md:grid-cols-3",
                    (about.about_heading || about.about_paragraphs.length > 0) &&
                      "mt-12 border-t border-border pt-8"
                  )}
                >
                  {about.principles.map((p, index) => (
                    <div key={`${p.title}-${index}`}>
                      {p.title && (
                        <h3 className="text-[19px] font-semibold leading-snug">{p.title}</h3>
                      )}
                      {p.text && (
                        <p className="mt-2 text-pretty text-[15.5px] leading-[1.65] text-text-secondary">
                          {p.text}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {about.branches.length > 0 && (
                <div className="mt-10 border-t border-border pt-7">
                  {about.branches_heading && (
                    <h3 className="text-[19px] font-semibold leading-snug">
                      {about.branches_heading}
                    </h3>
                  )}
                  <ul className="mt-4 grid gap-x-8 gap-y-2.5 text-[15.5px] text-text-secondary md:grid-cols-3">
                    {about.branches.map((b, index) => (
                      <li key={`${b}-${index}`} className="flex items-start gap-2.5">
                        <Check
                          className="mt-1 size-4 shrink-0 text-[var(--gw-link)]"
                          strokeWidth={2.25}
                          aria-hidden="true"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ───────── Programmes ───────── */}
        <section
          id="programmes"
          aria-labelledby="programmes-heading"
          className="scroll-mt-20 bg-card pb-16 sm:pb-20"
        >
          <div className={GW_WRAP}>
            <div
              className={cn(
                "grid gap-10 pt-16 sm:pt-20 lg:grid-cols-12 lg:gap-14",
                hasAboutSection && "border-t border-border"
              )}
            >
              <div className="lg:col-span-4">
                <div className="lg:sticky lg:top-28">
                  <h2 id="programmes-heading" className={GW_H2}>
                    Programmes
                  </h2>
                  <p className="mt-4 max-w-[34ch] text-pretty text-[16px] leading-[1.6] text-text-secondary">
                    Four divisions of study, from foundational Noorani classes through
                    Ebtedayee, Dakhil, and full Hifz ul-Quran.
                  </p>
                  <Link
                    href="/admission"
                    className="taste-link mt-5 min-h-11 text-[15px] font-semibold text-[var(--gw-link)]"
                  >
                    <span>Apply online</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
              <ul className="divide-y divide-border border-y border-border lg:col-span-8">
                {PROGRAMMES.map((p) => (
                  <li key={p.name}>
                    <Link
                      href={`/admission?programme=${encodeURIComponent(p.name)}`}
                      className="group flex items-start justify-between gap-4 px-2 py-6 transition-colors hover:bg-[var(--gw-tint)] focus-visible:outline-offset-[-2px] motion-reduce:transition-none sm:px-4"
                    >
                      <div>
                        <h3 className="gw-display text-[28px] leading-tight transition-colors group-hover:text-[var(--gw-link)] motion-reduce:transition-none">
                          {p.name}
                        </h3>
                        <p className="mt-2 max-w-[60ch] text-pretty text-[15.5px] leading-[1.65] text-text-secondary">
                          {p.text}
                        </p>
                      </div>
                      <ArrowRight
                        className="mt-2 size-5 shrink-0 text-text-muted transition-[transform,color] group-hover:translate-x-1 group-hover:text-[var(--gw-link)] motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ───────── Admission ───────── */}
        <section
          id="admission"
          aria-labelledby="admission-heading"
          className="scroll-mt-20 bg-background py-16 sm:py-20"
        >
          <div className={GW_WRAP}>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 id="admission-heading" className={GW_H2}>
                  How admission works
                </h2>
                <p className="mt-4 max-w-[54ch] text-[16px] leading-[1.6] text-text-secondary">
                  Four steps to join the {academicYear} session.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 self-start lg:self-auto">
                <Link href="/admission" className={GW_BTN_PRIMARY}>
                  Apply online
                </Link>
                {admissionUrl && (
                  <a
                    href={admissionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="taste-link min-h-11 text-[15px] font-semibold text-[var(--gw-link)]"
                  >
                    <span>Prospectus and fees</span>
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>

            <ol className="mt-10 grid gap-x-8 gap-y-8 border-t border-border pt-8 sm:grid-cols-2 lg:grid-cols-4">
              {ADMISSION_STEPS.map((step, i) => (
                <li key={step.title}>
                  <span className="gw-display text-[31px] leading-none text-text-muted tabular-nums">
                    {i + 1}
                  </span>
                  <h3 className="mt-3 text-[19px] font-semibold leading-snug">{step.title}</h3>
                  <p className="mt-2 text-pretty text-[15.5px] leading-[1.65] text-text-secondary">{step.text}</p>
                </li>
              ))}
            </ol>

            <p className="mt-8 border-t border-border pt-5 text-pretty text-[15.5px] leading-[1.6] text-text-secondary">
              <span className="font-semibold text-foreground">Keep ready: </span>
              student photo, birth certificate or parent NID, and transfer certificate
              (if transferring).
            </p>
          </div>
        </section>

        {/* ───────── Verify ───────── */}
        <section
          id="verify"
          aria-labelledby="verify-heading"
          className="scroll-mt-20 bg-[var(--gw-tint)]/60 py-16 sm:py-20"
        >
          <div className={cn(GW_WRAP, "grid items-center gap-8 lg:grid-cols-12 lg:gap-14")}>
            <div className="lg:col-span-6">
              <h2 id="verify-heading" className={GW_H2}>
                Check a document
              </h2>
              <p className="mt-4 max-w-[48ch] text-pretty text-[16px] leading-[1.6] text-text-secondary">
                Enter the serial from any certificate, marksheet, receipt, or payslip.
              </p>
            </div>
            <form
              onSubmit={handleVerifySubmit}
              noValidate
              className={cn(GW_CARD, "p-6 sm:p-8 lg:col-span-6")}
            >
              <label htmlFor="gateway-serial-input" className="block text-[14.5px] font-semibold">
                Serial number
              </label>
              <input
                ref={serialInputRef}
                id="gateway-serial-input"
                type="text"
                maxLength={MAX_SERIAL_LENGTH}
                value={serial}
                disabled={isVerifying}
                onChange={(e) => {
                  setSerial(e.target.value);
                  if (serialError) setSerialError(null);
                }}
                aria-invalid={serialError ? "true" : undefined}
                aria-describedby={serialError ? "gateway-serial-error" : undefined}
                autoComplete="off"
                spellCheck={false}
                placeholder="Enter serial number"
                className="mt-2 h-12 w-full rounded-lg border border-border-strong bg-background px-3.5 font-mono text-[16px] text-foreground placeholder:text-text-muted focus-visible:border-[var(--gw-link)] aria-[invalid=true]:border-[var(--danger-text)] disabled:opacity-60"
              />
              {serialError && (
                <p
                  id="gateway-serial-error"
                  role="alert"
                  className="mt-2 text-[14.5px] font-medium text-[var(--danger-text)]"
                >
                  {serialError}
                </p>
              )}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  disabled={isVerifying}
                  className={cn(
                    GW_BTN_PRIMARY,
                    "cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  )}
                >
                  {isVerifying ? "Checking…" : "Verify document"}
                </button>
                <Link
                  href="/verify"
                  className="taste-link self-start min-h-11 text-[14.5px] font-medium text-[var(--gw-link)] sm:self-auto"
                >
                  <span>Open the full lookup page</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </form>
          </div>
        </section>

        {/* ───────── Contact ───────── */}
        <section
          id="contact"
          aria-labelledby="contact-heading"
          className="scroll-mt-20 bg-card py-16 sm:py-20"
        >
          <div className={cn(GW_WRAP, "grid gap-10 lg:grid-cols-12 lg:gap-14")}>
            <div className="lg:col-span-5">
              <h2 id="contact-heading" className={GW_H2}>
                Visit the campus office
              </h2>
              <p className="mt-4 max-w-[44ch] text-pretty text-[16px] leading-[1.6] text-text-secondary">
                Come in for admissions, transfer certificates, or to update a guardian’s
                record.
              </p>
            </div>

            {hasContactDetails ? (
              <dl className="divide-y divide-border self-start border-y border-border lg:col-span-7">
                {address && (
                  <div className="flex items-start gap-4 py-4">
                    <MapPin
                      className="mt-1 size-5 shrink-0 text-[var(--gw-link)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">
                        Campus address
                      </dt>
                      <dd className="mt-1 text-[16px] leading-[1.5]">{address}</dd>
                    </div>
                  </div>
                )}
                {officeDaysLabel && (
                  <div className="flex items-start gap-4 py-4">
                    <Calendar
                      className="mt-1 size-5 shrink-0 text-[var(--gw-link)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">
                        Office days
                      </dt>
                      <dd className="mt-1 text-[16px] leading-[1.5]">{officeDaysLabel}</dd>
                    </div>
                  </div>
                )}
                {safePhone && (
                  <div className="flex items-start gap-4 py-4">
                    <Phone
                      className="mt-1 size-5 shrink-0 text-[var(--gw-link)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">
                        Office telephone
                      </dt>
                      <dd className="mt-1 text-[16px] tabular-nums">
                        <a
                          href={`tel:${safePhone}`}
                          className="taste-link -my-2.5 min-h-11 items-center hover:text-[var(--gw-link)]"
                        >
                          {safePhone}
                        </a>
                      </dd>
                    </div>
                  </div>
                )}
                {email && (
                  <div className="flex items-start gap-4 py-4">
                    <Mail
                      className="mt-1 size-5 shrink-0 text-[var(--gw-link)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="text-[13px] font-semibold text-text-secondary">
                        Official email
                      </dt>
                      <dd className="mt-1 break-all text-[16px]">
                        <a
                          href={`mailto:${email}`}
                          className="taste-link -my-2.5 min-h-11 items-center hover:text-[var(--gw-link)]"
                        >
                          {email}
                        </a>
                      </dd>
                    </div>
                  </div>
                )}
                {admissionUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div className="flex items-start gap-4">
                      <FileText
                        className="mt-1 size-5 shrink-0 text-[var(--gw-link)]"
                        aria-hidden="true"
                      />
                      <div>
                        <dt className="text-[13px] font-semibold text-text-secondary">
                          Admissions
                        </dt>
                        <dd className="mt-1 text-[16px]">Prospectus and online enquiries</dd>
                      </div>
                    </div>
                    <a
                      href={admissionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="taste-link min-h-11 shrink-0 text-[15px] font-semibold text-[var(--gw-link)]"
                    >
                      <span>Open admissions</span>
                      <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </dl>
            ) : (
              <div className="rounded-2xl border border-border bg-background p-6 text-[15.5px] leading-[1.6] text-text-secondary lg:col-span-7">
                Campus office address, schedule, and contact details will appear here once
                configured in Settings.
              </div>
            )}
          </div>
        </section>
      </main>

      <GatewayFooter
        schoolName={schoolName}
        establishedYear={establishedYear}
        currentYear={currentYear}
        branding={branding}
        staffHref={staffHref}
        isStaffSignedIn={isStaffSignedIn}
      />

      <Dialog
        open={activeNotice !== null}
        onOpenChange={(open) => {
          if (!open) setActiveNotice(null);
        }}
      >
        <DialogContent className={cn(landingDisplay.variable, "sm:max-w-xl")}>
          {activeNotice && (() => {
            const noticeDateLabel = formatNoticeDate(activeNotice.created_at);
            const isHighPriority =
              activeNotice.priority === "urgent" || activeNotice.priority === "high";
            return (
              <>
                <DialogHeader className="pr-8">
                  {(noticeDateLabel || isHighPriority) && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {noticeDateLabel && (
                        <p className="text-[13px] tabular-nums text-text-muted">
                          {noticeDateLabel}
                        </p>
                      )}
                      {isHighPriority && (
                        <span className="rounded-md bg-[var(--danger-bg)] px-2 py-0.5 text-[13px] font-semibold text-[var(--danger-text)]">
                          {activeNotice.priority === "urgent" ? "Urgent" : "Important"}
                        </span>
                      )}
                    </div>
                  )}
                  <DialogTitle
                    lang={hasBengaliScript(activeNotice.title) ? "bn" : undefined}
                    className={cn(
                      "gw-display text-[28px] leading-snug",
                      hasBengaliScript(activeNotice.title) && "font-bengali"
                    )}
                  >
                    {activeNotice.title}
                  </DialogTitle>
                  <DialogDescription className="sr-only">
                    Full text of the selected institutional notice.
                  </DialogDescription>
                </DialogHeader>
                <div
                  lang={hasBengaliScript(activeNotice.content) ? "bn" : undefined}
                  className={cn(
                    "max-h-[60vh] overflow-y-auto whitespace-pre-line py-2 text-[16px] leading-[1.65] text-text-secondary",
                    hasBengaliScript(activeNotice.content) && "font-bengali"
                  )}
                >
                  {activeNotice.content}
                </div>
                <DialogFooter className="items-stretch sm:items-center sm:justify-between">
                  <Link
                    href="/notices"
                    onClick={() => setActiveNotice(null)}
                    className="taste-link min-h-11 justify-center text-[14.5px] font-semibold text-[var(--gw-link)] sm:justify-start"
                  >
                    <span>All notices</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveNotice(null)}
                    className="min-h-11 cursor-pointer"
                  >
                    Close
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
