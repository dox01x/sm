import { sanitizeInstitutionalPhone } from "@/lib/utils";

export interface InstitutionContactFields {
  phone?: string | null;
  email?: string | null;
  established_year?: string | number | null;
  estd?: string | number | null;
}

/**
 * Lightweight standalone formatter for the standardized institutional contact line
 * so UI pages do not need to import the heavy print-document-builder bundle.
 */
export function formatInstitutionContactLine(
  school: InstitutionContactFields | null | undefined,
  estdOverride?: string | number | null
): string {
  const phone = sanitizeInstitutionalPhone(school?.phone);
  const email = (school?.email ?? "").toString().trim();
  const rawEstd = estdOverride ?? school?.established_year ?? school?.estd ?? "";
  const estd = String(rawEstd).trim();
  return [
    phone ? `Mobile: ${phone}` : "",
    email ? `Email: ${email}` : "",
    estd ? `Established: ${estd}` : "",
  ]
    .filter(Boolean)
    .join(" \u00B7 ");
}
