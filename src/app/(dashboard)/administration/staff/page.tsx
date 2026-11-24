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
import { toast } from "sonner";
import {
  Briefcase,
  Plus,
  Search,
  Pencil,
  Trash2,
  Phone,
  Mail,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { AddressPicker } from "@/components/common/address-picker";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import dynamic from "next/dynamic";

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

  const [staffDialogOpen, setStaffDialogOpen] = useState(false);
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
    const { data } = await supabase
      .from("staffs")
      .select("id,name,phone,email,designation,address,created_at")
      .order("name");
    setStaffList((data as Staff[] | null) ?? []);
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
    if (!staffForm.name.trim()) {
      toast.error("Staff name is required");
      return;
    }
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
      onConfirm: () => {
        void handleDeleteStaff(s.id);
      },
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
    <div className="space-y-6">
      <PageHeader
        icon={Briefcase}
        title="Administrative Staff"
      />

      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            size={16}
            strokeWidth={1.75}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <Input
            type="search"
            aria-label="Search staff"
            placeholder="Search staff..."
            className="pl-9 h-11 sm:h-10 text-sm"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <Button
          className="w-full sm:w-auto min-h-[44px]"
          onClick={() => {
            setStaffForm(EMPTY_STAFF_FORM);
            setStaffDialogOpen(true);
          }}
        >
          <Plus size={16} strokeWidth={1.75} className="mr-1" /> Add Staff
        </Button>
      </div>

      {filteredStaff.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title={searchQuery ? "No Matching Staff" : "No Staff Added"}
          description={
            searchQuery
              ? "Try adjusting your search query."
              : "Register an administrative staff member to manage school operations."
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
        <Card className="rounded-lg border border-border overflow-hidden">
          <CardHeader className="py-3 px-4 border-b border-border/60">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <Briefcase
                size={16}
                strokeWidth={1.5}
                className="text-muted-foreground"
              />
              Staff List ({filteredStaff.length})
            </CardTitle>
          </CardHeader>

          <CardContent className="p-0">
            {/* Mobile Stacked Card Layout (< 768px) */}
            <div className="md:hidden divide-y divide-border">
              {filteredStaff.map((s) => (
                <div key={s.id} className="p-4 space-y-3 bg-card">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaffId(s.id);
                      setProfileDialogOpen(true);
                    }}
                    className="w-full text-left flex items-start gap-3 cursor-pointer"
                  >
                    <div className="size-10 rounded-[var(--r-md)] bg-[var(--primary-tint)] text-primary border border-primary/20 flex items-center justify-center font-semibold text-sm shrink-0">
                      {(s.name || "S").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-foreground truncate">
                        {s.name}
                      </p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {s.designation || "Administrative Staff"}
                      </p>
                    </div>
                  </button>

                  {(s.phone || s.email) && (
                    <div className="grid grid-cols-1 gap-1.5 text-xs text-muted-foreground pl-[52px]">
                      {s.phone && (
                        <div className="flex items-center gap-2 tabular-nums">
                          <Phone className="size-3.5 shrink-0 text-text-muted" />
                          <span className="truncate">{s.phone}</span>
                        </div>
                      )}
                      {s.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="size-3.5 shrink-0 text-text-muted" />
                          <span className="truncate">{s.email}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-[44px] w-full text-xs gap-1.5"
                      onClick={() => openEditStaff(s)}
                      aria-label={`Edit ${s.name}`}
                    >
                      <Pencil className="size-3.5" strokeWidth={1.75} />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-[44px] w-full text-xs gap-1.5 text-destructive border-[var(--danger-border)] hover:bg-[var(--danger-bg)] hover:text-destructive"
                      onClick={() => requestDeleteStaff(s)}
                      aria-label={`Delete ${s.name}`}
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.75} />
                      Delete
                    </Button>
                  </div>
                </div>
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
                      className="h-[50px] cursor-pointer hover:bg-[var(--surface-hover)] transition-colors duration-150 group border-b border-border"
                    >
                      <TableCell
                        className="relative cursor-pointer before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary before:opacity-0 group-hover:before:opacity-100 before:transition-opacity"
                        onClick={() => {
                          setSelectedStaffId(s.id);
                          setProfileDialogOpen(true);
                        }}
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="h-7 w-7 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-xs shrink-0 transition-colors duration-150">
                            {(s.name || "S").charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                            {s.name}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell
                        className="text-muted-foreground text-xs cursor-pointer"
                        onClick={() => {
                          setSelectedStaffId(s.id);
                          setProfileDialogOpen(true);
                        }}
                      >
                        {s.designation || "—"}
                      </TableCell>
                      <TableCell
                        className="text-muted-foreground tabular-nums text-xs cursor-pointer"
                        onClick={() => {
                          setSelectedStaffId(s.id);
                          setProfileDialogOpen(true);
                        }}
                      >
                        {s.phone || "—"}
                      </TableCell>
                      <TableCell
                        className="text-muted-foreground text-xs cursor-pointer"
                        onClick={() => {
                          setSelectedStaffId(s.id);
                          setProfileDialogOpen(true);
                        }}
                      >
                        {s.email || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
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
      <Dialog open={staffDialogOpen} onOpenChange={setStaffDialogOpen}>
        <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl font-bold">
              {staffForm.id ? "Edit" : "Add"} Staff
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Name *</Label>
                <Input
                  value={staffForm.name}
                  onChange={(e) =>
                    setStaffForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="Staff member name"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Designation / Role</Label>
                <Input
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
                <Label>Phone</Label>
                <Input
                  value={staffForm.phone}
                  onChange={(e) =>
                    setStaffForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder="01XXXXXXXXX"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Email</Label>
                <Input
                  value={staffForm.email}
                  onChange={(e) =>
                    setStaffForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="email@example.com"
                />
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

            <Button
              onClick={handleSaveStaff}
              disabled={submitting}
              className="mt-2"
            >
              {submitting ? "Saving..." : staffForm.id ? "Update" : "Save"}
            </Button>
          </div>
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
        onConfirm={confirmState.onConfirm}
      />
    </div>
  );
}
