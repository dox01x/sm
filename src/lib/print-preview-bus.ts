export interface PrintPreviewRequest {
  html: string;
  title?: string;
  landscape?: boolean;
}

type PrintPreviewListener = (req: PrintPreviewRequest) => void;

const listeners = new Set<PrintPreviewListener>();

export function subscribePrintPreview(listener: PrintPreviewListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'");
}

export function inferPrintTitle(html: string): string {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const raw = match?.[1]?.trim();
  if (!raw) return "Document Print Preview";
  return decodeBasicHtmlEntities(raw).replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

export function inferPrintLandscape(html: string): boolean {
  return (
    /@page\s*\{[^}]*size\s*:\s*[^;}]*landscape/i.test(html) ||
    /class=["'][^"']*pd-ornate--is-landscape/i.test(html) ||
    /page\s*:\s*landscape/i.test(html)
  );
}

/**
 * Dispatches a print preview request to the mounted GlobalPrintPreviewHost.
 * Returns true if a preview host handled the request, false otherwise.
 */
export function dispatchPrintPreview(req: PrintPreviewRequest): boolean {
  if (listeners.size === 0) return false;
  const normalized: PrintPreviewRequest = {
    html: req.html,
    title: req.title?.trim() || inferPrintTitle(req.html),
    landscape: req.landscape ?? inferPrintLandscape(req.html),
  };
  listeners.forEach((fn) => fn(normalized));
  return true;
}
