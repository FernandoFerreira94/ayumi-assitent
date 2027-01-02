import type { Aviso } from "./core";

/**
 * Avisos já vistos neste aparelho (os de mensagem ficam no servidor). O sino e a conversa com a Bubbly usam a mesma
 * lista: o que se resolve num lugar some do outro.
 */
const READ_KEY = "mimo:avisos-lidos";
const MUDOU = "bubbly:avisos-lidos";

/** Chave de um aviso. O título entra porque traz a contagem: se mudar, o aviso volta como novo. */
export const keyOf = (a: Aviso) => `${a.id}|${a.title}`;

export function readSeen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function writeSeen(keys: string[]) {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(keys.slice(-60)));
  } catch {}
  window.dispatchEvent(new Event(MUDOU));
}

export function onSeenChange(fn: () => void) {
  window.addEventListener(MUDOU, fn);
  return () => window.removeEventListener(MUDOU, fn);
}
