// Conflict detection logic for class routine module (pure functions)

export function timeToMinutes(t: string): number {
  if (!t || typeof t !== "string") return 0;
  const parts = t.split(":");
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

export function timesOverlap(
  s1: string,
  e1: string,
  s2: string,
  e2: string
): boolean {
  const a1 = timeToMinutes(s1),
    b1 = timeToMinutes(e1);
  const a2 = timeToMinutes(s2),
    b2 = timeToMinutes(e2);
  return a1 < b2 && a2 < b1;
}
