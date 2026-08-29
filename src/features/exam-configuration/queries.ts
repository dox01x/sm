import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function getExamConfigurations(examId: string) {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("exam_subject_config")
    .select("*, subjects(name)")
    .eq("exam_id", examId);

  if (error) return [];
  return data || [];
}
