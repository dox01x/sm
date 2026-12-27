"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { DirectoryStudent } from "./types";

interface StudentComboboxProps {
  students: DirectoryStudent[];
  value: string;
  onChange: (studentId: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function StudentCombobox({
  students,
  value,
  onChange,
  disabled = false,
  placeholder = "Search student by name, roll, ID, or class",
}: StudentComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState<string>("ALL");
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === value) ?? null,
    [students, value]
  );

  const classOptions = useMemo(() => {
    const names = new Set<string>();
    for (const s of students) {
      if (s.class_name) names.add(s.class_name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students
      .filter((s) => {
        if (classFilter !== "ALL" && s.class_name !== classFilter) return false;
        if (!q) return true;
        const haystack = [
          s.name,
          s.roll,
          s.student_id,
          s.class_name,
          s.section_name,
          s.father_name,
          s.phone,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 60);
  }, [students, query, classFilter]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full h-11 sm:h-10 justify-between rounded-lg border-border-strong bg-background px-3 font-normal text-left",
            !selectedStudent && "text-text-muted"
          )}
        >
          {selectedStudent ? (
            <span className="flex items-center gap-2 min-w-0 truncate">
              <span className="size-6 rounded-md bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center justify-center shrink-0">
                {selectedStudent.name.charAt(0).toUpperCase()}
              </span>
              <span className="font-medium text-foreground truncate">
                {selectedStudent.name}
              </span>
              <span className="text-xs text-text-muted shrink-0 tabular-nums">
                {selectedStudent.class_name} · Roll {selectedStudent.roll}
              </span>
            </span>
          ) : (
            <span className="flex items-center gap-2 truncate">
              <Search className="size-4 shrink-0 text-text-muted" strokeWidth={1.75} />
              <span className="truncate">{placeholder}</span>
            </span>
          )}
          <ChevronsUpDown className="size-4 shrink-0 text-text-muted ml-2" strokeWidth={1.75} />
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] min-w-[300px] p-0 rounded-2xl border-border bg-card shadow-[var(--shadow-menu)] overflow-hidden"
      >
        <div className="p-2.5 border-b border-border space-y-2 bg-card">
          <div className="relative">
            <Search
              className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type name, roll, ID, phone, or father's name"
              className="h-9 pl-9 pr-8 rounded-lg border-border-strong bg-background text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear student search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-text-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {classOptions.length > 1 && (
            <Select value={classFilter} onValueChange={setClassFilter}>
              <SelectTrigger
                aria-label="Filter students by class"
                size="sm"
                className="w-full h-9"
              >
                <SelectValue placeholder="All classes" />
              </SelectTrigger>
              <SelectContent className="z-[60]">
                <SelectItem value="ALL">All classes</SelectItem>
                {classOptions.map((cls) => (
                  <SelectItem key={cls} value={cls}>
                    {cls}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className="max-h-72 overflow-y-auto overscroll-contain p-1.5 divide-y divide-border/40"
        >
          {filteredStudents.length === 0 ? (
            <div className="py-8 px-4 text-center">
              <User className="size-5 text-text-muted mx-auto mb-1.5" strokeWidth={1.5} />
              <p className="text-sm font-medium text-foreground">No matching students</p>
              <p className="text-xs text-text-muted mt-0.5">
                Try searching by roll number, full name, or switch class filter.
              </p>
            </div>
          ) : (
            filteredStudents.map((student) => {
              const isSelected = student.id === value;
              return (
                <button
                  key={student.id}
                  type="button"
                  onClick={() => {
                    onChange(student.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors",
                    isSelected
                      ? "bg-[var(--primary-pale)] dark:bg-[var(--accent)] text-foreground"
                      : "hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/50"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-8 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center justify-center shrink-0">
                      {student.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-foreground truncate">
                        {student.name}
                      </div>
                      <div className="text-xs text-text-secondary truncate tabular-nums">
                        {student.class_name || "Unassigned"}
                        {student.section_name ? ` (${student.section_name})` : ""} · Roll{" "}
                        {student.roll}
                        {student.student_id ? ` · ${student.student_id}` : ""}
                      </div>
                      {student.father_name && (
                        <div className="text-[11.5px] text-text-muted truncate">
                          S/O · D/O {student.father_name}
                        </div>
                      )}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="size-4 text-primary shrink-0" strokeWidth={2} />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="px-3 py-2 border-t border-border bg-surface-sunken/50 flex items-center justify-between text-xs text-text-muted tabular-nums">
          <span>
            Showing {filteredStudents.length} of {students.length} students
          </span>
          {selectedStudent && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="text-text-secondary hover:text-foreground font-medium"
            >
              Clear selection
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
