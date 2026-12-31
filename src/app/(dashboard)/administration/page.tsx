import Link from "next/link";
import { requirePageRole } from "@/lib/api-auth";
import { PageHeader } from "@/components/layout/page-header";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";

const primaryOperationRoutes = [
  { href: "/attendance", title: ROUTE_TERMINOLOGY["/attendance"]?.title ?? "Daily Attendance" },
  { href: "/administration/routine", title: ROUTE_TERMINOLOGY["/administration/routine"]?.title ?? "Class Routine" },
  { href: "/exams?tab=schedule", title: ROUTE_TERMINOLOGY["/administration/exam-schedule"]?.title ?? "Exam Schedule" },
] as const;

const directoryModuleRoutes = [
  "/teachers",
  "/administration/staff",
  "/administration/leaves",
  "/certificates",
  "/promotion",
  "/administration/calendar",
  "/administration/notice",
  "/administration/messages",
  "/hostel",
  "/transport",
  "/library",
  "/inventory",
  "/administration/discipline-health",
] as const;

export default async function AdministrationPage() {
  await requirePageRole(["super_admin", "admin"], "/administration");

  return (
    <div className="space-y-6">
      <PageHeader title={ROUTE_TERMINOLOGY["/administration"]?.title ?? "Administration Hub"} />

      <section aria-label="Core Daily Operations" className="space-y-3">
        <h2 className="text-[13px] font-medium text-text-muted">
          Core Operations
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {primaryOperationRoutes.map(({ href, title }) => (
            <Link
              key={href}
              href={href}
              className="group bg-card border border-border rounded-2xl p-5 shadow-[var(--shadow-card)] hover:border-primary/50 hover:bg-surface-hover/40 transition-colors duration-150 flex flex-col justify-between min-h-[104px]"
            >
              <h3 className="text-base font-medium text-foreground group-hover:text-primary transition-colors duration-150">
                {title}
              </h3>
              <span className="mt-4 text-sm font-medium text-primary">
                Open
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Office Tools" className="space-y-3">
        <h2 className="text-[13px] font-medium text-text-muted">
          Directory &amp; Governance
        </h2>

        <div className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden divide-y divide-border">
          {directoryModuleRoutes.map((href) => {
            const title = ROUTE_TERMINOLOGY[href]?.title ?? href;
            return (
              <Link
                key={href}
                href={href}
                className="group flex items-center justify-between gap-4 p-4 sm:px-5 min-h-[56px] hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors duration-150"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-medium text-foreground group-hover:text-primary transition-colors duration-150">
                    {title}
                  </h3>
                </div>

                <span className="text-sm font-medium text-text-secondary group-hover:text-primary shrink-0">
                  Manage
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
