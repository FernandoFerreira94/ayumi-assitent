/** Máscara brasileira: (11) 98765-4321 ou (11) 3456-7890. */
export function maskPhone(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const rest = d.slice(2);
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${rest}`;
  return `(${d.slice(0, 2)}) ${d.length <= 10 ? rest.slice(0, 4) + "-" + rest.slice(4) : rest.slice(0, 5) + "-" + rest.slice(5)}`;
}

/** Telefone BR em E.164 (+55...). Retorna null se incompleto. */
export function toE164(value: string): string | null {
  // Aceita +55, 0 inicial e prefixo de operadora (015...), comuns em contatos antigos.
  let d = value.replace(/\D/g, "");
  if (d.startsWith("0")) {
    d = d.replace(/^0+/, "");
    if (d.length === 12 || d.length === 13) d = d.slice(2);
  }
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? `+55${d}` : null;
}

/** Telefone guardado (E.164) para mostrar: "(11) 98765-4321"; de outro país, como está. Cliente sem telefone = "". */
export function phoneLabel(e164: string | null | undefined): string {
  if (!e164?.startsWith("+")) return "";
  return e164.startsWith("+55") ? maskPhone(e164.slice(3)) : e164;
}

/** E.164 aceito para cliente: brasileiro completo ou de outro país (8 a 15 dígitos). */
export const CLIENT_PHONE = /^\+(55\d{10,11}|(?!55)[1-9]\d{7,14})$/;

/**
 * Telefone de cliente: `+` de outro país é guardado como veio; o resto segue a regra brasileira.
 * Só para cliente: WhatsApp do estabelecimento, equipe, suporte e link público usam `toE164`.
 */
export function toClientE164(value: string): string | null {
  const v = value.trim();
  const d = v.replace(/\D/g, "");
  if (!v.startsWith("+")) return toE164(v);
  if (d.startsWith("55")) return d.length === 12 || d.length === 13 ? `+${d}` : null;
  return CLIENT_PHONE.test(`+${d}`) ? `+${d}` : null;
}

/** Máscara do campo de cliente: começando com `+`, não força o formato brasileiro. */
export function maskClientPhone(value: string): string {
  return value.trim().startsWith("+") ? `+${value.replace(/\D/g, "").slice(0, 15)}` : maskPhone(value);
}
