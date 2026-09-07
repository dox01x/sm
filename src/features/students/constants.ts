export const STUDENT_STATUSES = [
  { value: "active", label: "Active", color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20" },
  { value: "inactive", label: "Inactive", color: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20" },
  { value: "graduated", label: "Graduated", color: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20" },
  { value: "transferred", label: "Transferred", color: "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20" },
] as const;

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export const GENDERS = ["male", "female", "other"] as const;
