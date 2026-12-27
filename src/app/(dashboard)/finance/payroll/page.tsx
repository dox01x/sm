"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, Coins, Settings2, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PayrollPaymentWorkspace } from "@/components/finance/payroll-payment-workspace";
import { PayrollConfigWorkspace } from "@/components/finance/payroll-config-workspace";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";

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
  const [preselectedStaffId, setPreselectedStaffId] = useState<string | undefined>(undefined);

  const readParamsFromUrl = useCallback(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const t = params.get("type");
    const v = params.get("view");
    if (t === "staff" || t === "teacher") setEmployeeType(t);
    if (v === "config" || v === "pay") setView(v);
  }, []);

  useEffect(() => {
    readParamsFromUrl();
    window.addEventListener("popstate", readParamsFromUrl);
    return () => {
      window.removeEventListener("popstate", readParamsFromUrl);
    };
  }, [readParamsFromUrl]);

  const handleTypeChange = useCallback(
    (next: EmployeeType) => {
      setEmployeeType(next);
      setPreselectedStaffId(undefined);
      syncUrl(next, view);
    },
    [view]
  );

  const handleViewChange = useCallback(
    (next: PayrollView) => {
      setView(next);
      if (next === "pay") {
        setPreselectedStaffId(undefined);
      }
      syncUrl(employeeType, next);
    },
    [employeeType]
  );

  const handleConfigureSalary = useCallback(
    (staffId?: string) => {
      setPreselectedStaffId(staffId);
      setView("config");
      syncUrl(employeeType, "config");
    },
    [employeeType]
  );

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        icon={Coins}
        title={ROUTE_TERMINOLOGY["/finance/payroll"].title}
        subtitle="Manage monthly salary structures and disburse salaries for teachers and office staff"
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
              icon: <Users className="size-4" />,
            },
            {
              value: "staff",
              label: "Office staff",
              icon: <Briefcase className="size-4" />,
            },
          ]}
        />

        <SegmentedControl<PayrollView>
          ariaLabel="Payroll view"
          value={view}
          onValueChange={handleViewChange}
          options={[
            {
              value: "pay",
              label: "Disburse salary",
              icon: <Coins className="size-4" />,
            },
            {
              value: "config",
              label: "Salary structure",
              icon: <Settings2 className="size-4" />,
            },
          ]}
        />
      </div>

      {view === "pay" ? (
        <PayrollPaymentWorkspace
          key={`pay-${employeeType}`}
          employeeType={employeeType}
          onConfigureSalary={handleConfigureSalary}
        />
      ) : (
        <PayrollConfigWorkspace
          key={`config-${employeeType}`}
          employeeType={employeeType}
          initialStaffId={preselectedStaffId}
        />
      )}
    </div>
  );
}
