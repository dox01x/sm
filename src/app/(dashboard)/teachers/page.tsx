"use client";

import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Teacher } from "@/lib/database.types";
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
import { Users, Plus, Search, Pencil, Trash2, Printer, AlertCircle, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "sonner";
import dynamic from "next/dynamic";
import { prefetchTeacherProfile } from "@/lib/teachers/prefetch-profile";
import { printHtml } from "@/lib/print-utils";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { sortByEnglishName } from "@/lib/utils";

const AddressPicker = dynamic(
  () =>
    import("@/components/common/address-picker").then((m) => m.AddressPicker),
  { ssr: false }
);

const TeacherProfileSheet = dynamic(
  () =>
    import("@/components/teachers/teacher-profile-sheet").then(
      (m) => m.TeacherProfileSheet
    ),
  { ssr: false }
);

interface TeacherFormState {
  id: string;
  name: string;
  phone: string;
  email: string;
  subject_specialty: string;
  designation: string;
  address: string;
}

const EMPTY_TEACHER_FORM: TeacherFormState = {
  id: "",
  name: "",
  phone: "",
  email: "",
  subject_specialty: "",
  designation: "",
  address: "",
};

export default function TeachersPage() {
  const supabase = useMemo(() => createClient(), []);

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [teacherDialogOpen, setTeacherDialogOpen] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: "", description: "", onConfirm: () => {} });

  const [teacherForm, setTeacherForm] =
    useState<TeacherFormState>(EMPTY_TEACHER_FORM);
  const [formErrors, setFormErrors] = useState<{
    name?: string;
    email?: string;
    phone?: string;
  }>({});
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  const loadData = useCallback(async () => {
    setLoadError(null);
    const { data, error } = await supabase
      .from("teachers")
      .select(
        "id,name,phone,email,subject_specialty,designation,address,proxy_count,created_at"
      )
      .order("name");
    if (error) {
      const msg = error.message || "Failed to load teachers.";
      setLoadError(msg);
      toast.error(msg);
    } else {
      setTeachers(sortByEnglishName((data as Teacher[] | null) ?? []));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return teachers.filter(
      (t) =>
        (t.name || "").toLowerCase().includes(q) ||
        (t.phone || "").includes(searchQuery) ||
        (t.designation || "").toLowerCase().includes(q) ||
        (t.subject_specialty || "").toLowerCase().includes(q)
    );
  }, [teachers, searchQuery]);

  const openEditTeacher = useCallback((t: Teacher) => {
    setFormErrors({});
    setTeacherForm({
      id: t.id,
      name: t.name || "",
      phone: t.phone || "",
      email: t.email || "",
      subject_specialty: t.subject_specialty || "",
      designation: t.designation || "",
      address: t.address ?? "",
    });
    setTeacherDialogOpen(true);
  }, []);

  const handleSaveTeacher = async () => {
    const errors: { name?: string; email?: string; phone?: string } = {};
    const trimmedName = teacherForm.name.trim();
    const trimmedPhone = teacherForm.phone.trim();
    const trimmedEmail = teacherForm.email.trim();

    if (!trimmedName) {
      errors.name = "Teacher name is required.";
    }
    if (trimmedPhone && !/^[+\d\s\-().]{7,20}$/.test(trimmedPhone)) {
      errors.phone = "Enter a valid phone number.";
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = "Enter a valid email address.";
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      if (errors.name) {
        nameInputRef.current?.focus();
      } else if (errors.phone) {
        phoneInputRef.current?.focus();
      } else if (errors.email) {
        emailInputRef.current?.focus();
      }
      return;
    }

    setFormErrors({});
    setSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        phone: trimmedPhone,
        email: trimmedEmail,
        subject_specialty: teacherForm.subject_specialty.trim(),
        designation: teacherForm.designation.trim(),
        address: teacherForm.address,
      };
      if (teacherForm.id) {
        const { error } = await supabase
          .from("teachers")
          .update(payload)
          .eq("id", teacherForm.id);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Teacher updated");
      } else {
        const { error } = await supabase.from("teachers").insert(payload);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Teacher added");
      }
      setTeacherDialogOpen(false);
      void loadData();
    } catch {
      toast.error("Failed to save teacher");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTeacher = async (id: string) => {
    const { error } = await supabase.from("teachers").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Teacher deleted");
    void loadData();
  };

  const requestDeleteTeacher = (t: Teacher) => {
    setConfirmState({
      open: true,
      title: `Delete ${t.name}?`,
      description:
        "Are you sure you want to delete this teacher? This action cannot be undone.",
      onConfirm: () => handleDeleteTeacher(t.id),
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
        icon={Users}
        title={ROUTE_TERMINOLOGY["/teachers"].title}
        actions={
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="w-full sm:w-auto min-w-0 px-2.5 sm:px-3"
              disabled={filteredTeachers.length === 0}
              onClick={() => {
                void (async () => {
                  try {
                    const [school, { generateBulkStaffIdCardsHtml }] = await Promise.all([
                      getCachedSchoolInfo(),
                      import("@/lib/print-document-builder"),
                    ]);
                    const html = generateBulkStaffIdCardsHtml(
                      filteredTeachers.map((t) => ({
                        id: t.id,
                        name: t.name,
                        roleType: "teacher",
                        designation: t.designation || "Assistant Teacher",
                        subjectSpecialty: t.subject_specialty || undefined,
                        phone: t.phone || undefined,
                        email: t.email || undefined,
                        address: t.address || undefined,
                      })),
                      school
                    );
                    if (html) {
                      printHtml(html, {
                        title: `Faculty ID Cards (${filteredTeachers.length})`,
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
              size="sm"
              className="w-full sm:w-auto min-w-0 px-2.5 sm:px-3"
              onClick={() => {
                setFormErrors({});
                setTeacherForm(EMPTY_TEACHER_FORM);
                setTeacherDialogOpen(true);
              }}
            >
              <Plus size={15} strokeWidth={1.75} className="mr-1" /> Add Teacher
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
            type="search"
            aria-label="Search teachers"
            placeholder="Search teachers..."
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
            <span>Failed to load teachers: {loadError}</span>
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

      {loadError && teachers.length === 0 ? null : filteredTeachers.length === 0 ? (
        <Card className="border-dashed border-border bg-transparent">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Users
              size={48}
              strokeWidth={1.2}
              className="text-muted-foreground/40 mb-4"
            />
            <h2 className="font-semibold text-lg mb-1">No Teachers Found</h2>
            <p className="text-sm text-muted-foreground max-w-sm">
              {searchQuery
                ? "Try adjusting your search query."
                : 'Click "Add Teacher" to register a faculty member.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card className="border border-border overflow-hidden min-w-0">
          <CardHeader className="py-3 px-4 border-b border-border">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <Users
                size={16}
                strokeWidth={1.5}
                className="text-muted-foreground"
              />
              Teacher List ({filteredTeachers.length})
            </CardTitle>
          </CardHeader>

          <CardContent className="p-0 min-w-0">
            {/* Mobile Item Cards (< 768px) — matches Student mobile row pattern */}
            <div className="md:hidden divide-y divide-border min-w-0">
              {filteredTeachers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onMouseEnter={() => prefetchTeacherProfile(t.id)}
                  onClick={() => {
                    setSelectedTeacherId(t.id);
                    setProfileDialogOpen(true);
                  }}
                  className="group w-full text-left flex items-center gap-3 p-4 min-h-[72px] hover:bg-[var(--surface-hover)] cursor-pointer active:bg-[var(--primary-tint)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <div className="h-10 w-10 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-sm shrink-0 transition-colors duration-150">
                    {(t.name || "T").charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-base text-foreground group-hover:text-primary transition-colors truncate">
                      {t.name}
                    </p>
                    <p className="text-sm text-muted-foreground truncate">
                      {[t.designation || "Teacher", t.phone].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0 max-w-[110px] truncate">
                    {t.subject_specialty || "Faculty"}
                  </span>
                </button>
              ))}
            </div>

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block">
              <Table containerClassName="border-0 rounded-none bg-transparent">
                <TableHeader>
                  <TableRow>
                    <TableHead>Teacher Name</TableHead>
                    <TableHead>Designation</TableHead>
                    <TableHead>Subject Specialty</TableHead>
                    <TableHead>Phone Number</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTeachers.map((t) => (
                    <TableRow
                      key={t.id}
                      className="h-[50px] hover:bg-[var(--surface-hover)] transition-colors duration-150 group border-b border-border"
                      onMouseEnter={() => prefetchTeacherProfile(t.id)}
                    >
                      <TableCell className="relative before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary before:opacity-0 group-hover:before:opacity-100 before:transition-opacity">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTeacherId(t.id);
                            setProfileDialogOpen(true);
                          }}
                          className="flex items-center gap-2.5 text-left w-full min-w-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="h-7 w-7 rounded-md bg-[var(--primary-tint)] text-primary border border-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary flex items-center justify-center font-semibold text-xs shrink-0 transition-colors duration-150">
                            {(t.name || "T").charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold text-sm text-foreground truncate group-hover:text-primary transition-colors">
                            {t.name}
                          </span>
                        </button>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {t.designation || "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {t.subject_specialty || "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground tabular-nums text-xs">
                        {t.phone || "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {t.email || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => openEditTeacher(t)}
                            aria-label={`Edit ${t.name}`}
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
                            onClick={() => requestDeleteTeacher(t)}
                            aria-label={`Delete ${t.name}`}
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

      {/* Teacher Dialog */}
      <Dialog
        open={teacherDialogOpen}
        onOpenChange={(open) => {
          setTeacherDialogOpen(open);
          if (!open) setFormErrors({});
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl max-h-[92vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl font-semibold">
              {teacherForm.id ? "Edit" : "Add"} Teacher
            </DialogTitle>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveTeacher();
            }}
            className="grid gap-4 py-2 min-w-0"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="teacher-name">Name *</Label>
                <Input
                  ref={nameInputRef}
                  id="teacher-name"
                  name="name"
                  required
                  aria-invalid={Boolean(formErrors.name)}
                  aria-describedby={formErrors.name ? "teacher-name-error" : undefined}
                  value={teacherForm.name}
                  onChange={(e) => {
                    setTeacherForm((p) => ({ ...p, name: e.target.value }));
                    if (formErrors.name) {
                      setFormErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  placeholder="Teacher name"
                />
                {formErrors.name && (
                  <p id="teacher-name-error" role="alert" className="text-xs text-[var(--danger-text)]">
                    {formErrors.name}
                  </p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="teacher-designation">Designation</Label>
                <Input
                  id="teacher-designation"
                  name="designation"
                  value={teacherForm.designation}
                  onChange={(e) =>
                    setTeacherForm((p) => ({
                      ...p,
                      designation: e.target.value,
                    }))
                  }
                  placeholder="e.g. Senior Teacher"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="teacher-specialty">Subject Specialty</Label>
                <Input
                  id="teacher-specialty"
                  name="subject_specialty"
                  value={teacherForm.subject_specialty}
                  onChange={(e) =>
                    setTeacherForm((p) => ({
                      ...p,
                      subject_specialty: e.target.value,
                    }))
                  }
                  placeholder="e.g. Mathematics"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="teacher-phone">Phone</Label>
                <Input
                  ref={phoneInputRef}
                  id="teacher-phone"
                  name="phone"
                  type="tel"
                  aria-invalid={Boolean(formErrors.phone)}
                  aria-describedby={formErrors.phone ? "teacher-phone-error" : undefined}
                  value={teacherForm.phone}
                  onChange={(e) => {
                    setTeacherForm((p) => ({ ...p, phone: e.target.value }));
                    if (formErrors.phone) {
                      setFormErrors((prev) => ({ ...prev, phone: undefined }));
                    }
                  }}
                  placeholder="Enter 11-digit mobile number"
                />
                {formErrors.phone && (
                  <p id="teacher-phone-error" role="alert" className="text-xs text-[var(--danger-text)]">
                    {formErrors.phone}
                  </p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="teacher-email">Email</Label>
                <Input
                  ref={emailInputRef}
                  id="teacher-email"
                  name="email"
                  type="email"
                  aria-invalid={Boolean(formErrors.email)}
                  aria-describedby={formErrors.email ? "teacher-email-error" : undefined}
                  value={teacherForm.email}
                  onChange={(e) => {
                    setTeacherForm((p) => ({ ...p, email: e.target.value }));
                    if (formErrors.email) {
                      setFormErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="Enter teacher email address"
                />
                {formErrors.email && (
                  <p id="teacher-email-error" role="alert" className="text-xs text-[var(--danger-text)]">
                    {formErrors.email}
                  </p>
                )}
              </div>
            </div>

            <AddressPicker
              value={teacherForm.address}
              onChange={(formatted) =>
                setTeacherForm((p) => ({ ...p, address: formatted }))
              }
              idPrefix="teacher-reg"
              label="Teacher Address"
            />

            <div className="flex justify-end gap-2 mt-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTeacherDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Saving..." : teacherForm.id ? "Update" : "Save"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <TeacherProfileSheet
        open={profileDialogOpen}
        onOpenChange={setProfileDialogOpen}
        teacherId={selectedTeacherId}
        onTeacherUpdated={loadData}
        onRequestEdit={(t) => openEditTeacher(t)}
        onRequestDelete={(t) => requestDeleteTeacher(t)}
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
