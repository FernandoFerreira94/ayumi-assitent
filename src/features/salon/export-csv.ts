/** Começo que o Excel/Planilhas lê como fórmula (injeção de fórmula em CSV). */
const FORMULA_START = /^[=+\-@\t\r]/;
/**
 * Número, dinheiro, telefone ou "-" sozinho ("-12,50", "-R$ 10,00", "+55 11 91234-5678"): começa com - ou + mas não
 * chama função nem comando (sem letra além do R, sem | ou !), então fica como está. \s cobre o espaço não separável do Intl.
 */
const PLAIN_VALUE = /^[-+]?[\d\s.,()R$-]*$/u;

/** CSV para o Excel brasileiro: separador ";", BOM UTF-8 e aspas só quando precisa. Texto com cara de fórmula ganha ' na frente. */
export const csvCell = (v: string | number | null) => {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && FORMULA_START.test(s) && !PLAIN_VALUE.test(s)) s = `'${s}`;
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
