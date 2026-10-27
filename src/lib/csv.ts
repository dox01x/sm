export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  const looksLikeNumber = /^-?\d+(\.\d+)?$/.test(s);
  const looksLikePlaceholder = /^-+\s*$/.test(s);
  const formulaLike =
    /^[=+@]/.test(s) ||
    (/^-/.test(s) && !looksLikeNumber && !looksLikePlaceholder) ||
    /^[\t\r]/.test(s);
  if (formulaLike) {
    s = "'" + s;
  }
  if (/[",\r\n]/.test(s)) {
    s = '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export function csvRow(values: unknown[]): string {
  return values.map(csvEscape).join(",");
}
