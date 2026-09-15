import Link from "next/link";
import { FileText, BarChart2, Wallet, GraduationCap, ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PageHeader } from "@/components/layout/page-header";
import { REPORT_CATEGORIES } from "@/features/reports/constants";

export default function ReportsIndexPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const iconMap: Record<string, any> = {
    results: BarChart2,
    finance: Wallet,
    students: GraduationCap,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={FileText}
        title="School Reporting & Analytics"
        subtitle="Access institutional reports on student achievement, revenue breakdown, and attendance."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {REPORT_CATEGORIES.map((cat) => {
          const Icon = iconMap[cat.id] || FileText;
          return (
            <Link key={cat.id} href={cat.href} className="group">
              <Card className="h-full border border-border rounded-lg shadow-none hover:border-primary/40 transition-all">
                <CardHeader className="pb-3">
                  <div className="w-10 h-10 rounded-md bg-primary/10 text-primary flex items-center justify-center font-bold mb-2">
                    <Icon className="w-5 h-5" />
                  </div>
                  <CardTitle className="text-base group-hover:text-primary transition-colors">
                    {cat.title}
                  </CardTitle>
                  <CardDescription className="text-xs pt-1">{cat.description}</CardDescription>
                </CardHeader>
                <CardContent className="pt-0 flex items-center text-xs font-medium text-primary gap-1">
                  View Analytics <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
