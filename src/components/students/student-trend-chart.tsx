"use client";

import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    ResponsiveContainer,
    CartesianGrid,
} from "recharts";

type MarkTrend = { exam: string; percentage: number };

interface StudentTrendChartProps {
    data: MarkTrend[];
}

export default function StudentTrendChart({ data }: StudentTrendChartProps) {
    if (data.length === 0) {
        return <p className="text-sm text-text-muted">No results found.</p>;
    }

    return (
        <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="exam" axisLine={false} tickLine={false} tick={{ fill: "var(--text-muted)", fontSize: 12 }} dy={10} />
                <YAxis domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: "var(--text-muted)", fontSize: 12 }} dx={-10} />
                <Tooltip
                    cursor={{ fill: "var(--surface-hover)" }}
                    contentStyle={{
                        backgroundColor: "var(--popover)",
                        color: "var(--popover-foreground)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "10px",
                        boxShadow: "var(--shadow-menu)",
                        fontSize: "12px",
                    }}
                />
                <Bar dataKey="percentage" fill="var(--primary)" radius={[6, 6, 0, 0]} barSize={40} />
            </BarChart>
        </ResponsiveContainer>
    );
}
