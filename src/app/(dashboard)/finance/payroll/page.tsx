"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, Coins, Settings2, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PayrollPaymentWorkspace } from "@/components/finance/payroll-payment-workspace";
import { PayrollConfigWorkspace } from "@/components/finance/payroll-config-workspace";

type EmployeeType = "teacher" | "staff";
type PayrollView = "pay" | "config";

function syncUrl(type: EmployeeType, view: PayrollView) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("type", type);
    url.searchParams.set("view", view);
    window.history.replaceState(null, "", url.pathname + url.search);
  } catch {
    // Ignore history errors in restricted environments
  }
}

export default function UnifiedPayrollPage() {
  const [employeeType, setEmployeeType] = useState<EmployeeType>("teacher");
  const [view, setView] = useState<PayrollView>("pay");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const t = params.get("type");
    const v = params.get("view");
    if (t === "staff" || t === "teacher") setEmployeeType(t);
    if (v === "config" || v === "pay") setView(v);
  }, []);

  const handleTypeChange = useCallback(
    (next: EmployeeType) => {
      setEmployeeType(next);
      syncUrl(next, view);
    },
    [view]
  );

  const handleViewChange = useCallback(
    (next: PayrollView) => {
      setView(next);
      syncUrl(employeeType, next);
    },
    [employeeType]
  );

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        icon={Coins}
        title="Payroll"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<EmployeeType>
          ariaLabel="Payroll employee type"
          value={employeeType}
          onValueChange={handleTypeChange}
          options={[
            {
              value: "teacher",
              label: "Teachers",
              icon: <Users className="size-3.5" />,
            },
            {
              value: "staff",
              label: "Administrative Staff",
              icon: <Briefcase className="size-3.5" />,
            },
          ]}
        />

        <SegmentedControl<PayrollView>
          ariaLabel="Payroll workspace view"
          value={view}
          onValueChange={handleViewChange}
          options={[
            {
              value: "pay",
              label: "Disburse Salary",
              icon: <Coins className="size-3.5" />,
            },
            {
              value: "config",
              label: "Salary Structure",
              icon: <Settings2 className="size-3.5" />,
            },
          ]}
        />
      </div>

      {view === "pay" ? (
        <PayrollPaymentWorkspace employeeType={employeeType} />
      ) : (
        <PayrollConfigWorkspace employeeType={employeeType} />
      )}
    </div>
  );
}
