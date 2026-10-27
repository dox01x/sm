export const EXAM_TERMS = [
  { value: "1st_term", label: "1st Term" },
  { value: "2nd_term", label: "2nd Term" },
  { value: "final_term", label: "Final Term" },
  { value: "test", label: "Test Exam" },
] as const;

export const EXAM_STATUS_COLORS = {
  draft: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20",
  scheduled: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20",
  in_progress: "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20",
  completed: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
  published: "bg-teal-500/10 text-teal-800 dark:text-teal-300 border border-teal-500/20",
};
