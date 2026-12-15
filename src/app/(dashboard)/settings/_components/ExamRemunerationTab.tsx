"use client";

import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import type { Class } from "@/lib/database.types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  SURFACE_CARD,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import type { GuestInvigilatorConfig } from "./types";

export interface ExamRemunerationTabProps {
  examDutyRate: string;
  onExamDutyRateChange: (value: string) => void;
  guestInvigilators: GuestInvigilatorConfig[];
  onAddGuestInvigilator: (guest: {
    name: string;
    designation: string;
    phone: string;
    defaultDuties: string;
  }) => Promise<boolean>;
  onRemoveGuestInvigilator: (id: string) => Promise<void>;
  onUpdateGuestDuties: (id: string, duties: number) => void;
  isDutyDirty: boolean;
  savingDutyRate: boolean;
  onSaveDutyRate: () => void;
  onDiscardDuty: () => void;

  classes: Class[];
  classRates: Record<string, string>;
  classRecheckRates: Record<string, string>;
  onClassRateChange: (classId: string, value: string) => void;
  onClassRecheckRateChange: (classId: string, value: string) => void;
  onApplyBatchMainRate: (rate: string) => void;
  onApplyBatchRecheckRate: (rate: string) => void;
  isClassRatesDirty: boolean;
  savingClassRates: boolean;
  onSaveClassRates: () => void;
  onDiscardClassRates: () => void;

  includeOralInBill: boolean;
  onToggleOralInBill: (checked: boolean) => void;
  oralSubjectNames: string[];
  allUniqueSubjectNames: string[];
  onToggleOralSubject: (subjectName: string) => void;
  onAutoDetectOralSubjects: () => void;
  onClearOralSubjects: () => void;
}

export function ExamRemunerationTab({
  examDutyRate,
  onExamDutyRateChange,
  guestInvigilators,
  onAddGuestInvigilator,
  onRemoveGuestInvigilator,
  onUpdateGuestDuties,
  isDutyDirty,
  savingDutyRate,
  onSaveDutyRate,
  onDiscardDuty,
  classes,
  classRates,
  classRecheckRates,
  onClassRateChange,
  onClassRecheckRateChange,
  onApplyBatchMainRate,
  onApplyBatchRecheckRate,
  isClassRatesDirty,
  savingClassRates,
  onSaveClassRates,
  onDiscardClassRates,
  includeOralInBill,
  onToggleOralInBill,
  oralSubjectNames,
  allUniqueSubjectNames,
  onToggleOralSubject,
  onAutoDetectOralSubjects,
  onClearOralSubjects,
}: ExamRemunerationTabProps) {
  const [newGuestName, setNewGuestName] = useState("");
  const [newGuestDesignation, setNewGuestDesignation] = useState("Guest Invigilator");
  const [newGuestPhone, setNewGuestPhone] = useState("");
  const [newGuestDuties, setNewGuestDuties] = useState("1");
  const [addingGuest, setAddingGuest] = useState(false);
  const [removingGuestId, setRemovingGuestId] = useState<string | null>(null);

  const [batchMainRate, setBatchMainRate] = useState("");
  const [batchRecheckRate, setBatchRecheckRate] = useState("");
  const [oralSearchQuery, setOralSearchQuery] = useState("");

  const filteredOralSubjects = useMemo(() => {
    const q = oralSearchQuery.trim().toLowerCase();
    if (!q) return allUniqueSubjectNames;
    return allUniqueSubjectNames.filter((name) => name.toLowerCase().includes(q));
  }, [allUniqueSubjectNames, oralSearchQuery]);

  const handleAddGuestSubmit = async () => {
    if (!newGuestName.trim() || addingGuest || savingDutyRate) return;
    setAddingGuest(true);
    try {
      const ok = await onAddGuestInvigilator({
        name: newGuestName,
        designation: newGuestDesignation,
        phone: newGuestPhone,
        defaultDuties: newGuestDuties,
      });
      if (ok) {
        setNewGuestName("");
        setNewGuestDesignation("Guest Invigilator");
        setNewGuestPhone("");
        setNewGuestDuties("1");
      }
    } finally {
      setAddingGuest(false);
    }
  };

  const handleRemoveGuestClick = async (id: string) => {
    if (removingGuestId || savingDutyRate) return;
    setRemovingGuestId(id);
    try {
      await onRemoveGuestInvigilator(id);
    } finally {
      setRemovingGuestId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Invigilation duty and guest roster */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={SURFACE_SECTION_TITLE}>
              Invigilation duty and guest roster
            </h2>
            <p className="text-[13.5px] text-text-secondary mt-1">
              Standard per-duty allowance and external teachers listed on duty rosters and remuneration slips.
            </p>
          </div>
          <Badge variant="neutral" className="tabular-nums">
            {guestInvigilators.length}{" "}
            {guestInvigilators.length === 1 ? "guest" : "guests"}
          </Badge>
        </div>

        {/* Standard rate row */}
        <div className="px-5 sm:px-6 py-5 border-b border-border grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
          <div className="space-y-1">
            <Label
              htmlFor="exam-duty-rate"
              className="text-[14px] font-semibold text-foreground"
            >
              Standard rate per duty
            </Label>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              Multiplies by teacher duty counts on the Total Duty List and payment vouchers.
            </p>
          </div>
          <div className="relative w-full md:max-w-xs">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-text-muted">
              BDT
            </span>
            <Input
              id="exam-duty-rate"
              type="number"
              min="0"
              step="1"
              value={examDutyRate}
              onChange={(e) => onExamDutyRateChange(e.target.value)}
              placeholder="0"
              className="pl-12 text-right font-semibold tabular-nums"
            />
          </div>
        </div>

        {/* Guest invigilators form & table */}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-[14px] font-semibold text-foreground">
              Guest and external invigilators
            </h3>
            <p className="text-[13px] text-text-secondary">
              Add external teachers here; additions and removals save immediately.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddGuestSubmit();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_96px_auto] gap-3 items-end"
          >
            <div className="space-y-1.5">
              <Label
                htmlFor="guest-name"
                className="text-[13px] font-semibold text-text-secondary"
              >
                Teacher name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="guest-name"
                value={newGuestName}
                onChange={(e) => setNewGuestName(e.target.value)}
                placeholder="Full name"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="guest-designation"
                className="text-[13px] font-semibold text-text-secondary"
              >
                Designation
              </Label>
              <Input
                id="guest-designation"
                value={newGuestDesignation}
                onChange={(e) => setNewGuestDesignation(e.target.value)}
                placeholder="Guest Invigilator"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="guest-phone"
                className="text-[13px] font-semibold text-text-secondary"
              >
                Contact phone
              </Label>
              <Input
                id="guest-phone"
                type="tel"
                value={newGuestPhone}
                onChange={(e) => setNewGuestPhone(e.target.value)}
                placeholder="11-digit mobile number"
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="guest-duties"
                className="text-[13px] font-semibold text-text-secondary"
              >
                Duties
              </Label>
              <Input
                id="guest-duties"
                type="number"
                min="1"
                value={newGuestDuties}
                onChange={(e) => setNewGuestDuties(e.target.value)}
                placeholder="1"
                className="text-center font-semibold tabular-nums"
              />
            </div>

            <Button
              type="submit"
              variant="outline"
              disabled={!newGuestName.trim() || addingGuest || savingDutyRate}
              className="h-11 sm:h-9.5 w-full sm:col-span-2 lg:col-span-1 lg:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5 font-semibold"
            >
              <Plus className="size-4" />
              {addingGuest ? "Adding..." : "Add guest"}
            </Button>
          </form>

          {/* Desktop & tablet guest table */}
          <div className="hidden sm:block rounded-xl border border-border overflow-hidden">
            <Table variant="plain" density="compact">
              <TableHeader>
                <TableRow>
                  <TableHead>Teacher</TableHead>
                  <TableHead>Designation</TableHead>
                  <TableHead>Contact phone</TableHead>
                  <TableHead className="text-center w-32">
                    Default duties
                  </TableHead>
                  <TableHead className="text-right w-20">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {guestInvigilators.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell
                      className="font-medium text-foreground max-w-[200px] truncate"
                      title={g.name}
                    >
                      {g.name}
                    </TableCell>
                    <TableCell
                      className="text-text-secondary max-w-[200px] truncate"
                      title={g.designation || "Guest Invigilator"}
                    >
                      {g.designation || "Guest Invigilator"}
                    </TableCell>
                    <TableCell className="text-text-secondary tabular-nums">
                      {g.phone || "—"}
                    </TableCell>
                    <TableCell className="text-center">
                      <Input
                        type="number"
                        min="0"
                        aria-label={`Default duties for ${g.name}`}
                        value={g.default_duties ?? 1}
                        onChange={(e) =>
                          onUpdateGuestDuties(
                            g.id,
                            Number.parseInt(e.target.value, 10) || 0
                          )
                        }
                        inputSize="sm"
                        className="w-20 mx-auto text-center font-semibold tabular-nums"
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={removingGuestId === g.id || savingDutyRate}
                        aria-label={`Remove ${g.name}`}
                        title={`Remove ${g.name}`}
                        onClick={() => void handleRemoveGuestClick(g.id)}
                        className="size-11 sm:size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {guestInvigilators.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-6 text-center text-[13.5px] text-text-muted whitespace-normal"
                    >
                      No guest invigilators added. Use the row above to include external teachers on exam duty rosters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {/* Mobile stacked guest list */}
          <div className="sm:hidden rounded-xl border border-border divide-y divide-border overflow-hidden">
            {guestInvigilators.map((g) => (
              <div key={g.id} className="p-4 space-y-2.5 bg-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[14px] font-semibold text-foreground break-words">
                      {g.name}
                    </p>
                    <p className="text-[13px] text-text-secondary break-words">
                      {g.designation || "Guest Invigilator"}
                    </p>
                    {g.phone && (
                      <p className="text-[13px] text-text-muted tabular-nums">
                        {g.phone}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={removingGuestId === g.id || savingDutyRate}
                    aria-label={`Remove ${g.name}`}
                    title={`Remove ${g.name}`}
                    onClick={() => void handleRemoveGuestClick(g.id)}
                    className="size-11 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
                  <Label
                    htmlFor={`mobile-guest-duties-${g.id}`}
                    className="text-[13px] font-semibold text-text-secondary"
                  >
                    Default duties
                  </Label>
                  <Input
                    id={`mobile-guest-duties-${g.id}`}
                    type="number"
                    min="0"
                    value={g.default_duties ?? 1}
                    onChange={(e) =>
                      onUpdateGuestDuties(
                        g.id,
                        Number.parseInt(e.target.value, 10) || 0
                      )
                    }
                    className="w-24 text-center font-semibold tabular-nums"
                  />
                </div>
              </div>
            ))}
            {guestInvigilators.length === 0 && (
              <p className="p-5 text-center text-[13.5px] text-text-muted">
                No guest invigilators added. Use the form above to include external teachers on exam duty rosters.
              </p>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13.5px]">
            {isDutyDirty ? (
              <>
                <span className="size-2 rounded-full bg-primary shrink-0" />
                <span className="font-medium text-foreground">
                  Unsaved changes in duty rate or default counts
                </span>
              </>
            ) : (
              <>
                <CheckCircle2
                  className="size-4 text-[var(--success)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-text-secondary">
                  Duty remuneration settings saved
                </span>
              </>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            {isDutyDirty && (
              <Button
                type="button"
                variant="outline"
                onClick={onDiscardDuty}
                disabled={savingDutyRate}
                className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
              >
                <RotateCcw className="size-4" />
                Discard
              </Button>
            )}
            <Button
              type="button"
              onClick={onSaveDutyRate}
              disabled={!isDutyDirty || savingDutyRate}
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-4" />
              {savingDutyRate ? "Saving..." : "Save duty settings"}
            </Button>
          </div>
        </div>
      </section>

      {/* Section 2: Class script evaluation rates */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
          <h2 className={SURFACE_SECTION_TITLE}>
            Class script evaluation rates
          </h2>
          <p className="text-[13.5px] text-text-secondary mt-1">
            Per-script remuneration paid to examiners and recheckers by class.
          </p>
        </div>

        {/* Batch uniform rate applicator */}
        <div className="px-5 sm:px-6 py-4 border-b border-border flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <p className="text-[13.5px] font-semibold text-foreground">
              Apply uniform rate to all classes
            </p>
            <p className="text-[13px] text-text-muted">
              Fill every class row at once, then fine-tune individual classes below.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-28">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-text-muted">
                  BDT
                </span>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label="Uniform main checking rate"
                  placeholder="Main"
                  value={batchMainRate}
                  onChange={(e) => setBatchMainRate(e.target.value)}
                  inputSize="sm"
                  className="pl-11 text-right font-semibold tabular-nums"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onApplyBatchMainRate(batchMainRate)}
                className="h-11 sm:h-8.5 min-w-[126px] sm:min-w-0 justify-center px-3 rounded-lg border-border-strong bg-card shrink-0"
              >
                Set all main
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-28">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-[var(--link)]">
                  BDT
                </span>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label="Uniform recheck rate"
                  placeholder="Recheck"
                  value={batchRecheckRate}
                  onChange={(e) => setBatchRecheckRate(e.target.value)}
                  inputSize="sm"
                  className="pl-11 text-right font-semibold text-[var(--link)] tabular-nums"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onApplyBatchRecheckRate(batchRecheckRate)}
                className="h-11 sm:h-8.5 min-w-[126px] sm:min-w-0 justify-center px-3 rounded-lg border-border-strong bg-card shrink-0"
              >
                Set all recheck
              </Button>
            </div>
          </div>
        </div>

        {classes.length === 0 ? (
          <div className="p-6 text-center text-[13.5px] text-text-muted">
            No classes found. Create classes in Classes &amp; Sections to configure script rates.
          </div>
        ) : (
          <>
            {/* Desktop & tablet matrix */}
            <div className="hidden sm:block">
              <Table variant="plain" density="compact">
                <TableHeader>
                  <TableRow>
                    <TableHead>Class</TableHead>
                    <TableHead className="w-48">Main checking (BDT)</TableHead>
                    <TableHead className="w-48">Rechecking (BDT)</TableHead>
                    <TableHead className="text-right w-36">
                      Combined (BDT)
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classes.map((cls) => {
                    const mainVal = Math.max(
                      0,
                      Number.parseFloat(classRates[cls.id] ?? "0") || 0
                    );
                    const recheckVal = Math.max(
                      0,
                      Number.parseFloat(classRecheckRates[cls.id] ?? "0") || 0
                    );
                    const combined = mainVal + recheckVal;
                    return (
                      <TableRow key={cls.id}>
                        <TableCell className="font-semibold text-foreground">
                          {cls.name}
                        </TableCell>
                        <TableCell>
                          <div className="relative max-w-[168px]">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-text-muted">
                              BDT
                            </span>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`${cls.name} main checking rate`}
                              value={classRates[cls.id] ?? "0"}
                              onChange={(e) =>
                                onClassRateChange(cls.id, e.target.value)
                              }
                              inputSize="sm"
                              className="pl-11 text-right font-semibold tabular-nums"
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="relative max-w-[168px]">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-[var(--link)]">
                              BDT
                            </span>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`${cls.name} rechecking rate`}
                              value={classRecheckRates[cls.id] ?? "0"}
                              onChange={(e) =>
                                onClassRecheckRateChange(cls.id, e.target.value)
                              }
                              inputSize="sm"
                              className="pl-11 text-right font-semibold text-[var(--link)] tabular-nums"
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-foreground tabular-nums">
                          BDT {combined.toFixed(2).replace(/\.00$/, "")}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile stacked rows */}
            <div className="sm:hidden divide-y divide-border">
              {classes.map((cls) => {
                const mainVal = Math.max(
                  0,
                  Number.parseFloat(classRates[cls.id] ?? "0") || 0
                );
                const recheckVal = Math.max(
                  0,
                  Number.parseFloat(classRecheckRates[cls.id] ?? "0") || 0
                );
                return (
                  <div key={cls.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-foreground">
                        {cls.name}
                      </span>
                      <span className="text-[13px] text-text-secondary tabular-nums">
                        Combined: BDT{" "}
                        {(mainVal + recheckVal).toFixed(2).replace(/\.00$/, "")}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label
                          htmlFor={`mobile-main-${cls.id}`}
                          className="text-[13px] text-text-secondary"
                        >
                          Main checking
                        </Label>
                        <Input
                          id={`mobile-main-${cls.id}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={classRates[cls.id] ?? "0"}
                          onChange={(e) =>
                            onClassRateChange(cls.id, e.target.value)
                          }
                          className="text-right font-semibold tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor={`mobile-recheck-${cls.id}`}
                          className="text-[13px] text-[var(--link)]"
                        >
                          Rechecking
                        </Label>
                        <Input
                          id={`mobile-recheck-${cls.id}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={classRecheckRates[cls.id] ?? "0"}
                          onChange={(e) =>
                            onClassRecheckRateChange(cls.id, e.target.value)
                          }
                          className="text-right font-semibold text-[var(--link)] tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="px-5 sm:px-6 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13.5px]">
            {isClassRatesDirty ? (
              <>
                <span className="size-2 rounded-full bg-primary shrink-0" />
                <span className="font-medium text-foreground">
                  Unsaved changes in class evaluation rates
                </span>
              </>
            ) : (
              <>
                <CheckCircle2
                  className="size-4 text-[var(--success)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-text-secondary">
                  All class evaluation rates saved
                </span>
              </>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            {isClassRatesDirty && (
              <Button
                type="button"
                variant="outline"
                onClick={onDiscardClassRates}
                disabled={savingClassRates}
                className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
              >
                <RotateCcw className="size-4" />
                Discard
              </Button>
            )}
            <Button
              type="button"
              onClick={onSaveClassRates}
              disabled={!isClassRatesDirty || savingClassRates}
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-4" />
              {savingClassRates ? "Saving..." : "Save class rates"}
            </Button>
          </div>
        </div>
      </section>

      {/* Section 3: Oral subjects billing policy */}
      <section className={SURFACE_CARD}>
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={SURFACE_SECTION_TITLE}>
              Oral subjects billing policy
            </h2>
            <p className="text-[13.5px] text-text-secondary mt-1">
              Control whether oral and viva subjects count toward paper checking and recheck bills.
            </p>
          </div>
          <Badge variant={includeOralInBill ? "success" : "neutral"}>
            {includeOralInBill ? "Included in bills" : "Excluded from bills"}
          </Badge>
        </div>

        {/* Toggle row */}
        <div className="px-5 sm:px-6 py-5 border-b border-border flex items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <Label
              htmlFor="oral-in-bill-switch"
              className="text-[14px] font-semibold text-foreground cursor-pointer"
            >
              Include oral subjects in checking and recheck bills
            </Label>
            <p className="text-[13.5px] text-text-secondary leading-relaxed">
              When enabled, designated oral subjects are counted in script remuneration vouchers. When disabled, they are excluded from payable totals.
            </p>
          </div>
          <Switch
            id="oral-in-bill-switch"
            aria-label="Include oral subjects in checking and recheck bills"
            checked={includeOralInBill}
            onCheckedChange={onToggleOralInBill}
          />
        </div>

        {/* Subject selection */}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[14px] font-semibold text-foreground">
                Designated oral subjects
              </h3>
              <Badge variant="neutral" className="tabular-nums">
                {oralSubjectNames.length} selected
              </Badge>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-text-muted" />
                <Input
                  value={oralSearchQuery}
                  onChange={(e) => setOralSearchQuery(e.target.value)}
                  placeholder="Filter subjects..."
                  aria-label="Filter designated oral subjects"
                  inputSize="sm"
                  className="pl-9"
                />
              </div>
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onAutoDetectOralSubjects}
                  className="h-11 sm:h-8.5 w-full sm:w-auto justify-center px-3 rounded-lg border-border-strong bg-card gap-1.5"
                >
                  <Search className="size-3.5 text-[var(--link)]" />
                  Auto-detect
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onClearOralSubjects}
                  disabled={oralSubjectNames.length === 0}
                  className="h-11 sm:h-8.5 w-full sm:w-auto justify-center px-3 rounded-lg text-text-secondary hover:text-destructive"
                >
                  Clear all
                </Button>
              </div>
            </div>
          </div>

          {allUniqueSubjectNames.length === 0 ? (
            <p className="py-4 text-[13.5px] text-text-muted">
              No subjects loaded yet. Add subjects in Academic &gt; Subjects first.
            </p>
          ) : filteredOralSubjects.length === 0 ? (
            <p className="py-4 text-[13.5px] text-text-muted">
              No subjects match &ldquo;{oralSearchQuery.trim()}&rdquo;.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {filteredOralSubjects.map((subjectName) => {
                const isSelected = oralSubjectNames.includes(subjectName);
                return (
                  <button
                    key={subjectName}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onToggleOralSubject(subjectName)}
                    className={cn(
                      "inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                      isSelected
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-foreground border-border-strong hover:border-primary hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]"
                    )}
                  >
                    {isSelected && (
                      <Check className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{subjectName}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
