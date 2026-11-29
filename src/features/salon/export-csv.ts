/** CSV para o Excel brasileiro: separador ";", BOM UTF-8 e aspas só quando precisa. */
export function toCsv(rows: Record<string, string | number | null>[], cols?: string[]): string {
  const header = cols ?? (rows[0] ? Object.keys(rows[0]) : []);
  if (!header.length) return "﻿";
  const cell = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header.join(";"), ...rows.map((r) => header.map((c) => cell(r[c])).join(";"))].join("\r\n");
}
