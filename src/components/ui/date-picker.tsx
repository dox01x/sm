"use client";

import * as React from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import {
  Calendar,
  formatDisplayDate,
  parseIsoDate,
} from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface DatePickerProps {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  inputSize?: "default" | "sm";
  align?: "start" | "center" | "end";
  clearable?: boolean;
  className?: string;
  popoverClassName?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
}

/**
 * Theme-matched single-date picker backed by Popover and Calendar.
 * Produces and accepts YYYY-MM-DD strings, with hidden input support for native forms.
 */
export function DatePicker({
  value,
  defaultValue = "",
  onChange,
  id,
  name,
  placeholder = "Select date",
  disabled = false,
  required = false,
  min,
  max,
  inputSize = "default",
  align = "start",
  clearable,
  className,
  popoverClassName,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const [internalValue, setInternalValue] = React.useState<string>(defaultValue);

  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : internalValue;

  const [viewMonth, setViewMonth] = React.useState<Date>(() => {
    const parsed = parseIsoDate(currentValue);
    const base = parsed ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    setOpen(nextOpen);
    if (nextOpen) {
      const parsed = parseIsoDate(currentValue);
      const base = parsed ?? new Date();
      setViewMonth(new Date(base.getFullYear(), base.getMonth(), 1));
    }
  };

  const commitValue = (nextValue: string) => {
    if (!isControlled) {
      setInternalValue(nextValue);
    }
    onChange?.(nextValue);
    setOpen(false);
  };

  const allowClear = clearable ?? !required;
  const displayLabel = currentValue ? formatDisplayDate(currentValue) : "";

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      {name ? (
        <input
          type="hidden"
          name={name}
          value={currentValue}
          aria-invalid={ariaInvalid}
        />
      ) : null}
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          data-slot="date-picker-trigger"
          data-size={inputSize}
          data-invalid={
            ariaInvalid === true || ariaInvalid === "true" ? "true" : undefined
          }
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          className={cn(
            "group flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-base md:text-sm font-normal text-foreground transition-[border-color,box-shadow,background-color] duration-150 outline-none shadow-none hover:border-border-strong hover:bg-surface-hover focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 data-[state=open]:border-primary data-[state=open]:ring-2 data-[state=open]:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid=true]:border-destructive data-[invalid=true]:focus-visible:ring-destructive/20 cursor-pointer",
            inputSize === "sm" ? "h-10 sm:h-8.5" : "h-11 sm:h-9.5",
            className
          )}
        >
          <span
            className={cn(
              "truncate",
              displayLabel ? "tabular-nums text-foreground" : "text-text-muted"
            )}
          >
            {displayLabel || placeholder}
          </span>
          <CalendarIcon className="size-4 shrink-0 text-text-muted transition-colors group-hover:text-foreground group-data-[state=open]:text-primary" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={6}
        className={cn("z-[60] w-[292px] p-3", popoverClassName)}
      >
        <Calendar
          mode="single"
          selected={currentValue}
          onSelect={commitValue}
          min={min}
          max={max}
          month={viewMonth}
          onMonthChange={setViewMonth}
          clearable={allowClear}
          onClear={() => commitValue("")}
          onToday={(todayIso) => commitValue(todayIso)}
        />
      </PopoverContent>
    </Popover>
  );
}
