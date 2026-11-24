import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requirePageRole } from "@/lib/api-auth";
import { PageHeader } from "@/components/layout/page-header";
import { ScrollReveal } from "@/components/motion";

const primaryOperations = [
  {
    title: "Daily Attendance Tracking",
    href: "/attendance",
  },
  {
    title: "Class Routine & Timetable",
    href: "/administration/routine",
  },
  {
    title: "Examination Timetable",
    href: "/administration/exam-schedule",
  },
];

const directoryModules = [
  {
    title: "Faculty & Teachers",
    href: "/administration/teachers-rooms",
  },
  {
    title: "Administrative Staff",
    href: "/administration/staff",
  },
  {
    title: "Faculty Shifts & Duty Rosters",
    href: "/administration/teacher-shift",
  },
  {
    title: "Institutional Notice Board",
    href: "/administration/notice",
  },
  {
    title: "Academic Session Progression",
    href: "/promotion",
  },
];

export default async function AdministrationPage() {
  await requirePageRole(["super_admin", "admin"], "/administration");

  return (
    <div className="space-y-8">
      <PageHeader title="Administration Hub" />

      <ScrollReveal delayIndex={1}>
        <section aria-label="Core Daily Operations" className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Core Operations
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {primaryOperations.map((mod) => (
              <Link
                key={mod.href}
                href={mod.href}
                className="group bg-card border border-border rounded-xl p-5 hover:border-primary/50 hover:-translate-y-[1px] active:scale-[0.99] transition-all duration-200 ease-[var(--ease)] flex flex-col justify-between min-h-[112px]"
              >
                <h3 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors duration-150">
                  {mod.title}
                </h3>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                  Open <ArrowRight className="size-4 transition-transform duration-200 ease-[var(--ease)] group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </ScrollReveal>

      <ScrollReveal delayIndex={3}>
        <section aria-label="Institutional Registry Directory" className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
            Directory &amp; Governance
          </h2>

          <div className="bg-card border border-border rounded-xl overflow-hidden divide-y divide-border">
            {directoryModules.map((mod) => (
              <Link
                key={mod.href}
                href={mod.href}
                className="group flex items-center justify-between gap-4 p-4 sm:px-5 min-h-[56px] hover:bg-surface-sunken/60 active:scale-[0.995] transition-all duration-200 ease-[var(--ease)]"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors duration-150">
                    {mod.title}
                  </h3>
                </div>

                <span className="inline-flex items-center gap-1 text-sm font-medium text-text-secondary group-hover:text-primary shrink-0">
                  Manage <ArrowRight className="size-4 transition-transform duration-200 ease-[var(--ease)] group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
}
