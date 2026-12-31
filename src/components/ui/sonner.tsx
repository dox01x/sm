"use client"

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <span className="inline-flex size-5 items-center justify-center rounded-full bg-success-soft ux-pulse-confirm-success">
            <CircleCheckIcon className="size-4 text-[var(--success-text)]" />
          </span>
        ),
        info: <InfoIcon className="size-4 text-[var(--info-text)]" />,
        warning: <TriangleAlertIcon className="size-4 text-[var(--warning-text)]" />,
        error: <OctagonXIcon className="size-4 text-[var(--danger-text)]" />,
        loading: <Loader2Icon className="size-4 animate-spin text-primary" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "bg-card text-card-foreground border border-border shadow-[var(--shadow-menu)] rounded-[var(--r-lg)] font-sans text-[13.5px]",
          title: "font-bold text-foreground",
          description: "text-text-secondary text-xs",
          actionButton:
            "bg-primary text-primary-foreground rounded-[var(--r-sm)] font-normal text-xs",
          cancelButton:
            "bg-secondary text-secondary-foreground rounded-[var(--r-sm)] font-normal text-xs",
        },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--r-lg)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
