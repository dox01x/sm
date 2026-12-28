"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Staff } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import { toast } from "sonner";
import {
  Briefcase,
  Plus,
  Search,
  Pencil,
  Trash2,
  Printer,
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import dynamic from "next/dynamic";
import { printHtml } from "@/lib/print-utils";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";

const AddressPicker = dynamic(
  () =>
    import("@/components/common/address-picker").then((m) => m.AddressPicker),
  { ssr: false }
);

const StaffProfileSheet = dynamic(
  () =>
    import("@/components/staff/staff-profile-sheet").then(
      (m) => m.StaffProfileSheet
    ),
  { ssr: false }
);

interface StaffFormState {
  id: string;
  name: string;
  phone: string;
  email: string;
  designation: string;
  address: string;
}

const EMPTY_STAFF_FORM: StaffFormState = {
  id: "",
  name: "",
  phone: "",
  email: "",
  designation: "",
  address: "",
};

export default function StaffPage() {
  const supabase = useMemo(() => createClient(), []);

  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [staffDialogOpen, setStaffDialogOpen] = useState(false);
  const [formErrors, setFormErrors] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: "", description: "", onConfirm: () => {} });

  const [staffForm, setStaffForm] = useState<StaffFormState>(EMPTY_STAFF_FORM);

  const loadData = useCallback(async () => {
    setLoadError(null);
    const { data, error } = await supabase
      .from("staffs")
      .select("id,name,phone,email,designation,address,created_at")
      .order("name");
    if (error) {
      const msg = error.message || "Failed to load staff list.";
      setLoadError(msg);
      toast.error(msg);
    } else {
      setStaffList((data as Staff[] | null) ?? []);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredStaff = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return staffList.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.phone || "").includes(searchQuery) ||
        (s.designation || "").toLowerCase().includes(q)
    );
  }, [staffList, searchQuery]);

  const openEditStaff = useCallback((s: Staff) => {
    setFormErrors({});
    setStaffForm({
      id: s.id,
      name: s.name || "",
      phone: s.phone || "",
      email: s.email || "",
      designation: s.designation || "",
      address: s.address ?? "",
    });
    setStaffDialogOpen(true);
  }, []);

  const handleSaveStaff = async () => {
    const nextErrors: { name?: string; phone?: string; email?: string } = {};
    if (!staffForm.name.trim()) {
      nextErrors.name = "Staff name is required.";
    }
    const trimmedPhone = staffForm.phone.trim();
    if (trimmedPhone) {
      const normalized = trimmedPhone.replace(/[\s\-().]/g, "");
      if (!sanitizeInstitutionalPhone(trimmedPhone) || !/^(\+?880|0)1[3-9]\d{8}$/.test(normalized)) {
        nextErrors.phone = "Enter a valid Bangladeshi phone number.";
      }
    }
    const trimmedEmail = staffForm.email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      toast.error("Please correct the highlighted fields.");
      return;
    }
    setFormErrors({});
    setSubmitting(true);
    try {
      const payload = {
        name: staffForm.name,
        phone: staffForm.phone,
        email: staffForm.email,
        designation: staffForm.designation,
        address: staffForm.address,
      };
      if (staffForm.id) {
        const { error } = await supabase
          .from("staffs")
          .update(payload)
          .eq("id", staffForm.id);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Staff updated");
      } else {
        const { error } = await supabase.from("staffs").insert(payload);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Staff added");
      }
      setStaffDialogOpen(false);
      void loadData();
    } catch {
      toast.error("Failed to save staff");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStaff = async (id: string) => {
    const { error } = await supabase.from("staffs").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Staff deleted");
    void loadData();
  };

  const requestDeleteStaff = (s: Staff) => {
    setConfirmState({
      open: true,
      title: `Delete ${s.name}?`,
      description:
        "Are you sure you want to delete this staff member? This action cannot be undone.",
      onConfirm: () => handleDeleteStaff(s.id),
    });
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        icon={Briefcase}
        title="Office Staff"
        actions={
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full sm:w-auto min-w-0 px-2.5 sm:px-3"
              disabled={filteredStaff.length === 0}
              onClick={() => {
                void (async () => {
                  try {
                    const [school, { generateBulkStaffIdCardsHtml }] = await Promise.all([
                      getCachedSchoolInfo(),
                      import("@/lib/print-document-builder"),
                    ]);
                    const html = generateBulkStaffIdCardsHtml(
                      filteredStaff.map((s) => ({
                        id: s.id,
                        name: s.name,
                        roleType: "staff",
                        designation: s.designation || "Office Staff",
                        phone: s.phone || undefined,
                        email: s.email || undefined,
                        address: s.address || undefined,
                      })),
                      school
                    );
                    if (html) {
                      printHtml(html, {
                        title: `Staff ID Cards (${filteredStaff.length})`,
                      });
                    }
                  } catch {
                    toast.error("Failed to prepare ID cards for printing. Please try again.");
                  }
                })();
              }}
            >
              <Printer size={15} strokeWidth={1.75} className="mr-1.5" /> Print ID Cards
            </Button>
            <Button
              type="button"
              size="sm"
              className="w-full sm:w-auto min-w-0 px-2.5 sm:px-3"
              onClick={() => {
                setStaffForm(EMPTY_STAFF_FORM);
                setStaffDialogOpen(true);
              }}
            >
              <Plus size={15} strokeWidth={1.75} className="mr-1" /> Add Staff
            </Button>
          </div>
        }
      />

      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            size={16}
            strokeWidth={1.75}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <Input
            id="staff-search"
            name="staff_search"
            type="search"
            aria-label="Search staff"
            placeholder="Search staff..."
            className="pl-9 text-sm"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>Could not load staff: {loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
            className="shrink-0"
          >
            <RotateCcw size={14} className="mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      {loadError && staffList.length === 0 ? null : filteredStaff.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title={searchQuery ? "No Matching Staff" : "No Staff Added"}
          description={
            searchQuery
              ? "Try adjusting your search query."
              : "Add an office staff member."
          }
          actionLabel={searchQuery ? undefined : "Add Staff"}
          onAction={
            searchQuery
              ? undefined
              : () => {
                  setStaffForm(EMPTY_STAFF_FORM);
                  setStaffDialogOpen(true);
                }
          }
        />
      ) : (
        <Card className="border border-border overflow-hidden min-w-0">
          <CardHeader className="py-3 px-4 border-b border-border">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <Briefcase
                size={16}
                strokeWidth={1.5}
                className="text-muted-foreground"
              />
              Staff List ({filteredStaff.length})
            </CardTitle>
          </CardHeader>

          <CardContent className="p-0 min-w-0">
            {/* Mobile Item Cards (< 768px) — matches Student mobile row pattern */}
            <div className="md:hidden divide-y divide-border min-w-0">
              {filteredStaff.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedStaffId(s.id);
                    setProfileDialogOpen(true);
                  }}
                  className="group w-full text-left flex items-center gap-3 p-4 min-h-[72px] hover:bg-[var(--surface-hover)] cursor-pointer active:bg-[var(--primary-tint)] transition-colors duration-150"
                >
                  <div className="h-10 w-10 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-sm shrink-0 transition-colors duration-150">
                    {(s.name || "S").charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-base text-foreground group-hover:text-primary transition-colors truncate">
                      {s.name}
                    </p>
                    <p className="text-sm text-muted-foreground truncate">
                      {[s.phone, s.email].filter(Boolean).join(" · ") || "Administrative Staff"}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0 max-w-[110px] truncate">
                    {s.designation || "Staff"}
                  </span>
                </button>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block">
              <Table containerClassName="border-0 rounded-none bg-transparent">
                <TableHeader>
                  <TableRow>
                    <TableHead>Staff Name</TableHead>
                    <TableHead>Designation</TableHead>
                    <TableHead>Phone Number</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStaff.map((s) => (
                    <TableRow
                      key={s.id}
                      className="h-[50px] hover:bg-[var(--surface-hover)] transition-colors duration-150 group border-b border-border"
                    >
                      <TableCell className="relative before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary before:opacity-0 group-hover:before:opacity-100 before:transition-opacity">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStaffId(s.id);
                            setProfileDialogOpen(true);
                          }}
                          className="flex items-center gap-2.5 text-left w-full min-w-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="h-7 w-7 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-xs shrink-0 transition-colors duration-150">
                            {(s.name || "S").charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                            {s.name}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {s.designation || "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground tabular-nums text-xs">
                        {s.phone || "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {s.email || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => openEditStaff(s)}
                            aria-label={`Edit ${s.name}`}
                          >
                            <Pencil
                              className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground"
                              strokeWidth={1.75}
                            />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => requestDeleteStaff(s)}
                            aria-label={`Delete ${s.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Staff Dialog */}
      <Dialog
        open={staffDialogOpen}
        onOpenChange={(open) => {
          setStaffDialogOpen(open);
          if (!open) setFormErrors({});
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl max-h-[92vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl font-semibold">
              {staffForm.id ? "Edit" : "Add"} Staff
            </DialogTitle>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveStaff();
            }}
            className="grid gap-4 py-2 min-w-0"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="staff-name">Name *</Label>
                <Input
                  id="staff-name"
                  name="name"
                  value={staffForm.name}
                  aria-invalid={Boolean(formErrors.name)}
                  aria-describedby={formErrors.name ? "staff-name-error" : undefined}
                  className={formErrors.name ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                  onChange={(e) => {
                    if (formErrors.name) setFormErrors((p) => ({ ...p, name: undefined }));
                    setStaffForm((p) => ({ ...p, name: e.target.value }));
                  }}
                  placeholder="Staff member name"
                />
                {formErrors.name && (
                  <p id="staff-name-error" role="alert" className="text-xs text-[var(--danger-text)]">
                    {formErrors.name}
                  </p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="staff-designation">Designation</Label>
                <Input
                  id="staff-designation"
                  name="designation"
                  value={staffForm.designation}
                  onChange={(e) =>
                    setStaffForm((p) => ({
                      ...p,
                      designation: e.target.value,
                    }))
                  }
                  placeholder="e.g. Accountant, Office Assistant"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="staff-phone">Phone</Label>
                <Input
                  id="staff-phone"
                  name="phone"
                  value={staffForm.phone}
                  aria-invalid={Boolean(formErrors.phone)}
                  aria-describedby={formErrors.phone ? "staff-phone-error" : undefined}
                  className={formErrors.phone ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                  onChange={(e) => {
                    if (formErrors.phone) setFormErrors((p) => ({ ...p, phone: undefined }));
                    setStaffForm((p) => ({ ...p, phone: e.target.value }));
                  }}
                  placeholder="Enter 11-digit mobile number"
                />
                {formErrors.phone && (
                  <p id="staff-phone-error" role="alert" className="text-xs text-[var(--danger-text)]">
                    {formErrors.phone}
                  </p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="staff-email">Email</Label>
                <Input
                  id="staff-email"
                  name="email"
                  type="email"
                  value={staffForm.email}
                  aria-invalid={Boolean(formErrors.email)}
                  aria-describedby={formErrors.email ? "staff-email-error" : undefined}
                  className={formErrors.email ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                  onChange={(e) => {
                    if (formErrors.email) setFormErrors((p) => ({ ...p, email: undefined }));
                    setStaffForm((p) => ({ ...p, email: e.target.value }));
                  }}
                  placeholder="Enter staff email address"
                />
                {formErrors.email && (
                  <p id="staff-email-error" role="alert" className="text-xs text-[var(--danger-text)]">
                    {formErrors.email}
                  </p>
                )}
              </div>
            </div>

            <AddressPicker
              value={staffForm.address}
              onChange={(formatted) =>
                setStaffForm((p) => ({ ...p, address: formatted }))
              }
              idPrefix="staff-reg"
              label="Staff Address"
            />

            <div className="flex justify-end gap-2 mt-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStaffDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Saving..." : staffForm.id ? "Update" : "Save"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <StaffProfileSheet
        open={profileDialogOpen}
        onOpenChange={setProfileDialogOpen}
        staffId={selectedStaffId}
        onStaffUpdated={loadData}
        onRequestEdit={(s) => openEditStaff(s)}
        onRequestDelete={(s) => requestDeleteStaff(s)}
      />

      <ConfirmDialog
        open={confirmState.open}
        onOpenChange={(open) => setConfirmState((prev) => ({ ...prev, open }))}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel="Delete"
        variant="destructive"
        loading={submitting}
        onConfirm={async () => {
          if (submitting) return;
          setSubmitting(true);
          try {
            await confirmState.onConfirm();
          } finally {
            setSubmitting(false);
            setConfirmState((prev) => ({ ...prev, open: false }));
          }
        }}
      />
    </div>
  );
}
