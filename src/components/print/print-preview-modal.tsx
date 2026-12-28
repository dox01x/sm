"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Printer, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { printHtmlDirectly } from "@/lib/print-utils";
import {
  getActiveTableDensity,
  getPrintTableDensityCss,
  type PrintTableDensity,
} from "@/lib/utils";

export interface PrintPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  html: string;
  landscape?: boolean;
}

export function PrintPreviewModal({
  open,
  onOpenChange,
  title,
  html,
  landscape = false,
}: PrintPreviewModalProps) {
  const [printing, setPrinting] = useState(false);
  const [density, setDensity] = useState<PrintTableDensity>("comfortable");

  useEffect(() => {
    const syncDensity = () => setDensity(getActiveTableDensity());
    if (open) syncDensity();
    const onDensityEvent = (e: Event) => {
      const detail = (e as CustomEvent<PrintTableDensity>).detail;
      if (detail === "comfortable" || detail === "compact" || detail === "dense") {
        setDensity(detail);
      } else {
        syncDensity();
      }
    };
    window.addEventListener("ui-density-change", onDensityEvent);
    return () => window.removeEventListener("ui-density-change", onDensityEvent);
  }, [open]);

  const sanitizedHtml = useMemo(() => {
    if (!html) return "";
    let cleaned = html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
      .replace(/<script\b[^>]*\/?>/gi, "")
      .replace(/<(iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<(iframe|object|embed)\b[^>]*\/?>/gi, "")
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    if (
      typeof window !== "undefined" &&
      window.location?.origin &&
      !/<base\b/i.test(cleaned)
    ) {
      const originHref = `${window.location.origin}/`.replace(/"/g, "&quot;");
      cleaned = cleaned.replace(/<head\b[^>]*>/i, (match) => `${match}<base href="${originHref}">`);
    }
    if (!/family=Google\+Sans/i.test(cleaned)) {
      const googleSansLink =
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans:ital,GRAD,wght@0,0..200,400..700;1,0..200,400..700&display=swap">';
      cleaned = cleaned.replace(/<head\b[^>]*>/i, (match) => `${match}${googleSansLink}`);
    }
    const densityCss = getPrintTableDensityCss(density);
    if (density !== "comfortable") {
      if (/<html\b[^>]*data-density=/i.test(cleaned)) {
        cleaned = cleaned.replace(
          /(<html\b[^>]*data-density=)(?:"[^"]*"|'[^']*')/i,
          `$1"${density}"`
        );
      } else {
        cleaned = cleaned.replace(
          /<html\b/i,
          `<html data-density="${density}"`
        );
      }
      if (densityCss) {
        cleaned = cleaned.replace(
          /<\/head>/i,
          `<style id="print-density-override">${densityCss}</style></head>`
        );
      }
    }
    return cleaned;
  }, [html, density]);

  const handlePrint = useCallback(() => {
    if (!sanitizedHtml) return;
    setPrinting(true);
    try {
      printHtmlDirectly(sanitizedHtml);
    } finally {
      setTimeout(() => setPrinting(false), 300);
    }
  }, [sanitizedHtml]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={`z-[60] w-[96vw] ${
          landscape
            ? "max-w-[min(98vw,1220px)] sm:max-w-[min(98vw,1220px)]"
            : "max-w-5xl sm:max-w-5xl"
        } h-[92dvh] max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden border-border bg-card`}
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-border bg-card shrink-0 pr-4 sm:pr-6">
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg font-semibold truncate">
              {title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Review layout before printing or saving as PDF.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={handlePrint}
              disabled={!html || printing}
              className="gap-1.5 px-3.5"
            >
              <Printer className="h-4 w-4" />
              <span>Print</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close print preview"
              className="size-10 sm:size-9 rounded-lg text-text-muted hover:text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-auto bg-surface-sunken p-3 sm:p-5">
          <div
            className={`mx-auto bg-white border border-border rounded-sm overflow-hidden h-full min-h-[65vh] ${
              landscape ? "max-w-[297mm]" : "max-w-[216mm]"
            }`}
          >
            {sanitizedHtml ? (
              <iframe
                title={title}
                srcDoc={sanitizedHtml}
                sandbox=""
                className="w-full h-full min-h-[70vh] border-0 bg-white block"
              />
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
