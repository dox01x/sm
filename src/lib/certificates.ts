export type CertificateIssueType =
  | "TC"
  | "TESTIMONIAL"
  | "MERIT"
  | "CHARACTER"
  | "ADMIT"
  | "MARKSHEET";

export interface IssueCertificateParams {
  certificateType: CertificateIssueType;
  studentId?: string | null;
  studentName: string;
  studentRoll?: string | null;
  className?: string | null;
  academicYear?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Requests a persistent, non-sequential random alphanumeric document serial number
 * from /api/certificates/issue. Falls back cleanly to undefined if the network or
 * API fails so printouts never crash.
 */
export async function issueCertificateSerial(
  params: IssueCertificateParams
): Promise<string | undefined> {
  try {
    const res = await fetch("/api/certificates/issue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        certificate_type: params.certificateType,
        student_id: params.studentId ?? null,
        student_name: params.studentName,
        student_roll: params.studentRoll ?? null,
        class_name: params.className ?? null,
        academic_year: params.academicYear ?? null,
        metadata: params.metadata ?? {},
      }),
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as {
      success?: boolean;
      data?: { serial_number?: string };
    };
    if (json.success && json.data?.serial_number) {
      return json.data.serial_number;
    }
    return undefined;
  } catch {
    return undefined;
  }
}
