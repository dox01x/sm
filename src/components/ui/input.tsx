"use client";

import * as React from "react";

import { DatePicker } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";

export interface InputProps extends React.ComponentProps<"input"> {
  inputSize?: "default" | "sm";
}

function Input({
  className,
  type,
  inputSize = "default",
  ...props
}: InputProps) {
  if (type === "date") {
    return (
      <DatePicker
        id={props.id}
        name={props.name}
        value={props.value !== undefined ? String(props.value) : undefined}
        defaultValue={
          props.defaultValue !== undefined
            ? String(props.defaultValue)
            : undefined
        }
        placeholder={props.placeholder || "Select date"}
        disabled={props.disabled}
        required={props.required}
        min={typeof props.min === "string" ? props.min : undefined}
        max={typeof props.max === "string" ? props.max : undefined}
        inputSize={inputSize}
        className={className}
        aria-label={props["aria-label"]}
        aria-labelledby={props["aria-labelledby"]}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"]}
        onChange={(nextValue) => {
          if (props.onChange) {
            const syntheticEvent = {
              target: {
                value: nextValue,
                name: props.name ?? "",
                id: props.id ?? "",
                type: "date",
              },
              currentTarget: {
                value: nextValue,
                name: props.name ?? "",
                id: props.id ?? "",
                type: "date",
              },
            } as unknown as React.ChangeEvent<HTMLInputElement>;
            props.onChange(syntheticEvent);
          }
        }}
      />
    );
  }

  return (
    <input
      type={type}
      data-slot="input"
      data-size={inputSize}
      className={cn(
        "flex w-full min-w-0 rounded-lg border border-input bg-card text-foreground px-3.5 text-base md:text-sm transition-[border-color,box-shadow,background-color] duration-150 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-text-muted outline-none focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 shadow-none",
        inputSize === "sm" ? "h-11 sm:h-8.5 px-3" : "h-11 sm:h-9.5",
        "aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20",
        className
      )}
      {...props}
    />
  );
}

export { Input };
