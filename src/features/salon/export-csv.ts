/** CSV para o Excel brasileiro: separador ";", BOM UTF-8 e aspas só quando precisa. */
export const csvCell = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Monta um CSV (linhas já prontas), com BOM e CRLF. */
export function toCsvGrid(rows: (string | number | null)[][]): string {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n");
}

export function toCsv(rows: Record<string, string | number | null>[], cols?: string[]): string {
  const header = cols ?? (rows[0] ? Object.keys(rows[0]) : []);
  if (!header.length) return "\uFEFF";
  return toCsvGrid([header, ...rows.map((r) => header.map((c) => r[c] ?? null))]);
}
