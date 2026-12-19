"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  subscribePrintPreview,
  type PrintPreviewRequest,
} from "@/lib/print-preview-bus";

const PrintPreviewModal = dynamic(
  () =>
    import("@/components/print/print-preview-modal").then(
      (mod) => mod.PrintPreviewModal
    ),
  { ssr: false }
);

export function GlobalPrintPreviewHost() {
  const [request, setRequest] = useState<PrintPreviewRequest | null>(null);

  useEffect(() => {
    return subscribePrintPreview((req) => {
      setRequest(req);
    });
  }, []);

  if (!request) return null;

  return (
    <PrintPreviewModal
      open
      onOpenChange={(open) => {
        if (!open) setRequest(null);
      }}
      title={request.title || "Document Print Preview"}
      html={request.html || ""}
      landscape={Boolean(request.landscape)}
    />
  );
}
