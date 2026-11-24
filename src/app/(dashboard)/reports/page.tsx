import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ScrollReveal } from "@/components/motion";
import { REPORT_CATEGORIES } from "@/features/reports/constants";

export default function ReportsIndexPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Reports & Analytics" />

      <ScrollReveal delayIndex={1}>
        <div className="bg-card border border-border rounded-xl overflow-hidden divide-y divide-border">
          {REPORT_CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              href={cat.href}
              className="group flex items-center justify-between gap-4 p-5 sm:px-6 hover:bg-surface-sunken/60 active:scale-[0.995] transition-all duration-200 ease-[var(--ease)]"
            >
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors duration-150">
                  {cat.title}
                </h2>
              </div>

              <span className="inline-flex items-center gap-1 text-sm font-medium text-primary shrink-0">
                View <ArrowRight className="size-4 transition-transform duration-200 ease-[var(--ease)] group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </ScrollReveal>
    </div>
  );
}
