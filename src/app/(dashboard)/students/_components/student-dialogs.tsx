"use client";

import { useState, type ChangeEvent } from "react";
import type { Class, Section, Student } from "@/lib/database.types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VercelTabs, type Tab } from "@/components/ui/vercel-tabs";
import { Download, FileSpreadsheet, Printer, Upload } from "lucide-react";

interface TransferStudentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Student | null;
  classes: Class[];
  targetClassId: string;
  onTargetClassChange: (classId: string) => void;
  targetSectionId: string;
  onTargetSectionChange: (sectionId: string) => void;
  targetSections: Section[];
  roll: string;
  onRollChange: (roll: string) => void;
  transferring: boolean;
  onConfirm: () => void;
}

export function TransferStudentDialog({
  open,
  onOpenChange,
  student,
  classes,
  targetClassId,
  onTargetClassChange,
  targetSectionId,
  onTargetSectionChange,
  targetSections,
  roll,
  onRollChange,
  transferring,
  onConfirm,
}: TransferStudentDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[17px] font-semibold">
            Transfer student
          </DialogTitle>
          <DialogDescription className="text-[13.5px]">
            Move this student to another class or section with a new roll
            number.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="rounded-xl border border-border bg-background/70 p-3.5">
            <p className="text-[13px] font-medium text-text-muted">
              Transferring
            </p>
            <p className="font-semibold text-[15px] text-foreground mt-0.5">
              {student?.name}
            </p>
            <p className="text-[13px] text-text-secondary mt-1 tabular-nums">
              Current roll: {student?.roll || "—"}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-target-class" className="font-semibold">
              Target class
            </Label>
            <Select value={targetClassId} onValueChange={onTargetClassChange}>
              <SelectTrigger
                id="transfer-target-class"
                className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-background"
              >
                <SelectValue placeholder="Select class" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-target-section" className="font-semibold">
              Target section
            </Label>
            <Select
              value={targetSectionId}
              onValueChange={onTargetSectionChange}
              disabled={targetSections.length === 0}
            >
              <SelectTrigger
                id="transfer-target-section"
                className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-background"
              >
                <SelectValue placeholder="Select section" />
              </SelectTrigger>
              <SelectContent>
                {targetSections.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="transfer-new-roll" className="font-semibold">
              New roll number
            </Label>
            <Input
              id="transfer-new-roll"
              value={roll}
              onChange={(e) => onRollChange(e.target.value)}
              placeholder="e.g., 01"
              className="h-11 sm:h-10 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button
              type="button"
              variant="outline"
              className="h-11 sm:h-10 rounded-lg border-border-strong"
            >
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={
              transferring ||
              !targetClassId ||
              !targetSectionId ||
              !roll.trim()
            }
            className="h-11 sm:h-10 rounded-lg font-semibold"
          >
            {transferring ? "Transferring..." : "Confirm transfer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface ImportStudentsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetClassName: string;
  targetSectionId: string;
  onTargetSectionChange: (sectionId: string) => void;
  sections: Section[];
  onCsvImport: (e: ChangeEvent<HTMLInputElement>) => void;
  sheetsForm: { sheetId: string; range: string };
  setSheetsForm: React.Dispatch<
    React.SetStateAction<{ sheetId: string; range: string }>
  >;
  sheetsLoading: boolean;
  onGoogleSheetsFetch: () => void;
}

const IMPORT_TABS: Tab[] = [
  {
    id: "csv",
    label: "CSV file",
    icon: <Upload className="size-4" strokeWidth={1.75} />,
  },
  {
    id: "sheets",
    label: "Google Sheets",
    icon: <FileSpreadsheet className="size-4" strokeWidth={1.75} />,
  },
];

export function ImportStudentsDialog({
  open,
  onOpenChange,
  targetClassName,
  targetSectionId,
  onTargetSectionChange,
  sections,
  onCsvImport,
  sheetsForm,
  setSheetsForm,
  sheetsLoading,
  onGoogleSheetsFetch,
}: ImportStudentsDialogProps) {
  const [importTab, setImportTab] = useState<"csv" | "sheets">("csv");
  const targetSectionName =
    sections.find((s) => s.id === targetSectionId)?.name ?? "";

  const handleDownloadSampleCsv = () => {
    const csv = [
      "roll,name,gender,father_name,mother_name,phone,group",
      "01,Abdullah Al Mamun,Male,Md. Kamrul Islam,Fatema Begum,,",
      "02,Ayesha Siddika,Female,Md. Rafiqul Islam,Mst. Salma Khatun,,Science",
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "students_import_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[17px] font-semibold">
            Import students
          </DialogTitle>
          <DialogDescription className="text-[13.5px]">
            Importing into {targetClassName || "selected class"}
            {targetSectionName ? ` · ${targetSectionName}` : ""}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {sections.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="import-target-section" className="font-semibold">
                Target section
              </Label>
              <Select
                value={targetSectionId}
                onValueChange={onTargetSectionChange}
              >
                <SelectTrigger
                  id="import-target-section"
                  className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-background"
                >
                  <SelectValue placeholder="Select section" />
                </SelectTrigger>
                <SelectContent>
                  {sections.map((sec) => (
                    <SelectItem key={sec.id} value={sec.id}>
                      {sec.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <VercelTabs
            tabs={IMPORT_TABS}
            activeTab={importTab}
            onTabChange={(id) => setImportTab(id as "csv" | "sheets")}
          />

          {importTab === "csv" ? (
            <div className="space-y-4 min-h-[210px] flex flex-col justify-between">
              <div className="space-y-2">
                <p className="text-[13.5px] text-text-secondary leading-relaxed">
                  Upload a CSV file with required headers{" "}
                  <span className="font-semibold text-foreground">roll</span> and{" "}
                  <span className="font-semibold text-foreground">name</span>{" "}
                  (optional:{" "}
                  <span className="font-semibold text-foreground">
                    gender, father_name, mother_name, phone, group
                  </span>
                  ).
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadSampleCsv}
                  className="h-9 rounded-lg border-border-strong gap-1.5"
                >
                  <Download className="size-3.5" strokeWidth={1.75} />
                  <span>Download CSV template</span>
                </Button>
              </div>

              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border-strong bg-background/60 p-7 hover:border-[var(--link)] hover:bg-[var(--primary-pale)]/50 dark:hover:bg-[var(--accent)]/40 transition-colors text-center cursor-pointer">
                <Upload
                  className="size-7 text-text-muted mb-2.5"
                  strokeWidth={1.75}
                />
                <span className="font-semibold text-[14.5px] text-foreground">
                  Choose CSV file to upload
                </span>
                <span className="text-[13px] text-text-muted mt-1">
                  Supports standard .csv files
                </span>
                <input
                  type="file"
                  accept=".csv"
                  className="sr-only"
                  onChange={onCsvImport}
                />
              </label>
            </div>
          ) : (
            <div className="space-y-4 min-h-[210px] flex flex-col justify-between">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sheets-id-input" className="font-semibold">
                    Sheet ID or URL
                  </Label>
                  <Input
                    id="sheets-id-input"
                    placeholder="Paste spreadsheet ID or Google Sheets link"
                    value={sheetsForm.sheetId}
                    onChange={(e) => {
                      let val = e.target.value;
                      const match = val.match(
                        /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/
                      );
                      if (match) val = match[1];
                      setSheetsForm((prev) => ({ ...prev, sheetId: val }));
                    }}
                    className="h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sheets-range-input" className="font-semibold">
                    Cell range
                  </Label>
                  <Input
                    id="sheets-range-input"
                    placeholder="e.g., Sheet1!A1:C50"
                    value={sheetsForm.range}
                    onChange={(e) =>
                      setSheetsForm((prev) => ({
                        ...prev,
                        range: e.target.value,
                      }))
                    }
                    className="h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <DialogClose asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 sm:h-10 rounded-lg border-border-strong"
                  >
                    Cancel
                  </Button>
                </DialogClose>
                <Button
                  type="button"
                  onClick={onGoogleSheetsFetch}
                  disabled={sheetsLoading}
                  className="h-11 sm:h-10 rounded-lg font-semibold"
                >
                  {sheetsLoading ? "Importing..." : "Fetch & import"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface BulkAdmitCardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  loading: boolean;
  options: Array<{ id: string; name: string; scheduleCount: number }>;
  selectedExamId: string;
  onSelectedExamChange: (examId: string) => void;
  studentCount: number;
  onConfirm: () => void;
}

export function BulkAdmitCardDialog({
  open,
  onOpenChange,
  loading,
  options,
  selectedExamId,
  onSelectedExamChange,
  studentCount,
  onConfirm,
}: BulkAdmitCardDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[17px] font-semibold">
            Print bulk admit cards
          </DialogTitle>
          <DialogDescription className="text-[13.5px]">
            Select an examination term to populate exam dates, subjects, and
            rooms.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-1">
          <Label htmlFor="bulk-admit-exam-select" className="font-semibold">
            Select examination
          </Label>
          {loading ? (
            <div className="h-10 px-3 rounded-lg border border-border bg-background/60 flex items-center text-[13px] text-text-muted">
              Loading examinations...
            </div>
          ) : options.length === 0 ? (
            <div className="p-3 rounded-lg border border-border bg-background/60 text-[13px] text-text-muted">
              No examinations found. Admit cards will print with a blank
              schedule.
            </div>
          ) : (
            <Select
              value={selectedExamId}
              onValueChange={onSelectedExamChange}
            >
              <SelectTrigger
                id="bulk-admit-exam-select"
                className="w-full h-11 sm:h-10 rounded-lg border-border-strong bg-background"
              >
                <SelectValue placeholder="Choose examination" />
              </SelectTrigger>
              <SelectContent>
                {options.map((ex) => (
                  <SelectItem key={ex.id} value={ex.id}>
                    {ex.name} (
                    {ex.scheduleCount > 0
                      ? `${ex.scheduleCount} slots`
                      : "No schedule"}
                    )
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <p className="text-[13px] text-text-muted tabular-nums pt-1">
            Prints 2-up A4 admit cards for the {studentCount} student
            {studentCount === 1 ? "" : "s"} currently listed.
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-11 sm:h-10 rounded-lg border-border-strong"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="h-11 sm:h-10 rounded-lg gap-1.5 font-semibold"
          >
            <Printer className="size-4" strokeWidth={1.75} />
            <span>Print admit cards</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
