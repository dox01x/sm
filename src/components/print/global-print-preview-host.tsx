"use client";

import { useEffect, useState } from "react";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import {
  subscribePrintPreview,
  type PrintPreviewRequest,
} from "@/lib/print-preview-bus";

export function GlobalPrintPreviewHost() {
  const [request, setRequest] = useState<PrintPreviewRequest | null>(null);

  useEffect(() => {
    return subscribePrintPreview((req) => {
      setRequest(req);
    });
  }, []);

  return (
    <PrintPreviewModal
      open={Boolean(request)}
      onOpenChange={(open) => {
        if (!open) setRequest(null);
      }}
      title={request?.title || "Document Print Preview"}
      html={request?.html || ""}
      landscape={Boolean(request?.landscape)}
    />
  );
}
