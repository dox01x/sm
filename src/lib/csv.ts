export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  const trimmedStart = s.trimStart();
  const looksLikeNumber = /^-?\d+(\.\d+)?$/.test(trimmedStart);
  const looksLikePlaceholder = /^-+\s*$/.test(trimmedStart);
  const formulaLike =
    /^[\t\r\n]/.test(s) ||
    /^[=+@]/.test(trimmedStart) ||
    (/^-/.test(trimmedStart) && !looksLikeNumber && !looksLikePlaceholder);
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
