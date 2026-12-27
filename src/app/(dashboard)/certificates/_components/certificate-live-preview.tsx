"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const A4_LANDSCAPE_W = 1122.5;
const A4_LANDSCAPE_H = 793.7;
const A4_PORTRAIT_W = 793.7;
const A4_PORTRAIT_H = 1122.5;

interface CertificateLivePreviewProps {
  html: string;
  orientation?: "landscape" | "portrait";
  title?: string;
  className?: string;
}

/**
 * Scales an exact A4 certificate HTML document proportionally to fit
 * any preview pane without horizontal overflow or vertical clipping.
 */
export function CertificateLivePreview({
  html,
  orientation = "landscape",
  title = "Certificate live preview",
  className,
}: CertificateLivePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(520);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const docW = orientation === "portrait" ? A4_PORTRAIT_W : A4_LANDSCAPE_W;
  const docH = orientation === "portrait" ? A4_PORTRAIT_H : A4_LANDSCAPE_H;

  // Cap portrait preview height neatly so it fits comfortably inside the studio dialog
  const maxBoxWidth = orientation === "portrait" ? Math.min(containerWidth, 420) : containerWidth;
  const scale = maxBoxWidth > 0 ? maxBoxWidth / docW : 0.45;
  const scaledW = Math.round(docW * scale);
  const scaledH = Math.round(docH * scale);

  return (
    <div ref={containerRef} className={cn("w-full flex justify-center", className)}>
      <div
        className="relative overflow-hidden rounded-xl border border-border bg-white shadow-[var(--shadow-card)]"
        style={{
          width: `${scaledW}px`,
          height: `${scaledH}px`,
        }}
      >
        <iframe
          title={title}
          srcDoc={html}
          sandbox=""
          scrolling="no"
          className="border-0 bg-white pointer-events-none block"
          style={{
            width: `${docW}px`,
            height: `${docH}px`,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        />
      </div>
    </div>
  );
}
