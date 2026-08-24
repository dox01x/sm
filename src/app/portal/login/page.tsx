"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  GraduationCap,
  ArrowRight,
  ShieldCheck,
  Phone,
  Hash,
  BookOpen,
  ArrowLeft,
  Loader2,
  Sparkles,
} from "lucide-react";
import type { Class } from "@/lib/database.types";

export default function PortalLoginPage() {
  const router = useRouter();
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [identifier, setIdentifier] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetchingClasses, setFetchingClasses] = useState(true);

  useEffect(() => {
    async function loadClasses() {
      try {
        const supabase = createClient();
        const { data } = await supabase.from("classes").select("*").order("numeric_value");
        setClasses(data || []);
      } catch {
        // ignore
      } finally {
        setFetchingClasses(false);
      }
    }
    loadClasses();
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!identifier.trim() || !phone.trim()) {
      toast.error("Please enter both Roll Number/Student ID and Phone Number.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          class_id: selectedClassId && selectedClassId !== "_all" ? selectedClassId : undefined,
          identifier: identifier.trim(),
          phone: phone.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Authentication failed. Please check your credentials.");
        setLoading(false);
        return;
      }

      toast.success(`Welcome, ${data.student?.name || "Student"}!`);
      // Store in localStorage as well for fast client retrieval
      if (typeof window !== "undefined" && data.student) {
        localStorage.setItem("portal_student", JSON.stringify(data.student));
      }
      // Session identity lives in the signed HttpOnly cookie — no id in the URL.
      router.push("/portal");
      router.refresh();
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-background text-foreground antialiased p-4 sm:p-6">
      {/* Background pattern */}
      <div className="absolute inset-0 bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] dark:bg-[radial-gradient(#27272a_1px,transparent_1px)] [background-size:24px_24px] opacity-40 pointer-events-none" />
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

      {/* Main Container */}
      <div className="relative z-10 w-full max-w-[440px] mx-auto space-y-4">
        {/* Navigation back to main login */}
        <div className="flex items-center justify-between">
          <Button asChild variant="ghost" size="sm" className="text-xs text-muted-foreground hover:text-foreground gap-1">
            <Link href="/login">
              <ArrowLeft className="w-3.5 h-3.5" /> Staff Login
            </Link>
          </Button>
          <span className="text-[11px] font-semibold text-primary px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 flex items-center gap-1">
            <Sparkles className="w-3 h-3" /> Guardian Portal
          </span>
        </div>

        {/* Login Card */}
        <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-xl space-y-6">
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20 shadow-xs">
              <GraduationCap size={28} strokeWidth={2} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Guardian & Student Portal
              </h1>
              <p className="text-xs text-muted-foreground mt-1">
                Access examination results, attendance history, and fee payment receipts.
              </p>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleLogin} className="space-y-4">
            {/* Class Selection */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-muted-foreground" /> Class (Optional)
              </Label>
              <Select value={selectedClassId} onValueChange={setSelectedClassId} disabled={fetchingClasses || loading}>
                <SelectTrigger className="h-11 text-sm bg-muted/40 border-border rounded-xl">
                  <SelectValue placeholder={fetchingClasses ? "Loading classes..." : "Select Class (Optional)"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">All Classes</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Roll or Student ID */}
            <div className="space-y-1.5">
              <Label htmlFor="identifier" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5 text-muted-foreground" /> Roll Number or Student ID *
              </Label>
              <Input
                id="identifier"
                required
                disabled={loading}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. 01 or STU-2026-001"
                className="h-11 text-sm bg-muted/40 border-border rounded-xl"
              />
            </div>

            {/* Phone Number */}
            <div className="space-y-1.5">
              <Label htmlFor="phone" className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-muted-foreground" /> Registered Phone Number *
              </Label>
              <Input
                id="phone"
                type="tel"
                required
                disabled={loading}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 017XXXXXXXX"
                className="h-11 text-sm bg-muted/40 border-border rounded-xl"
              />
              <p className="text-[11px] text-muted-foreground">
                Enter the phone number given during student admission.
              </p>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 text-sm font-semibold rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-sm group mt-2"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying Student Records...</span>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2">
                  <span>Enter Student Portal</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              )}
            </Button>
          </form>

          {/* Security Banner */}
          <div className="pt-3 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
            <div className="flex items-center gap-1.5 font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>Secure Student Access</span>
            </div>
            <span>EduPulse Pro</span>
          </div>
        </div>
      </div>
    </div>
  );
}
