"use client";

import * as React from "react";
import { CheckIcon, ChevronDown, ChevronRightIcon, CircleIcon } from "lucide-react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";

export type DropdownMenuOption = {
  label: string;
  onClick: () => void;
  Icon?: React.ReactNode;
  disabled?: boolean;
  destructive?: boolean;
};

export type AnimatedDropdownMenuProps = {
  options: DropdownMenuOption[];
  children?: React.ReactNode;
  align?: "left" | "right" | "end";
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  buttonVariant?: ButtonProps["variant"];
  buttonSize?: ButtonProps["size"];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Accessible, Radix-portaled wrapper preserving the shorthand `options` API
 * without non-portaled overflow clipping or expensive blur filters.
 */
function AnimatedDropdownMenu({
  options,
  children,
  align = "left",
  className,
  triggerClassName,
  contentClassName,
  buttonVariant = "outline",
  buttonSize = "default",
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: AnimatedDropdownMenuProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) {
        setInternalOpen(next);
      }
      controlledOnOpenChange?.(next);
    },
    [controlledOpen, controlledOnOpenChange]
  );
  const resolvedAlign = align === "right" || align === "end" ? "end" : "start";

  return (
    <div className={cn("inline-block text-left", className)}>
      <DropdownMenuPrimitive.Root
        data-slot="dropdown-menu"
        modal={false}
        open={open}
        onOpenChange={setOpen}
      >
        <DropdownMenuPrimitive.Trigger asChild>
          <Button
            type="button"
            variant={buttonVariant}
            size={buttonSize}
            className={cn("group inline-flex items-center gap-2", triggerClassName)}
          >
            {children ?? "Menu"}
            <ChevronDown
              className={cn(
                "size-4 text-text-muted transition-transform duration-150",
                open && "rotate-180 text-foreground"
              )}
            />
          </Button>
        </DropdownMenuPrimitive.Trigger>

        <DropdownMenuContent
          align={resolvedAlign}
          sideOffset={6}
          className={cn("min-w-[13.5rem]", contentClassName)}
        >
          {options && options.length > 0 ? (
            options.map((option, index) => (
              <DropdownMenuItem
                key={`${option.label}-${index}`}
                disabled={option.disabled}
                variant={option.destructive ? "destructive" : "default"}
                onSelect={() => {
                  option.onClick();
                }}
              >
                {option.Icon && (
                  <span className="shrink-0 text-text-muted group-hover/item:text-foreground [&_svg]:size-4">
                    {option.Icon}
                  </span>
                )}
                <span className="truncate">{option.label}</span>
              </DropdownMenuItem>
            ))
          ) : (
            <div className="px-3 py-2 text-text-muted text-[13px]">No options</div>
          )}
        </DropdownMenuContent>
      </DropdownMenuPrimitive.Root>
    </div>
  );
}

type DropdownMenuProps =
  | (AnimatedDropdownMenuProps & {
      modal?: never;
    })
  | (React.ComponentProps<typeof DropdownMenuPrimitive.Root> & {
      options?: never;
      children?: React.ReactNode;
    });

function DropdownMenu(props: DropdownMenuProps) {
  if ("options" in props && Array.isArray((props as AnimatedDropdownMenuProps).options)) {
    return <AnimatedDropdownMenu {...(props as AnimatedDropdownMenuProps)} />;
  }

  const { modal = false, ...restProps } = props as React.ComponentProps<
    typeof DropdownMenuPrimitive.Root
  >;
  return <DropdownMenuPrimitive.Root data-slot="dropdown-menu" modal={modal} {...restProps} />;
}

function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  return (
    <DropdownMenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />
  );
}

function DropdownMenuTrigger({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  return (
    <DropdownMenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      {...props}
    />
  );
}

function DropdownMenuContent({
  className,
  sideOffset = 6,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        onCloseAutoFocus={(e) => {
          if (typeof document !== "undefined") {
            document.body.style.pointerEvents = "";
          }
          onCloseAutoFocus?.(e);
        }}
        className={cn(
          "bg-popover text-popover-foreground font-sans origin-(--radix-dropdown-menu-content-transform-origin) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-1.5 data-[side=top]:slide-in-from-bottom-1.5 z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[9rem] overflow-x-hidden overflow-y-auto rounded-xl border border-border shadow-[var(--shadow-menu)] p-1.5 duration-150 ease-[var(--ease)]",
          className
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return (
    <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
  );
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "ux-pressable group/item relative flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-2 min-h-[40px] sm:min-h-[36px] text-[13.5px] font-medium text-foreground font-sans outline-hidden data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[inset]:pl-8 hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] hover:text-foreground focus:bg-[var(--primary-pale)] dark:focus:bg-[var(--accent)] focus:text-foreground data-[highlighted]:bg-[var(--primary-pale)] dark:data-[highlighted]:bg-[var(--accent)] data-[highlighted]:text-foreground data-[variant=destructive]:text-[var(--danger-text)] data-[variant=destructive]:hover:bg-[var(--danger-bg)] data-[variant=destructive]:focus:bg-[var(--danger-bg)] data-[variant=destructive]:data-[highlighted]:bg-[var(--danger-bg)] data-[variant=destructive]:focus:text-[var(--danger-text)] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg]:text-text-muted group-hover/item:[&_svg]:text-foreground group-focus/item:[&_svg]:text-foreground",
        className
      )}
      {...props}
    />
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem>) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        "group/item relative flex cursor-pointer select-none items-center gap-2 rounded-lg py-2 pr-3 pl-8 text-[13.5px] font-medium text-foreground font-sans outline-hidden hover:bg-surface-hover focus:bg-surface-hover data-[highlighted]:bg-surface-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      checked={checked}
      {...props}
    >
      <span className="pointer-events-none absolute left-2.5 flex size-3.5 items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <CheckIcon className="size-4 text-primary" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  );
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return (
    <DropdownMenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        "group/item relative flex cursor-pointer select-none items-center gap-2 rounded-lg py-2 pr-3 pl-8 text-[13.5px] font-medium text-foreground font-sans outline-hidden hover:bg-surface-hover focus:bg-surface-hover data-[highlighted]:bg-surface-hover data-[disabled]:pointer-events-none data-[disabled]:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <span className="pointer-events-none absolute left-2.5 flex size-3.5 items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <CircleIcon className="size-2 fill-primary text-primary" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  );
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
 "px-2.5 py-1.5 text-[13px] font-medium text-text-muted data-[inset]:pl-8 ",
        className
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("bg-border -mx-1 my-1 h-px", className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "text-text-muted ml-auto text-[13px] font-mono",
        className
      )}
      {...props}
    />
  );
}

function DropdownMenuSub({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />;
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {
  inset?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "group/item flex cursor-pointer select-none items-center rounded-lg px-2.5 h-9 text-[13.5px] font-medium text-foreground font-sans outline-hidden hover:bg-surface-hover focus:bg-surface-hover data-[state=open]:bg-surface-hover [&_svg:not([class*='text-'])]:text-text-muted",
        className
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto size-4" />
    </DropdownMenuPrimitive.SubTrigger>
  );
}

function DropdownMenuSubContent({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.SubContent
      data-slot="dropdown-menu-sub-content"
      className={cn(
        "bg-popover text-popover-foreground font-sans data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 z-50 min-w-[9rem] overflow-hidden rounded-xl border border-border p-1.5 shadow-[var(--shadow-menu)] duration-150",
        className
      )}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  AnimatedDropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
