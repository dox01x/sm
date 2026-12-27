"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from "recharts";
import {
  CHART_AXIS_TICK,
  CHART_TOOLTIP_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "@/components/dashboard/chart-tooltip";

export interface ClassEnrollmentChartRow {
  id: string;
  name: string;
  male: number;
  female: number;
  total: number;
}

export function EnrollmentBarChart({
  rows,
}: {
  rows: ClassEnrollmentChartRow[];
}) {
  return (
    <ResponsiveContainer width="100%" height={230} minWidth={0}>
      <BarChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" tick={CHART_AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis tick={CHART_AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
        <RechartsTooltip
          contentStyle={CHART_TOOLTIP_STYLE}
          itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          labelStyle={CHART_TOOLTIP_LABEL_STYLE}
        />
        <Bar
          dataKey="male"
          name="Male"
          stackId="a"
          fill="var(--chart-1)"
          radius={[0, 0, 0, 0]}
          maxBarSize={28}
        />
        <Bar
          dataKey="female"
          name="Female"
          stackId="a"
          fill="var(--chart-2)"
          radius={[4, 4, 0, 0]}
          maxBarSize={28}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
