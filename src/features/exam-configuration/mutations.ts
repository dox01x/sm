import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ExamSubjectConfig } from "./types";

export async function saveExamSubjectConfig(config: ExamSubjectConfig) {
  const supabase = await createServerSupabaseClient();
  const insertPayload = {
    ...(config.id ? { id: config.id } : {}),
    exam_id: config.exam_id,
    subject_id: config.subject_id,
    full_marks: config.full_marks,
  };

  const { data, error } = await supabase
    .from("exam_subject_config")
    .upsert(insertPayload, { onConflict: "exam_id,subject_id" })
    .select()
    .single();

  if (error) throw error;
  return data;
}
