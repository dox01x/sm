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
      if (typeof window !== "undefined" && data.student) {
        localStorage.setItem("portal_student", JSON.stringify(data.student));
      }
      router.push("/portal");
      router.refresh();
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F7F5F0] text-[#1C2321] p-4 sm:p-6">
      <div className="w-full max-w-[400px] mx-auto space-y-4">
        {/* Navigation back to main login */}
        <div className="flex items-center justify-between">
          <Button asChild variant="ghost" size="sm" className="text-xs text-[#66706B] hover:text-[#1C2321] gap-1">
            <Link href="/login">
              <ArrowLeft className="w-3.5 h-3.5" /> Staff Login
            </Link>
          </Button>
          <span className="text-[12px] font-medium text-[#4F5A56] px-2 py-0.5 rounded-[4px] border border-[#E3DFD6] bg-white">
            Student Portal
          </span>
        </div>

        {/* Login Card */}
        <div className="bg-white border border-[#E3DFD6] rounded-[8px] p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="size-[48px] rounded-[6px] bg-[#E4EFE9] border border-[#BBD8C5] flex items-center justify-center text-[#155E47]">
              <GraduationCap size={24} strokeWidth={1.8} />
            </div>
            <div>
              <div className="w-[40px] h-[3px] bg-[#155E47] mx-auto mb-2" />
              <h1 className="font-serif text-[24px] font-semibold text-[#1C2321] tracking-tight">
                Student & Guardian Access
              </h1>
              <p className="text-[14px] text-[#66706B] mt-1">
                Examination results, attendance, and tuition records
              </p>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleLogin} className="space-y-5">
            {/* Class Selection */}
            <div className="space-y-1.5">
              <Label className="text-[14px] font-medium text-[#1C2321]">
                Class <span className="text-[#66706B] font-normal text-xs">(Optional)</span>
              </Label>
              <Select value={selectedClassId} onValueChange={setSelectedClassId} disabled={fetchingClasses || loading}>
                <SelectTrigger>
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
              <Label htmlFor="identifier" className="text-[14px] font-medium text-[#1C2321]">
                Roll Number or Student ID <span className="text-[#66706B] font-normal text-xs">(Required)</span>
              </Label>
              <Input
                id="identifier"
                required
                disabled={loading}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. 01 or STU-2026-001"
              />
            </div>

            {/* Phone Number */}
            <div className="space-y-1.5">
              <Label htmlFor="phone" className="text-[14px] font-medium text-[#1C2321]">
                Registered Phone Number <span className="text-[#66706B] font-normal text-xs">(Required)</span>
              </Label>
              <Input
                id="phone"
                type="tel"
                required
                disabled={loading}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 017XXXXXXXX"
              />
              <p className="text-[12px] text-[#66706B]">
                Enter the phone number registered during student admission.
              </p>
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              size="lg"
              disabled={loading}
              className="w-full h-[48px] text-[15px] font-medium rounded-[6px] bg-[#155E47] text-white hover:bg-[#104A38] active:bg-[#0C3A2C]"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verifying Records...</span>
                </div>
              ) : (
                <span>Enter Student Portal</span>
              )}
            </Button>
          </form>

          {/* Security Banner */}
          <div className="pt-3 border-t border-[#E3DFD6] flex items-center justify-between text-[12px] text-[#66706B]">
            <div className="flex items-center gap-1.5 font-medium">
              <ShieldCheck className="h-4 w-4 text-[#1D6B3F]" />
              <span>Verified Student Records</span>
            </div>
            <span>Academic Portal</span>
          </div>
        </div>
      </div>
    </div>
  );
}
