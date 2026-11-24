"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, FileSearch, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggleButton } from "@/components/layout/header";

export default function VerifyIndexPage() {
  const router = useRouter();
  const [serial, setSerial] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = serial.trim();
    if (!trimmed) {
      setError("Please enter a valid serial or reference number.");
      return;
    }
    setError(null);
    router.push(`/verify/${encodeURIComponent(trimmed)}`);
  };

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-background/90">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
          <ThemeToggleButton />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card shadow-xs text-primary">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                Public Verification Registry
              </p>
              <h1 className="text-lg font-semibold text-foreground tracking-[-0.015em]">
                Verify Institutional Document
              </h1>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] space-y-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="verify-serial"
                className="text-[13px] font-medium text-foreground block"
              >
                Serial / Reference Number
              </label>
              <Input
                id="verify-serial"
                type="text"
                autoFocus
                value={serial}
                onChange={(e) => {
                  setSerial(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. TC-2026-0042 or RCP-10023"
                className="font-mono"
              />
              {error && (
                <p className="text-xs text-[var(--danger-text)]">{error}</p>
              )}
            </div>

            <Button type="submit" className="w-full gap-2">
              <FileSearch className="size-4" />
              <span>Check Document Authenticity</span>
              <ArrowRight className="size-4" />
            </Button>

            <p className="text-xs text-text-muted leading-relaxed">
              Enter the printed serial code found on Transfer Certificates, Testimonials, Merit Certificates, Fee Receipts, or Payslips.
            </p>
          </form>
        </div>
      </div>
    </main>
  );
}
