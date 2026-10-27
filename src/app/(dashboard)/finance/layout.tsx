'use client';

import { useUserRole } from "@/lib/hooks/use-user-role";
import { ShieldAlert, Loader2 } from "lucide-react";

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  const { role, loading } = useUserRole();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 size={24} strokeWidth={1.5} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  const allowed = role === 'super_admin' || role === 'admin' || role === 'accountant';

  if (!allowed) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <div className="max-w-md w-full text-center space-y-4 bg-surface p-8 rounded-lg border border-border">
          <div className="text-destructive flex items-center justify-center">
            <ShieldAlert className="w-10 h-10" strokeWidth={1.5} />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-serif font-bold text-foreground">Access Denied</h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Finance Management is restricted to Admin and Accountant roles.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

