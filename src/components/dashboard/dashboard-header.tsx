"use client";

import { useEffect, useState, useCallback } from "react";
import {
  RotateCw,
  Calendar,
  Download,
  Filter,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROLE_LABELS_EN } from "@/lib/rbac";
import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";

interface Props {
  role: string;
  userName: string;
  academicYear?: string;
  schoolName?: string;
  range: DateRangePreset;
  selectedClassId?: string;
  classes: { id: string; name: string }[];
  isRefreshing: boolean;
  lastUpdated: Date;
  onRangeChange: (range: DateRangePreset) => void;
  onClassChange: (classId?: string) => void;
  onRefresh: () => void;
  onExport: (type: "summary" | "transactions" | "due", format: "csv" | "json") => void;
}

const RANGE_LABELS: Record<DateRangePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 Days",
  "30d": "Last 30 Days",
  this_week: "This Week",
  this_month: "This Month",
  prev_month: "Previous Month",
  this_year: "This Year",
  custom: "Custom Range",
};

export function DashboardHeader({
  role,
  userName,
  academicYear,
  schoolName,
  range,
  selectedClassId,
  classes,
  isRefreshing,
  lastUpdated,
  onRangeChange,
  onClassChange,
  onRefresh,
  onExport,
}: Props) {
  const [freshnessText, setFreshnessText] = useState("Just now");

  const updateFreshness = useCallback(() => {
    const now = new Date();
    const diffSecs = Math.floor((now.getTime() - lastUpdated.getTime()) / 1000);
    if (diffSecs < 10) setFreshnessText("Just now");
    else if (diffSecs < 60) setFreshnessText(`${diffSecs}s ago`);
    else {
      const mins = Math.floor(diffSecs / 60);
      setFreshnessText(`${mins}m ago`);
    }
  }, [lastUpdated]);

  useEffect(() => {
    const interval = setInterval(updateFreshness, 5000);
    return () => clearInterval(interval);
  }, [updateFreshness]);

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const roleLabel = ROLE_LABELS_EN[role as keyof typeof ROLE_LABELS_EN] || role;

  return (
    <div className="mb-6 pb-4 border-b border-[#E3DFD6]">
      {/* Signature 40px × 3px Green Accent Bar */}
      <div className="w-[40px] h-[3px] bg-[#155E47] mb-2" />

      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-serif text-[24px] sm:text-[28px] font-semibold text-[#1C2321] tracking-tight leading-tight">
              Institutional Dashboard
            </h1>
            <Badge variant="outline" className="text-[12px] bg-white text-[#4F5A56] border-[#CFC9BC]">
              <ShieldCheck size={12} className="mr-1 inline text-[#1D6B3F]" />
              {roleLabel} · {userName}
            </Badge>
          </div>
          <p className="text-[14px] text-[#66706B] mt-1 flex items-center gap-2 flex-wrap">
            <span>{dateStr}</span>
            {academicYear && <span>· Session {academicYear}</span>}
            {schoolName && <span>· {schoolName}</span>}
          </p>
        </div>

        {/* Global Controls: Filters, Refresh, Export */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
          {/* Class Filter */}
          {role !== "class_teacher" && classes && classes.length > 0 && (
            <Select
              value={selectedClassId || "all"}
              onValueChange={(val) => onClassChange(val === "all" ? undefined : val)}
            >
              <SelectTrigger size="sm" className="h-[36px] text-[13px] w-[130px] bg-white border-[#CFC9BC]">
                <Filter size={13} className="mr-1 text-[#66706B] shrink-0" />
                <SelectValue placeholder="All Classes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Classes</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Date Range Selector */}
          <Select value={range} onValueChange={(val) => onRangeChange(val as DateRangePreset)}>
            <SelectTrigger size="sm" className="h-[36px] text-[13px] w-[140px] bg-white border-[#CFC9BC]">
              <Calendar size={13} className="mr-1 text-[#66706B] shrink-0" />
              <SelectValue>{RANGE_LABELS[range]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="7d">Last 7 Days</SelectItem>
              <SelectItem value="30d">Last 30 Days</SelectItem>
              <SelectItem value="this_week">This Week</SelectItem>
              <SelectItem value="this_month">This Month</SelectItem>
              <SelectItem value="prev_month">Previous Month</SelectItem>
              <SelectItem value="this_year">This Year</SelectItem>
            </SelectContent>
          </Select>

          {/* Export Dropdown */}
          {role !== "class_teacher" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="sm" className="h-[36px] px-3 text-[13px] gap-1.5 font-medium">
                  <Download size={13} className="text-[#66706B]" />
                  <span>Export</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => onExport("summary", "csv")}>
                  Summary Overview (CSV)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onExport("transactions", "csv")}>
                  Transactions Log (CSV)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onExport("due", "csv")}>
                  Defaulter Register (CSV)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Manual Refresh */}
          <Button
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="h-[36px] px-3 text-[13px] gap-1.5"
            title={`Last updated ${freshnessText}`}
          >
            <RotateCw size={13} className={isRefreshing ? "animate-spin text-[#155E47]" : "text-[#66706B]"} />
            <span className="hidden sm:inline">{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
