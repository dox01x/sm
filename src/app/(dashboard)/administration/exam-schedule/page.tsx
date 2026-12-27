import { redirect } from "next/navigation";

export default async function ExamScheduleRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ examId?: string | string[] }>;
}) {
  const sp = await searchParams;
  const rawExamId = Array.isArray(sp?.examId) ? sp.examId[0] : sp?.examId;
  const qs = new URLSearchParams({ tab: "schedule" });
  if (rawExamId && rawExamId.trim()) {
    qs.set("examId", rawExamId.trim());
  }
  redirect(`/exams?${qs.toString()}`);
}
