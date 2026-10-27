"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileQuestion, LayoutGrid, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  const router = useRouter();

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center space-y-4 bg-surface p-8 rounded-lg border border-border">
        <div className="text-muted-foreground flex items-center justify-center">
          <FileQuestion className="w-10 h-10" strokeWidth={1.5} />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-serif font-bold text-foreground">Page Not Found</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The requested page does not exist or has been moved.
          </p>
        </div>
        <div className="pt-2 flex justify-center">
          <Button asChild size="default">
            <Link href="/dashboard" className="gap-2">
              <LayoutGrid className="w-4 h-4" strokeWidth={1.5} />
              Return to Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
