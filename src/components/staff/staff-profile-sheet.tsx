"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Database, Staff } from "@/lib/database.types";
import {
    Drawer,
    DrawerBody,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
} from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Pencil, Shield, Trash2, MapPin, CreditCard, Printer, Loader2 } from "lucide-react";
import { AddressPicker } from "@/components/common/address-picker";
import { formatTaka, getMonthName, isPaymentVoid } from "@/lib/finance-utils";
import { formatDhakaDate } from "@/lib/date-utils";
import { printStaffIdCardDocument, reprintSalarySlipDocument } from "@/lib/print-staff-docs";

type StaffSalaryConfigItem = Pick<
    Database["public"]["Tables"]["staff_salary_configs"]["Row"],
    "id" | "basic_salary" | "allowances" | "deductions" | "effective_from" | "is_active"
>;

type StaffSalaryPaymentItem = Pick<
    Database["public"]["Tables"]["staff_salary_payments"]["Row"],
    "id" | "slip_number" | "month" | "year" | "basic_salary" | "allowances" | "deductions" | "gross_salary" | "net_salary" | "payment_date" | "payment_method" | "note" | "status" | "cancel_reason"
>;

type StaffProfileProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    staffId: string | null;
    onStaffUpdated?: () => void;
    onRequestEdit?: (staff: Staff) => void;
    onRequestDelete?: (staff: Staff) => void;
};

export function StaffProfileSheet({
    open,
    onOpenChange,
    staffId,
    onStaffUpdated,
    onRequestEdit,
    onRequestDelete,
}: StaffProfileProps) {
    const supabase = useMemo(() => createClient(), []);
    const [loading, setLoading] = useState(false);
    const [staff, setStaff] = useState<Staff | null>(null);
    const [salaryConfig, setSalaryConfig] = useState<StaffSalaryConfigItem | null>(null);
    const [salaryPayments, setSalaryPayments] = useState<StaffSalaryPaymentItem[]>([]);
    const [actionForm, setActionForm] = useState({
        name: "",
        phone: "",
        email: "",
        designation: "",
        address: "",
    });
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || !staffId) return;
        let cancelled = false;
        void (async () => {
            setLoading(true);
            const { data: staffData, error } = await supabase
                .from("staffs")
                .select("id,name,phone,email,designation,address,created_at")
                .eq("id", staffId)
                .maybeSingle();
            if (cancelled) return;
            if (error || !staffData) {
                setLoading(false);
                return;
            }
            setStaff(staffData);
            setActionForm({
                name: staffData.name || "",
                phone: staffData.phone || "",
                email: staffData.email || "",
                designation: staffData.designation || "",
                address: staffData.address || "",
            });

            const [configRes, salaryRes] = await Promise.all([
                supabase.from("staff_salary_configs").select("id,basic_salary,allowances,deductions,effective_from,is_active").eq("staff_id", staffId).eq("is_active", true).maybeSingle(),
                supabase.from("staff_salary_payments").select("id,slip_number,month,year,basic_salary,allowances,deductions,gross_salary,net_salary,payment_date,payment_method,note,status,cancel_reason").eq("staff_id", staffId).order("payment_date", { ascending: false }).limit(12),
            ]);

            if (cancelled) return;
            setSalaryConfig(configRes.data || null);
            setSalaryPayments(salaryRes.data || []);
            setLoading(false);
        })();
        return () => {
            cancelled = true;
        };
    }, [open, staffId, supabase]);

    const salaryNumbers = useMemo(() => {
        if (!salaryConfig) return { basic: 0, allowances: 0, deductions: 0, net: 0 };
        const allowances = Object.values((salaryConfig.allowances || {}) as Record<string, unknown>).reduce(
            (sum: number, value: unknown) => sum + Number(value),
            0
        );
        const deductions = Object.values((salaryConfig.deductions || {}) as Record<string, unknown>).reduce(
            (sum: number, value: unknown) => sum + Number(value),
            0
        );
        const basic = Number(salaryConfig.basic_salary || 0);
        return { basic, allowances, deductions, net: basic + allowances - deductions };
    }, [salaryConfig]);

    const handleSaveInline = async () => {
        if (!staff) return;
        setSaving(true);
        const { data, error } = await supabase
            .from("staffs")
            .update({
                name: actionForm.name.trim(),
                phone: actionForm.phone.trim(),
                email: actionForm.email.trim(),
                designation: actionForm.designation.trim(),
                address: actionForm.address.trim(),
            })
            .eq("id", staff.id)
            .select("id,name,phone,email,designation,address,created_at")
            .single();
        setSaving(false);
        if (error) {
            toast.error(error.message);
            return;
        }
        setStaff(data);
        onStaffUpdated?.();
        toast.success("Staff profile updated");
    };

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent side="right" size="xl" className="bg-background">
                <DrawerHeader>
                    <DrawerTitle>Staff Profile</DrawerTitle>
                    <DrawerDescription>
                        Staff details, salary, payments, and account access.
                    </DrawerDescription>
                </DrawerHeader>
                <DrawerBody className="space-y-6 min-w-0 overflow-x-hidden">
                    {loading || !staff ? (
                        <div className="flex flex-col items-center justify-center py-20 text-sm text-text-muted gap-2.5">
                            <Loader2 className="animate-spin h-5 w-5 text-primary" />
                            <span>Loading staff profile...</span>
                        </div>
                    ) : (
                        <>
                            {/* Header Card */}
                            <div className="rounded-xl bg-surface-sunken/70 p-4 sm:p-5">
                                <div className="flex items-start justify-between gap-4 flex-col sm:flex-row">
                                    <div className="flex items-center gap-3.5 min-w-0 w-full sm:w-auto">
                                        <div className="size-12 sm:size-14 rounded-xl flex items-center justify-center text-lg sm:text-xl font-semibold bg-[var(--primary-tint)] text-primary border border-primary/20 shrink-0">
                                            {staff.name.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="text-xl sm:text-2xl font-semibold text-foreground tracking-[-0.02em] truncate">{staff.name}</h3>
                                            <p className="text-[13px] text-text-muted mt-0.5 truncate">
                                                {staff.designation || "Staff"}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="gap-1.5"
                                            onClick={() =>
                                                void printStaffIdCardDocument({
                                                    id: staff.id,
                                                    name: staff.name,
                                                    designation: staff.designation || "Staff",
                                                    roleType: "staff",
                                                    phone: staff.phone || undefined,
                                                    email: staff.email || undefined,
                                                    address: staff.address || undefined,
                                                })
                                            }
                                        >
                                            <CreditCard className="h-4 w-4" strokeWidth={1.6} />
                                            Print ID Card
                                        </Button>
                                        <Button size="sm" onClick={() => onRequestEdit?.(staff)} className="gap-1.5">
                                            <Pencil className="h-4 w-4" strokeWidth={1.6} />Edit
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            <Tabs defaultValue="overview" className="space-y-4 min-w-0 w-full">
                                <TabsList className="w-full justify-start overflow-x-auto no-scrollbar">
                                    <TabsTrigger value="overview">Overview</TabsTrigger>
                                    <TabsTrigger value="payroll">Payroll</TabsTrigger>
                                    <TabsTrigger value="actions">Actions</TabsTrigger>
                                </TabsList>

                                <TabsContent value="overview" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Contact Information</CardTitle></CardHeader>
                                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Phone</p>
                                                <p className="font-medium text-foreground tabular-nums break-words">{staff.phone || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Email</p>
                                                <p className="font-medium text-foreground break-all">{staff.email || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Designation</p>
                                                <p className="font-medium text-foreground break-words">{staff.designation || "—"}</p>
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1">Joined</p>
                                                <p className="font-medium text-foreground tabular-nums">
                                                    {staff.created_at ? formatDhakaDate(staff.created_at) : "—"}
                                                </p>
                                            </div>
                                            <div className="sm:col-span-2 pt-3 border-t border-border min-w-0">
                                                <p className="text-text-muted text-[13px] font-medium mb-1 flex items-center gap-1">
                                                    <MapPin size={12} className="text-primary" /> Full Address
                                                </p>
                                                <p className="font-medium text-foreground leading-relaxed break-words">{staff.address || "No address provided"}</p>
                                            </div>
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="payroll" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader>
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <CardTitle className="text-sm">Current Salary Structure</CardTitle>
                                                {salaryConfig && (
                                                    <Badge variant="success" dot className="text-[13px]">Active</Badge>
                                                )}
                                            </div>
                                        </CardHeader>
                                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Basic Salary</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-foreground tabular-nums">{formatTaka(salaryNumbers.basic)}</p>
                                            </div>
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Estimated Net</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-primary tabular-nums">{formatTaka(salaryNumbers.net)}</p>
                                            </div>
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Allowances</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-[var(--success-text)] tabular-nums">{formatTaka(salaryNumbers.allowances)}</p>
                                            </div>
                                            <div className="rounded-xl bg-surface-sunken/70 p-4 min-w-0">
                                                <p className="text-xs font-medium text-text-muted mb-1">Deductions</p>
                                                <p className="kpi-value text-xl sm:text-2xl text-[var(--danger-text)] tabular-nums">{formatTaka(salaryNumbers.deductions)}</p>
                                            </div>
                                        </CardContent>
                                    </Card>
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Recent Payments</CardTitle></CardHeader>
                                        <CardContent className="space-y-3">
                                            {salaryPayments.length === 0 ? (
                                                <EmptyState
                                                    compact
                                                    title="No salary history"
                                                    description="No salary payslips have been disbursed for this staff member yet."
                                                />
                                            ) : (
                                                salaryPayments.map((s) => {
                                                    const isVoided = isPaymentVoid(s);
                                                    return (
                                                    <div key={s.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0 text-sm">
                                                        <div className="flex flex-col gap-0.5 min-w-0">
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <p className="font-semibold text-foreground truncate">{getMonthName(s.month) || s.month} {s.year}</p>
                                                                {isVoided && (
                                                                    <Badge variant="outline" className="border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]">
                                                                        Voided
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            <p className="text-xs font-mono text-text-muted truncate">{s.slip_number}</p>
                                                            {isVoided && s.cancel_reason && (
                                                                <p className="text-xs text-[var(--danger-text)] truncate">{s.cancel_reason}</p>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center justify-between sm:justify-end gap-3 flex-wrap w-full sm:w-auto">
                                                            <div className="text-left sm:text-right flex flex-col gap-0.5">
                                                                <p className={`font-semibold tabular-nums ${isVoided ? "line-through text-text-muted" : "text-foreground"}`}>{formatTaka(s.net_salary || 0)}</p>
                                                                <p className="text-xs text-text-muted tabular-nums">{s.payment_date ? formatDhakaDate(s.payment_date) : "—"}</p>
                                                            </div>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-8 gap-1.5"
                                                                onClick={() => void reprintSalarySlipDocument(s, staff)}
                                                            >
                                                                <Printer className="h-3.5 w-3.5" />
                                                                Reprint Payslip
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    );
                                                })
                                            )}
                                        </CardContent>
                                    </Card>
                                </TabsContent>

                                <TabsContent value="actions" className="space-y-4 min-w-0">
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">Update Profile</CardTitle></CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div className="space-y-1.5 min-w-0"><Label>Name</Label><Input value={actionForm.name} onChange={(e) => setActionForm((p) => ({ ...p, name: e.target.value }))} /></div>
                                                <div className="space-y-1.5 min-w-0"><Label>Phone</Label><Input value={actionForm.phone} onChange={(e) => setActionForm((p) => ({ ...p, phone: e.target.value }))} /></div>
                                                <div className="space-y-1.5 min-w-0"><Label>Email</Label><Input value={actionForm.email} onChange={(e) => setActionForm((p) => ({ ...p, email: e.target.value }))} /></div>
                                                <div className="space-y-1.5 min-w-0"><Label>Designation</Label><Input value={actionForm.designation} onChange={(e) => setActionForm((p) => ({ ...p, designation: e.target.value }))} /></div>
                                            </div>

                                            {/* Structured Address Picker */}
                                            <AddressPicker
                                                value={actionForm.address}
                                                onChange={(formatted) => setActionForm((p) => ({ ...p, address: formatted }))}
                                                idPrefix="staff-profile-edit"
                                                label="Staff Address"
                                            />

                                            <div className="pt-1">
                                                <Button onClick={handleSaveInline} disabled={saving}>{saving ? "Saving..." : "Save Changes"}</Button>
                                            </div>
                                        </CardContent>
                                    </Card>
                                    <Card className="min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm">System Access</CardTitle></CardHeader>
                                        <CardContent className="flex flex-wrap gap-2">
                                            <Button variant="outline" asChild>
                                                <Link href="/settings/users">
                                                    <Shield className="h-4 w-4 mr-2" strokeWidth={1.6} />Manage Access Controls
                                                </Link>
                                            </Button>
                                        </CardContent>
                                    </Card>
                                    <Card className="border-[var(--danger-border)] bg-card min-w-0 overflow-hidden">
                                        <CardHeader><CardTitle className="text-sm text-[var(--danger-text)]">Danger Zone</CardTitle></CardHeader>
                                        <CardContent className="flex flex-wrap gap-2">
                                            <Button variant="destructive" onClick={() => onRequestDelete?.(staff)}>
                                                <Trash2 className="h-4 w-4 mr-2" strokeWidth={1.6} />Delete Staff
                                            </Button>
                                        </CardContent>
                                    </Card>
                                </TabsContent>
                            </Tabs>
                        </>
                    )}
                </DrawerBody>
            </DrawerContent>
        </Drawer>
    );
}
