import { AJUDAS } from "./catalogo";
import type { Ajuda } from "./tipos";

const BOTAO = 'button, a[href], [role="button"], [role="menuitem"]';
/** Segurar aqui já faz outra coisa (executa, arrasta), ou não é ação (aba, chave, opção). */
const FORA =
  '.segurar-excluir, .ag-ev, [role="tab"], [role="switch"], [role="radio"], [role="option"], [role="checkbox"], [data-ajuda=""]';

/** O nome como o catálogo guarda: sem enfeite (+, ‹, ›, …), em minúsculas. */
export const normaliza = (s: string) =>
  s
    .replace(/\s+/g, " ")
    .replace(/^[\s+‹✕]+|[\s…›]+$/g, "")
    .toLowerCase();

const porId = new Map<string, Ajuda>();
const porNome = new Map<string, Ajuda>();
const porComeco: [string, Ajuda][] = [];
for (const a of AJUDAS) {
  porId.set(a.id, a);
  for (const r of a.rotulos ?? []) {
    if (r.endsWith("*")) porComeco.push([normaliza(r.slice(0, -1)), a]);
    else porNome.set(normaliza(r), a);
  }
}
// O começo mais comprido ganha
porComeco.sort((x, y) => y[0].length - x[0].length);

export function ajudaDoNome(nome: string): Ajuda | null {
  const n = normaliza(nome);
  if (!n) return null;
  return porNome.get(n) ?? porComeco.find(([c]) => n.startsWith(c))?.[1] ?? null;
}

/** O texto que a pessoa vê (o que é só enfeite fica de fora). */
function textoVisivel(no: Node): string {
  if (no.nodeType === Node.TEXT_NODE) return no.textContent ?? "";
  if (no instanceof Element && no.getAttribute("aria-hidden") === "true") return "";
  return [...no.childNodes].map(textoVisivel).join(" ");
}

/** Salvar/criar de um formulário: um toque demorado tem que salvar, não virar explicação. */
const enviaFormulario = (b: HTMLElement) => b instanceof HTMLButtonElement && b.type === "submit" && !!b.form;

export function acharBotao(alvo: EventTarget | null): HTMLElement | null {
  const botao = alvo instanceof Element ? alvo.closest<HTMLElement>(BOTAO) : null;
  return botao && !botao.matches(FORA) && !enviaFormulario(botao) ? botao : null;
}

/** A explicação de um botão: a marcada nele (`data-ajuda`), senão a do nome dele. */
export function acharAjuda(botao: HTMLElement): Ajuda | null {
  const id = botao.dataset.ajuda;
  if (id) return porId.get(id) ?? null;
  return ajudaDoNome(botao.getAttribute("aria-label") ?? textoVisivel(botao));
}
