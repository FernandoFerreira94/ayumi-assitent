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

// "Não" que não recusa nada ("não tem problema", "por que não?")
const HARMLESS = /\b(nao (tem (problema|erro)|faz mal|se preocup\w*)|por ?que nao|sem problema)\b/g;
const HESITATION = /\b(nao|nem|espera|pera|perai|calma|aguarda|deixa (como|eu ver|eu pensar|quieto)|vou (ver|pensar)|te (falo|aviso|confirmo) depois|depois (te )?(falo|aviso|confirmo))\b/;

/**
 * A pessoa recuou ("não cancela ainda", "espera")? Então a proposta deixa de valer: nada é gravado por ela, nem que o
 * modelo diga que aceitou. Errar para o lado de perguntar de novo é barato; cancelar sem querer não é.
 */
export function hasHesitation(text: string): boolean {
  const t = text
    .toLowerCase()
    .replace(/(^|\s)(ñ|n)(?=\s|[.,!?]|$)/g, "$1nao")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(HARMLESS, " ");
  return HESITATION.test(t);
}
