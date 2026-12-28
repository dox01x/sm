import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { REPORT_CATEGORIES } from "@/features/reports/constants";

export default function ReportsIndexPage() {
  return (
    <div className="space-y-6">
      <PageHeader title={ROUTE_TERMINOLOGY["/reports"]?.title ?? "Reports & Analytics"} />

      <div className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden divide-y divide-border">
        {REPORT_CATEGORIES.map((cat) => {
          const title = ROUTE_TERMINOLOGY[cat.href]?.title ?? cat.title;
          return (
            <Link
              key={cat.id}
              href={cat.href}
              className="group flex items-center justify-between gap-4 p-5 sm:px-6 hover:bg-surface-sunken/60 transition-colors duration-150"
            >
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors duration-150">
                  {title}
                </h2>
                <p className="text-sm text-text-secondary">
                  {cat.description}
                </p>
              </div>

              <span className="text-sm font-medium text-primary shrink-0">
                View
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
