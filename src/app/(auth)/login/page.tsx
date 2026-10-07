"use client";

import { useState, Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
    GraduationCap,
    Loader2,
    Eye,
    EyeOff,
    ArrowRight,
    Lock,
    ShieldCheck,
} from "lucide-react";

const allowSignUp = process.env.NEXT_PUBLIC_ALLOW_SIGNUP === "true";

function LoginForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const rawNext = searchParams.get("next") ?? "/dashboard";
    const next = rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/\\")
        ? rawNext
        : "/dashboard";
    const authError = searchParams.get("error");
    const reason = searchParams.get("reason");

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const supabase = createClient();
    const showedAuthError = useRef(false);

    useEffect(() => {
        if (authError === "auth" && !showedAuthError.current) {
            showedAuthError.current = true;
            toast.error("Sign-in link expired or is invalid. Please try again.");
        } else if (reason === "session_expired" && !showedAuthError.current) {
            showedAuthError.current = true;
            toast.info("Security session expired. Please sign in to continue.");
        }
    }, [authError, reason]);

    async function handleSignIn(e: React.FormEvent) {
        e.preventDefault();
        if (!email.trim() || !password) {
            toast.error("Please enter both email and password.");
            return;
        }
        setLoading(true);
        try {
            const { error } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });
            if (error) {
                toast.error(error.message);
                setLoading(false);
                return;
            }
            toast.success("Signed in successfully");
            router.push(next);
            router.refresh();
        } catch {
            toast.error("An unexpected error occurred. Please try again.");
            setLoading(false);
        }
    }

    async function handleSignUp(e: React.FormEvent) {
        e.preventDefault();
        if (!email.trim() || !password || password.length < 6) {
            toast.error("Please use a valid email and password (minimum 6 characters).");
            return;
        }
        setLoading(true);
        try {
            const origin = window.location.origin;
            const { error } = await supabase.auth.signUp({
                email: email.trim(),
                password,
                options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
            });
            setLoading(false);
            if (error) {
                toast.error(error.message);
                return;
            }
            toast.success("Verification link sent. Please check your email inbox.");
        } catch {
            toast.error("An unexpected error occurred. Please try again.");
            setLoading(false);
        }
    }

    return (
        <form onSubmit={handleSignIn} className="space-y-5">
            <div className="space-y-1.5">
                <Label htmlFor="email" className="text-[14px] font-medium text-[#1C2321]">
                    Email Address <span className="text-[#66706B] font-normal text-xs">(Required)</span>
                </Label>
                <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    disabled={loading}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@school.edu"
                />
            </div>

            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-[14px] font-medium text-[#1C2321]">
                        Password <span className="text-[#66706B] font-normal text-xs">(Required)</span>
                    </Label>
                </div>
                <div className="relative">
                    <Input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        disabled={loading}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pr-11"
                        placeholder="••••••••"
                    />
                    <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#66706B] hover:text-[#1C2321] transition-colors p-1"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        disabled={loading}
                    >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                </div>
            </div>

            <Button
                type="submit"
                size="lg"
                className="w-full h-[48px] text-[15px] font-medium rounded-[6px] bg-[#155E47] text-white hover:bg-[#104A38] active:bg-[#0C3A2C]"
                disabled={loading}
            >
                {loading ? (
                    <div className="flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Signing in...</span>
                    </div>
                ) : (
                    <span>Sign In to Dashboard</span>
                )}
            </Button>

            {allowSignUp && (
                <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    className="w-full h-[48px] text-[15px]"
                    disabled={loading}
                    onClick={handleSignUp}
                >
                    Create Account
                </Button>
            )}
        </form>
    );
}

export default function LoginPage() {
    return (
        <div className="min-h-screen w-full flex items-center justify-center bg-[#F7F5F0] text-[#1C2321] p-4 sm:p-6">
            {/* Login Container Card: max-w 400px, 32px padding, no shadow */}
            <div className="w-full max-w-[400px] mx-auto bg-white border border-[#E3DFD6] rounded-[8px] p-6 sm:p-8 space-y-6">
                {/* Brand Header */}
                <div className="flex flex-col items-center text-center space-y-3">
                    <div className="size-[48px] rounded-[6px] bg-[#E4EFE9] border border-[#BBD8C5] flex items-center justify-center text-[#155E47]">
                        <GraduationCap size={24} strokeWidth={1.8} />
                    </div>
                    <div>
                        <div className="w-[40px] h-[3px] bg-[#155E47] mx-auto mb-2" />
                        <h1 className="font-serif text-[24px] font-semibold text-[#1C2321] tracking-tight">
                            School Management
                        </h1>
                        <p className="text-[14px] text-[#66706B] mt-1">
                            Academic & Administrative Portal
                        </p>
                    </div>
                </div>

                {/* Form Component */}
                <Suspense fallback={<div className="h-44 rounded-[6px] bg-[#F1EEE7]" />}>
                    <LoginForm />
                </Suspense>

                {/* Guardian Portal Switch */}
                <div className="rounded-[6px] border border-[#E3DFD6] bg-[#F1EEE7] p-3.5 flex items-center justify-between gap-3">
                    <div className="text-left min-w-0">
                        <p className="text-[13px] font-semibold text-[#1C2321]">Student / Guardian?</p>
                        <p className="text-[12px] text-[#66706B] truncate">Check marks, attendance & fees</p>
                    </div>
                    <Button asChild size="sm" variant="secondary" className="shrink-0 text-xs">
                        <Link href="/portal/login">
                            Student Portal <ArrowRight className="w-3.5 h-3.5 ml-1" />
                        </Link>
                    </Button>
                </div>

                {/* Security Footer */}
                <div className="pt-3 border-t border-[#E3DFD6] flex items-center justify-between text-[12px] text-[#66706B]">
                    <div className="flex items-center gap-1.5 font-medium">
                        <ShieldCheck className="h-4 w-4 text-[#1D6B3F]" />
                        <span>Institutional Access</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <Lock className="h-3.5 w-3.5" />
                        <span>Encrypted Session</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
