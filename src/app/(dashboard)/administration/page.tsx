"use client";

import { Card, CardContent } from "@/components/ui/card";
import Link from "next/link";
import { CalendarCheck, UserCog, Megaphone, ArrowRight, Shield, CalendarDays, ArrowUpCircle, CheckSquare, Users, Briefcase } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";

const modules = [
    {
        title: "Faculty & Teachers",
        description: "Manage teachers, assigned classrooms, contact details, and teaching specialties.",
        href: "/administration/teachers-rooms",
        icon: Users,
    },
    {
        title: "Administrative Staff",
        description: "Maintain employee records, administrative roles, responsibilities, and staff profiles.",
        href: "/administration/staff",
        icon: Briefcase,
    },
    {
        title: "Daily Attendance Tracking",
        description: "Record and review daily class attendance for enrolled students with instant absence notifications.",
        href: "/attendance",
        icon: CheckSquare,
    },
    {
        title: "Class Routine & Timetable",
        description: "Create and publish weekly class schedules for each grade with teacher and room conflict detection.",
        href: "/administration/routine",
        icon: CalendarDays,
    },
    {
        title: "Examination Timetable",
        description: "Plan examination dates, assign exam halls, and schedule faculty invigilation rosters.",
        href: "/administration/exam-schedule",
        icon: CalendarCheck,
    },
    {
        title: "Faculty Shifts & Duty Rosters",
        description: "Administer teacher duty assignments, rotation shifts, and faculty leave authorizations.",
        href: "/administration/teacher-shift",
        icon: UserCog,
    },
    {
        title: "Institutional Notice Board",
        description: "Publish official bulletins and circulars for faculty, students, and parents with export options.",
        href: "/administration/notice",
        icon: Megaphone,
    },
    {
        title: "Academic Session Progression",
        description: "Evaluate annual student performance and batch promote students to next academic grades.",
        href: "/promotion",
        icon: ArrowUpCircle,
    },
];

export default function AdministrationPage() {
    return (
        <div className="space-y-6">
            <PageHeader
                icon={Shield}
                title="Administration Hub"
                subtitle="Central portal for institutional timetables, attendance tracking, faculty rosters, and promotions."
            />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {modules.map((mod) => {
                    const Icon = mod.icon;
                    return (
                        <Link key={mod.href} href={mod.href} className="group">
                            <Card className="h-full transition-all duration-150 border border-border rounded-xl bg-card shadow-xs hover:border-primary/40">
                                <CardContent className="p-5 flex flex-col gap-3">
                                    <div className="flex items-center gap-3">
                                        <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                            <Icon className="h-5 w-5" strokeWidth={1.8} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-bold text-sm text-foreground group-hover:text-primary transition-colors">{mod.title}</h3>
                                        </div>
                                        <ArrowRight size={15} strokeWidth={1.8} className="text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        {mod.description}
                                    </p>
                                </CardContent>
                            </Card>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
