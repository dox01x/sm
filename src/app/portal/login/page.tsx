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
      {/* Main Container */}
      <div className="w-full max-w-[420px] mx-auto space-y-4">
        {/* Navigation back to main login */}
        <div className="flex items-center justify-between">
          <Button asChild variant="ghost" size="xs" className="text-xs text-muted-foreground hover:text-foreground gap-1">
            <Link href="/login">
              <ArrowLeft className="w-3.5 h-3.5" /> Staff Login
            </Link>
          </Button>
          <span className="text-[11px] font-medium text-foreground px-2 py-0.5 rounded border border-border bg-muted/30">
            Student & Guardian Portal
          </span>
        </div>

        {/* Login Card */}
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8 shadow-xs space-y-5">
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="h-10 w-10 rounded-md bg-primary flex items-center justify-center text-primary-foreground">
              <GraduationCap size={22} strokeWidth={2} />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground">
                Student & Guardian Access
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Check examination results, attendance, and tuition records.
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
                <SelectTrigger className="h-10 text-sm bg-background border-border rounded-md">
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
                className="h-10 text-sm bg-background border-border rounded-md"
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
                className="h-10 text-sm bg-background border-border rounded-md"
              />
              <p className="text-[11px] text-muted-foreground">
                Enter the phone number registered during admission.
              </p>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              disabled={loading}
              className="w-full h-10 text-sm font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-xs group mt-1"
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
          <div className="pt-2 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
            <div className="flex items-center gap-1.5 font-normal">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Verified Student Access</span>
            </div>
            <span>Academic Portal</span>
          </div>
        </div>
      </div>
    </div>
  );
}
