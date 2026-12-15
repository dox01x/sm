"use client";

import * as React from "react";
import { useEffect, useRef, useState, useTransition } from "react";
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
  LayoutGrid,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import {
  cn,
  formatInstitutionName,
  hasBengaliScript,
  sanitizeInstitutionalPhone,
  sanitizeLogoUrl,
} from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import type { PublicNoticeItem } from "@/lib/supabase/public-notices";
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
  isStaffSignedIn: boolean;
}

const NAV_LINKS = [
  { href: "#notices", id: "notices", label: "Notices" },
  { href: "#services", id: "services", label: "Services" },
  { href: "#programmes", id: "programmes", label: "Programmes" },
  { href: "#contact", id: "contact", label: "Contact" },
] as const;

const PRINCIPLES = [
  {
    title: "Moral conduct",
    text: "Students are taught honesty, respect for parents and teachers, and steady daily habits alongside their lessons.",
  },
  {
    title: "Quran and general subjects",
    text: "Classes follow the national madrasah curriculum together with Arabic, English, mathematics, science, and computer literacy.",
  },
  {
    title: "Regular assessment",
    text: "Class teachers keep daily attendance, conduct regular term examinations, and share progress directly with guardians.",
  },
] as const;

const PROGRAMMES = [
  {
    name: "Noorani",
    text: "Early reading, writing, numeracy, and foundational Quranic pronunciation taught with patience and daily practice for young learners.",
  },
  {
    name: "Ebtedayee",
    text: "Primary education combining Quran recitation and daily Islamic conduct with Bangla, English, mathematics, and general studies.",
  },
  {
    name: "Dakhil",
    text: "Secondary education preparing students for the Bangladesh Madrasah Education Board Dakhil examination alongside Arabic, Islamic sciences, science, and ICT.",
  },
  {
    name: "Hifz ul-Quran",
    text: "Complete memorisation of the Holy Quran under experienced Huffaz, supported by structured daily Sabaq, Sabqi, Manzil revision, and Tajweed supervision.",
  },
] as const;

const BRANCHES = [
  "Basurhat Model Madrasah (Boys)",
  "Basurhat Model Girls Madrasah",
  "Basurhat Model Hifzul Quran Madrasah",
] as const;

const CAMPUS_SERVICES = [
  {
    title: "Residential hostel and supervision",
    text: "Structured boarding care for Hifz and residential students with supervised study hours, regular meals, and daily prayer guidance.",
  },
  {
    title: "Official certificates and registry",
    text: "Transfer certificates, testimonials, marksheets, and fee receipts issued from the campus office with unique serial numbers for public verification.",
  },
  {
    title: "Guardian meetings and co-curriculars",
    text: "Scheduled parent-teacher conferences alongside Qirat, Hamd-Naat, debate, handwriting, and annual sports programmes.",
  },
] as const;

const ADMISSION_STEPS = [
  {
    title: "Visit or call the office",
    text: "Ask about open seats for the target class, required documents, and monthly tuition fees.",
  },
  {
    title: "Submit an application",
    text: "Apply online through the admission page or collect a printed form from the campus office.",
  },
  {
    title: "Assessment and guardian meeting",
    text: "The office confirms a short placement check and meets with the guardian before final selection.",
  },
  {
    title: "Complete enrolment",
    text: "Pay the admission fee, collect the official office receipt, and receive the student’s class and roll number.",
  },
] as const;

const GRADE_SCALE = [
  { grade: "A+", marks: "80 – 100", point: "5.00" },
  { grade: "A", marks: "70 – 79", point: "4.00" },
  { grade: "A−", marks: "60 – 69", point: "3.50" },
  { grade: "B", marks: "50 – 59", point: "3.00" },
  { grade: "C", marks: "40 – 49", point: "2.00" },
  { grade: "D", marks: "33 – 39", point: "1.00" },
  { grade: "F", marks: "0 – 32", point: "0.00" },
] as const;

const WEEK_DAYS = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu"] as const;

const RECEIPT_FIELDS = [
  "Student and class",
  "Month and fee head",
  "Amount in figures and words",
  "Office serial number",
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

function noticeDateParts(raw: string): { day: string; month: string; year: string } {
  if (!raw) return { day: "—", month: "Notice", year: "" };
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return { day: "—", month: "Notice", year: "" };
  const opts = { timeZone: "Asia/Dhaka" } as const;
  return {
    day: d.toLocaleDateString("en-GB", { ...opts, day: "2-digit" }),
    month: d.toLocaleDateString("en-GB", { ...opts, month: "short" }),
    year: d.toLocaleDateString("en-GB", { ...opts, year: "numeric" }),
  };
}

function formatNoticeDate(raw: string): string {
  const formatted = formatDhakaDate(raw);
  return formatted === "-" ? "" : formatted;
}

export function InstitutionalGateway({
  branding,
  publicNotices = [],
  isStaffSignedIn,
}: InstitutionalGatewayProps) {
  const router = useRouter();
  const serialInputRef = useRef<HTMLInputElement>(null);
  const [serial, setSerial] = useState("");
  const [serialError, setSerialError] = useState<string | null>(null);
  const [isVerifying, startVerifyTransition] = useTransition();
  const [activeNotice, setActiveNotice] = useState<PublicNoticeItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");

  const schoolName = formatInstitutionName(branding.name, INSTITUTION_DEFAULTS.name);
  const currentYear = getDhakaYear();
  const academicYear = branding.current_academic_year?.trim() || currentYear;
  const establishedYear =
    branding.established_year?.trim().replace(/^est\.?\s*/i, "").trim() ||
    INSTITUTION_DEFAULTS.establishedYear;
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const address = branding.address?.trim() || INSTITUTION_DEFAULTS.address;
  const shortLocation = deriveShortLocation(address);
  const email = branding.email?.trim() || "";
  const eiin = branding.eiin?.trim() || "";
  const mainWebsiteUrl = sanitizeLogoUrl(branding.website);
  const admissionUrl = sanitizeLogoUrl(branding.admission_url) || mainWebsiteUrl;
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const staffRowLabel = isStaffSignedIn ? "Open Staff Dashboard" : "Sign in to Staff Office";

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = serial.trim();
    if (!cleaned) {
      setSerialError("Enter the serial number printed on the document.");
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
    {
      href: staffHref,
      icon: LayoutGrid,
      title: staffRowLabel,
      text: "For teachers and the administration",
    },
  ];

  const facts = [
    { label: "Established", value: establishedYear },
    { label: "Academic session", value: academicYear },
    { label: "Location", value: shortLocation },
    eiin
      ? { label: "EIIN", value: eiin }
      : { label: "Grading scale", value: "GPA 5.00" },
  ];

  const closeMenu = () => setMenuOpen(false);

  useGatewayDrawer(menuOpen, setMenuOpen);

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY < 160) setActiveSection("");
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    if (typeof IntersectionObserver === "undefined") {
      return () => window.removeEventListener("scroll", onScroll);
    }
    const sectionIds = ["notices", "services", "programmes", "contact"];
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) {
      return () => window.removeEventListener("scroll", onScroll);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (window.scrollY < 160) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        }
      },
      { rootMargin: "-25% 0px -60% 0px" }
    );

    for (const el of elements) observer.observe(el);
    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      className={cn(
        landingDisplay.variable,
        "gw flex min-h-dvh flex-col scroll-smooth bg-background text-foreground"
      )}
    >
      {/* ───────── Header ───────── */}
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
              institutionName={schoolName}
              size="md"
            />
            <span className={GW_BRAND_TEXT}>{schoolName}</span>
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
              className={cn(
                GW_BTN_PRIMARY,
                "hidden min-h-11 px-3.5 text-[14px] sm:inline-flex xl:px-4 xl:text-[14.5px]"
              )}
            >
              Apply online
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="gw-mobile-nav"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong lg:hidden"
            >
              {menuOpen ? (
                <X className="size-5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu className="size-5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </nav>
        </div>

        {menuOpen && (
          <nav
            id="gw-mobile-nav"
            aria-label="Mobile navigation"
            className="fixed inset-x-0 top-[69px] bottom-0 z-40 overflow-y-auto overscroll-contain bg-background lg:hidden"
          >
            <div className={cn(GW_WRAP, "flex flex-col py-4")}>
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={closeMenu}
                  className="flex min-h-12 items-center border-b border-border text-[16px] font-medium"
                >
                  {item.label}
                </a>
              ))}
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
                {schoolName}
              </h1>
              <p className="taste-hero-rise-delay-1 mt-6 max-w-[50ch] text-pretty text-[17px] leading-[1.6] text-text-secondary sm:text-[18.5px]">
                {branding.government_text ? `${branding.government_text}. ` : ""}
                Quranic and general school education in {shortLocation}. Parents check
                attendance, exam results, and tuition fees online, and anyone can verify
                an official office document.
              </p>
              <div className="taste-hero-rise-delay-2 mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/admission" className={GW_BTN_PRIMARY}>
                  Apply online
                </Link>
                <a href="#about" className={GW_BTN_SECONDARY}>
                  About the madrasah
                </a>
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
                    "group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-[var(--gw-tint)] motion-reduce:transition-none sm:px-6";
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

          <dl
            className={cn(
              GW_WRAP,
              "relative grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border py-5 lg:grid-cols-4"
            )}
          >
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt className="text-[13px] font-medium text-text-secondary">{fact.label}</dt>
                <dd className="mt-1 text-[16px] font-semibold tabular-nums">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ───────── Notice board ───────── */}
        <section
          id="notices"
          aria-labelledby="notices-heading"
          className={cn(
            "scroll-mt-20 bg-card",
            publicNotices.length > 0 ? "py-16 sm:py-20" : "py-14 sm:py-16"
          )}
        >
          <div className={cn(GW_WRAP, "grid gap-10 lg:grid-cols-12 lg:gap-14")}>
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-28">
                <h2 id="notices-heading" className={GW_H2}>
                  Notice board
                </h2>
                <p className="mt-4 max-w-[34ch] text-[16px] leading-[1.6] text-text-secondary">
                  Circulars, examination dates, and holiday announcements, posted by the
                  administration office.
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
                          className="group grid w-full cursor-pointer grid-cols-[64px_1fr_auto] items-start gap-4 px-2 py-5 text-left transition-colors hover:bg-[var(--gw-tint)] motion-reduce:transition-none sm:grid-cols-[84px_1fr_auto] sm:gap-6 sm:px-4"
                        >
                          <span className="flex flex-col items-start leading-none tabular-nums">
                            <span className="gw-display text-[32px] sm:text-[38px]">{parts.day}</span>
                            <span className="mt-1.5 text-[13px] font-semibold uppercase tracking-[0.04em] text-text-secondary">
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
                                <span className="rounded-md bg-[var(--danger-bg,#fde8e8)] px-2 py-0.5 text-[13px] font-semibold text-[var(--danger-text)]">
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
                  <p className="gw-display text-[22px] leading-snug">
                    No public notices at the moment
                  </p>
                  <p className="mt-2.5 max-w-[52ch] text-[15.5px] leading-[1.6] text-text-secondary">
                    Exam schedules, holiday announcements, and circulars from {schoolName}{" "}
                    appear here as soon as the office publishes them.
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
                  Madrasah services and online records
                </h2>
                <p className="mt-4 max-w-[60ch] text-[16px] leading-[1.6] text-text-secondary">
                  Campus care and daily academic records, including attendance, exam
                  results, tuition accounts, and verifiable certificates, are kept up to
                  date by the madrasah office.
                </p>
              </div>
              <Link
                href="/portal/login"
                className={cn(GW_BTN_PRIMARY, "shrink-0 self-start lg:self-auto")}
              >
                Open Guardian Portal
              </Link>
            </div>

            <div className="mt-10 grid items-start gap-5 lg:grid-cols-12">
              <article className={cn(GW_CARD, "p-6 sm:p-8 lg:col-span-7")}>
                <h3 className="text-[19px] font-semibold leading-snug">
                  Examinations and published marksheets
                </h3>
                <p className="mt-2.5 max-w-[56ch] text-[15.5px] leading-[1.65] text-text-secondary">
                  Marks are entered per subject against each exam’s own full and pass
                  marks, then converted on the GPA 5.00 scale. Admit cards and published
                  marksheets carry a serial number you can verify online.
                </p>
                <table className="mt-6 w-full max-w-[520px] border-collapse text-left text-[15.5px] tabular-nums">
                  <caption className="sr-only">GPA 5.00 grading scale</caption>
                  <thead>
                    <tr className="border-b border-border-strong text-[13px] text-text-secondary">
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Grade
                      </th>
                      <th scope="col" className="py-2 pr-4 font-semibold">
                        Marks (%)
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        Grade point
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {GRADE_SCALE.map((row) => (
                      <tr key={row.grade} className="border-b border-border last:border-0">
                        <th scope="row" className="py-2 pr-4 font-semibold">
                          {row.grade}
                        </th>
                        <td className="py-2 pr-4 text-text-secondary">{row.marks}</td>
                        <td className="py-2 text-right font-semibold">{row.point}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-6 border-t border-border pt-4 text-[14.5px] text-text-secondary">
                  <span className="font-semibold text-foreground">Published records: </span>
                  Admit cards, term tabulation sheets, and serial-verified marksheets.
                </p>
              </article>

              <div className="grid gap-5 lg:col-span-5">
                <article className={cn(GW_CARD, "p-6 sm:p-8")}>
                  <h3 className="text-[19px] font-semibold leading-snug">
                    Daily attendance and routine
                  </h3>
                  <p className="mt-2.5 text-[15.5px] leading-[1.65] text-text-secondary">
                    Class teachers take roll call every morning. Guardians read the
                    monthly attendance summary and the weekly class routine.
                  </p>
                  <ul
                    className="mt-5 grid grid-cols-6 gap-2"
                    aria-label="Roll call is recorded Saturday to Thursday"
                  >
                    {WEEK_DAYS.map((day) => (
                      <li
                        key={day}
                        className="flex flex-col items-center gap-2 rounded-lg bg-[var(--gw-tint)] py-2.5 text-[13px] font-semibold text-[var(--gw-link)]"
                      >
                        {day}
                        <Check
                          className="size-4 text-[var(--gw-link)]"
                          strokeWidth={2.5}
                          aria-hidden="true"
                        />
                      </li>
                    ))}
                  </ul>
                </article>

                <article className={cn(GW_CARD, "p-6 sm:p-8")}>
                  <h3 className="text-[19px] font-semibold leading-snug">
                    Tuition accounts and official receipts
                  </h3>
                  <p className="mt-2.5 text-[15.5px] leading-[1.65] text-text-secondary">
                    Dues, fee structures, and payments sit in one office ledger. Each
                    printable receipt lists:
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
                  <p className="mt-2 text-[15.5px] leading-[1.65] text-text-secondary">
                    {service.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ───────── About ───────── */}
        <section
          id="about"
          aria-labelledby="about-heading"
          className="scroll-mt-20 bg-card py-16 sm:py-20"
        >
          <div className={GW_WRAP}>
            <div className="grid gap-8 lg:grid-cols-12 lg:gap-14">
              <div className="lg:col-span-5">
                <h2 id="about-heading" className={GW_H2}>
                  Islamic and general education under one roof
                </h2>
              </div>
              <div className="space-y-4 text-[16px] leading-[1.7] text-text-secondary sm:text-[17px] lg:col-span-7">
                <p>
                  {schoolName} has served families in {shortLocation} since{" "}
                  {establishedYear}. From Noorani classes through Ebtedayee, Dakhil, and
                  Hifz ul-Quran, students learn the Quran and Sunnah alongside Bangla,
                  English, mathematics, science, and ICT.
                </p>
                <p>
                  Our teachers focus on steady daily study, honest conduct, and personal
                  care in orderly classrooms, preparing students with clear records from
                  admission through board examinations.
                </p>
              </div>
            </div>

            <div className="mt-12 grid gap-x-10 gap-y-7 border-t border-border pt-8 md:grid-cols-3">
              {PRINCIPLES.map((p) => (
                <div key={p.title}>
                  <h3 className="text-[19px] font-semibold leading-snug">{p.title}</h3>
                  <p className="mt-2 text-[15.5px] leading-[1.65] text-text-secondary">{p.text}</p>
                </div>
              ))}
            </div>

            <div className="mt-10 border-t border-border pt-7">
              <h3 className="text-[19px] font-semibold leading-snug">
                The Basurhat Model family
              </h3>
              <ul className="mt-4 grid gap-x-8 gap-y-2.5 text-[15.5px] text-text-secondary md:grid-cols-3">
                {BRANCHES.map((b) => (
                  <li key={b} className="flex items-start gap-2.5">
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
          </div>
        </section>

        {/* ───────── Programmes ───────── */}
        <section
          id="programmes"
          aria-labelledby="programmes-heading"
          className="scroll-mt-20 bg-card pb-16 sm:pb-20"
        >
          <div className={GW_WRAP}>
            <div className="grid gap-10 border-t border-border pt-16 sm:pt-20 lg:grid-cols-12 lg:gap-14">
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-28">
                <h2 id="programmes-heading" className={GW_H2}>
                  Programmes
                </h2>
                <p className="mt-4 max-w-[34ch] text-[16px] leading-[1.6] text-text-secondary">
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
                    className="group flex items-start justify-between gap-4 px-2 py-6 transition-colors hover:bg-[var(--gw-tint)] motion-reduce:transition-none sm:px-4"
                  >
                    <div>
                      <h3 className="gw-display text-[25px] leading-tight transition-colors group-hover:text-[var(--gw-link)] motion-reduce:transition-none sm:text-[28px]">
                        {p.name}
                      </h3>
                      <p className="mt-2 max-w-[60ch] text-[15.5px] leading-[1.65] text-text-secondary">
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
                  Four steps from the first office enquiry to your child’s first day in
                  class for the {academicYear} session.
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
                  <span className="gw-display text-[36px] leading-none text-text-muted tabular-nums">
                    {i + 1}
                  </span>
                  <h3 className="mt-3 text-[19px] font-semibold leading-snug">{step.title}</h3>
                  <p className="mt-2 text-[15.5px] leading-[1.65] text-text-secondary">{step.text}</p>
                </li>
              ))}
            </ol>

            <p className="mt-8 border-t border-border pt-5 text-[15.5px] leading-[1.6] text-text-secondary">
              <span className="font-semibold text-foreground">Documents to keep ready: </span>
              digital photograph of the student, birth registration or parent NID copy,
              and the previous institution’s transfer certificate where applicable.
            </p>
          </div>
        </section>

        {/* ───────── Verify ───────── */}
        <section
          id="verify"
          aria-labelledby="verify-heading"
          className="scroll-mt-20 bg-[var(--gw-tint)]/60 py-14 sm:py-18"
        >
          <div className={cn(GW_WRAP, "grid items-center gap-8 lg:grid-cols-12 lg:gap-14")}>
            <div className="lg:col-span-6">
              <h2 id="verify-heading" className={GW_H2}>
                Check a document
              </h2>
              <p className="mt-4 max-w-[48ch] text-[16px] leading-[1.6] text-text-secondary">
                Transfer certificates, marksheets, fee receipts, and payslips each carry
                a serial number. Enter it to see what the office issued. No account is
                needed.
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
                placeholder="TC-2026-000042"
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
                  className="taste-link min-h-11 text-[14.5px] font-medium text-[var(--gw-link)]"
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
              <p className="mt-4 max-w-[44ch] text-[16px] leading-[1.6] text-text-secondary">
                Come in for admissions, transfer certificates, or to update a guardian’s
                record.
              </p>
            </div>

            <dl className="divide-y divide-border self-start border-y border-border lg:col-span-7">
              <div className="flex items-start gap-4 py-4">
                <MapPin className="mt-1 size-5 shrink-0 text-[var(--gw-link)]" aria-hidden="true" />
                <div>
                  <dt className="text-[13px] font-semibold text-text-secondary">Campus address</dt>
                  <dd className="mt-1 text-[16px] leading-[1.5]">{address}</dd>
                </div>
              </div>
              <div className="flex items-start gap-4 py-4">
                <Calendar className="mt-1 size-5 shrink-0 text-[var(--gw-link)]" aria-hidden="true" />
                <div>
                  <dt className="text-[13px] font-semibold text-text-secondary">Office days</dt>
                  <dd className="mt-1 text-[16px] leading-[1.5]">
                    Saturday to Thursday (Closed Friday)
                  </dd>
                </div>
              </div>
              {safePhone && (
                <div className="flex items-start gap-4 py-4">
                  <Phone className="mt-1 size-5 shrink-0 text-[var(--gw-link)]" aria-hidden="true" />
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
                  <Mail className="mt-1 size-5 shrink-0 text-[var(--gw-link)]" aria-hidden="true" />
                  <div>
                    <dt className="text-[13px] font-semibold text-text-secondary">Official email</dt>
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
                <div className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <dt className="text-[13px] font-semibold text-text-secondary">Admissions</dt>
                    <dd className="mt-1 text-[16px]">Prospectus and online enquiries</dd>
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
        <DialogContent className={cn(landingDisplay.variable, "max-w-xl")}>
          {activeNotice && (
            <>
              <DialogHeader className="pr-8">
                <p className="text-[13px] tabular-nums text-text-muted">
                  {formatNoticeDate(activeNotice.created_at)}
                </p>
                <DialogTitle
                  lang={hasBengaliScript(activeNotice.title) ? "bn" : undefined}
                  className={cn(
                    "gw-display text-[24px] leading-snug",
                    hasBengaliScript(activeNotice.title) && "font-bengali"
                  )}
                >
                  {activeNotice.title}
                </DialogTitle>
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
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
