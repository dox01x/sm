"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileQuestion, LayoutGrid, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  const router = useRouter();

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center space-y-6 bg-card p-8 rounded-xl border border-border shadow-xs">
        <div className="w-14 h-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
          <FileQuestion className="w-7 h-7" strokeWidth={1.8} />
        </div>
        <div className="space-y-2">
          <span className="text-3xl font-extrabold text-primary tracking-tight">404</span>
          <h2 className="text-xl font-bold tracking-tight text-foreground">Page Not Found</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The requested institutional resource could not be found or has been relocated.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 rounded-lg text-xs font-semibold"
            onClick={() => router.back()}
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.8} /> Go Back
          </Button>
          <Button
            asChild
            className="gap-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground"
          >
            <Link href="/dashboard">
              <LayoutGrid className="w-4 h-4" strokeWidth={1.8} /> Return to Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
