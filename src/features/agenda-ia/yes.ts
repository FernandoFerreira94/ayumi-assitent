// "Sim" puro dispensa o modelo. Qualquer número, pergunta ou ressalva vai para o modelo com a proposta no contexto.
const CORE = ["sim", "s", "isso", "ok", "okay", "fechado", "confirmo", "confirma", "confirmar", "confirmado", "claro", "certo", "beleza", "blz", "combinado"];
const EXTRA = ["pode", "ser", "por", "favor", "com", "certeza", "mesmo", "isso", "obrigada", "obrigado", "pf", "pfv"];

export function isPlainYes(text: string): boolean {
  const raw = text.trim();
  if (!raw || raw.length > 30 || /[\d?]/.test(raw)) return false;
  const thumbs = /^(?:👍[\u{1F3FB}-\u{1F3FF}]?\s*)+$/u.test(raw);
  if (thumbs) return true;
  const words = raw
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[.,!…]|👍[\u{1F3FB}-\u{1F3FF}]?/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length || !words.every((w) => CORE.includes(w) || EXTRA.includes(w))) return false;
  return words.some((w) => CORE.includes(w)) || raw.toLowerCase().startsWith("pode");
}
