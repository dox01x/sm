import Link from "next/link";
import { ArrowLeft, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="min-h-dvh bg-background text-foreground flex items-center justify-center p-4"
    >
      <div className="max-w-md w-full text-center space-y-5 bg-card p-7 sm:p-8 rounded-xl border border-border shadow-[var(--shadow-card)]">
        <p className="text-xs font-mono font-medium text-text-muted tabular-nums">
          Error 404
        </p>
        <div className="space-y-1.5">
          <h1 className="gw-display text-[26px] sm:text-[30px] leading-[1.15] text-foreground">
            Page not found
          </h1>
          <p className="text-[14px] text-text-secondary leading-relaxed">
            The requested page does not exist, has moved, or is no longer available.
          </p>
        </div>
        <div className="pt-2 grid grid-cols-1 sm:flex sm:flex-wrap items-center justify-center gap-2.5">
          <Button asChild variant="outline" size="default" className="w-full sm:w-auto">
            <Link href="/" className="gap-2">
              <ArrowLeft className="size-4" strokeWidth={1.75} />
              <span>Go Home</span>
            </Link>
          </Button>
          <Button asChild size="default" className="w-full sm:w-auto">
            <Link href="/dashboard" className="gap-2">
              <LayoutGrid className="size-4" strokeWidth={1.75} />
              <span>Open Dashboard</span>
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
