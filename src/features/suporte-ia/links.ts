import { PLANS_BOLHA } from "@/features/bolha/knowledge";
import { PRIVACY_URL, SUPPORT_EMAIL, TERMS_URL } from "@/lib/legal";
import { GUIA } from "./guia";
import { APP_URL, fichaUrl } from "./guia/tipos";

/** Endereços públicos que o suporte pode mandar a qualquer pessoa. Só estes: link inventado leva a lugar nenhum. */
export const LINKS = {
  site: PLANS_BOLHA.signupUrl,
  signup: `${APP_URL}/login`,
  app: APP_URL,
  connect: `${APP_URL}/ajustes/whatsapp`,
  terms: TERMS_URL,
  privacy: PRIVACY_URL,
} as const;

/** Bloco do prompt com os endereços e quando usar cada um. */
export const LINKS_TEXT = `Links que você pode mandar (públicos, servem para qualquer pessoa, com ou sem conta):
- ${LINKS.site} : site, para conhecer a Bubbly e ver os planos.
- ${LINKS.signup} : criar a conta ou entrar.
- ${LINKS.app} : abrir e instalar o app.
- ${LINKS.connect} : tela de conectar o WhatsApp do estúdio (para quem já tem conta).
- ${LINKS.terms} : termos de uso. ${LINKS.privacy} : privacidade.
- E-mail do suporte: ${SUPPORT_EMAIL}`;

const URL_RE = /https?:\/\/[^\s<>"']+/g;
/** Os fixos mais o link de cada ficha (com ?aba ou #ancora): a ficha é a fonte dos endereços do app. */
const ALLOWED: ReadonlySet<string> = new Set([...Object.values(LINKS), ...GUIA.flatMap((f) => (f.link ? [fichaUrl(f.link)] : []))]);

/** Do mais específico para o mais geral: "link do site para criar a conta" é o cadastro. */
const PROMISES: [RegExp, string][] = [
  [/\blink\b[^.!?\n]{0,30}\b(criar (a |sua |uma )*conta|cadastro)\b/i, LINKS.signup],
  [/\blink\b[^.!?\n]{0,30}\b(app|aplicativo)\b/i, LINKS.app],
  [/\blink\b[^.!?\n]{0,30}\bsite\b/i, LINKS.site],
];

/**
 * Garantia no código para a resposta livre: endereço fora da lista vira o do site, e texto que fala do link de
 * cadastro, do app ou do site sem trazer endereço ganha o endereço no fim (a pessoa não fica esperando).
 */
export function withLinks(text: string): string {
  let hasLink = false;
  const safe = text.replace(URL_RE, (raw) => {
    hasLink = true;
    const tail = /[.,;:!?)*_]+$/.exec(raw)?.[0] ?? "";
    const url = raw.slice(0, raw.length - tail.length).replace(/\/$/, "");
    return (ALLOWED.has(url) ? url : LINKS.site) + tail;
  });
  if (hasLink) return safe;
  const promised = PROMISES.find(([re]) => re.test(safe));
  return promised ? `${safe}\n\n${promised[1]}` : safe;
}
