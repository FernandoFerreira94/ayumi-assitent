import type { Aviso } from "@/features/notifications/core";
import { todayStr } from "@/lib/dates";
import { dizDia } from "./dias";
import type { Msg } from "./store";

/** O que o servidor manda. `em` = quando aconteceu, se a fonte sabe. */
export type Novidade = { chave: string; aviso: Aviso; em?: string };
/** A novidade guardada no aparelho. */
export type Guardada = {
  chave: string;
  aviso: Aviso;
  /** Quando aconteceu (ISO). */
  em: string;
  /** Quando entrou na conversa deste aparelho (ISO): é o lugar dela na linha. */
  chegou: string;
  /** Como terminou ("Horário confirmado"). Sem isto, ainda espera. */
  fim?: string;
  /** Terminou fora daqui. Se o servidor mandar de novo, volta a esperar. */
  sozinha?: boolean;
};
export type Item =
  | { t: "dia"; chave: string; rotulo: string }
  | { t: "novo"; chave: string; n: number }
  | { t: "msg"; chave: string; msg: Msg }
  | { t: "mais"; chave: string; n: number }
  | { t: "novidade"; chave: string; n: Guardada };

const DIAS_MS = 7 * 86_400_000;
const MAX = 80;
/** Cartões de uma leva que aparecem sem tocar em "Ver mais". */
export const LEVA = 6;

/** Vaga aberta muda de horário a cada meia hora: conta por dia e serviço, para não virar uma novidade a cada vez. */
export const chaveDe = (a: Aviso) =>
  a.waitlist ? `waitlist|${a.waitlist.date}|${a.waitlist.serviceIds.join(",")}|${a.waitlist.entryId}` : `${a.id}|${a.title}`;

/** O que só informa foi visto; o que pedia ação foi resolvido. */
const fimDe = (a: Aviso) => (/^(joined|agenda|birthday)-/.test(a.id) || (a.id.startsWith("public-") && !a.approval) || a.intent === "confirm" ? "Já visto" : "Já resolvido");

/** Junta o que o servidor mandou com o que já estava na conversa. Não mexe no que não mudou. */
export function juntar({ guardadas, vivas, agora }: { guardadas: Guardada[]; vivas: Novidade[]; agora: string }): Guardada[] {
  const viva = new Map(vivas.map((v) => [v.chave, v]));
  const ids = new Set(vivas.map((v) => v.aviso.id));
  const limite = Date.parse(agora) - DIAS_MS;
  const ficam = guardadas.flatMap((g): Guardada[] => {
    const v = viva.get(g.chave);
    if (v) {
      viva.delete(g.chave);
      const { sozinha, fim, ...resto } = g;
      return [{ ...resto, aviso: v.aviso, ...(fim && !sozinha ? { fim } : {}) }];
    }
    if (Date.parse(g.chegou) < limite) return [];
    if (g.fim) return [g];
    // Vaga que fechou e aviso do app que voltou ao normal não têm o que contar; o que mudou de texto volta como novo
    if (g.aviso.waitlist || g.aviso.id === "whatsapp" || ids.has(g.aviso.id)) return [];
    return [{ ...g, fim: fimDe(g.aviso), sozinha: true }];
  });
  const novas = [...viva.values()].map((v) => ({ chave: v.chave, aviso: v.aviso, em: v.em && v.em < agora ? v.em : agora, chegou: agora }));
  return [...ficam, ...novas.sort((a, b) => a.em.localeCompare(b.em))].slice(-MAX);
}

/**
 * A conversa em ordem: cada coisa no momento em que entrou. "Novo" aparece uma vez, antes da primeira novidade que
 * chegou depois do `corte` (a última vez em que a conversa foi vista).
 */
export function montarLinha({ msgs, novidades, corte, agora, tudo = false }: { msgs: Msg[]; novidades: Guardada[]; corte: string; agora: Date; tudo?: boolean }): Item[] {
  const novas = novidades.filter((n) => n.chegou > corte);
  const esconde = new Set(tudo || novas.length <= LEVA ? [] : novas.slice(0, novas.length - LEVA));
  const tudoJunto = [
    ...msgs.map((msg) => ({ quando: msg.em, msg, n: null })),
    ...novidades.map((n) => ({ quando: n.chegou, msg: null, n })),
  ].sort((a, b) => Date.parse(a.quando) - Date.parse(b.quando));
  const hoje = todayStr(agora);
  const itens: Item[] = [];
  let dia = "";
  let marcou = false;
  for (const x of tudoJunto) {
    const d = todayStr(new Date(x.quando));
    if (d !== dia) {
      dia = d;
      itens.push({ t: "dia", chave: `dia-${d}`, rotulo: dizDia(d, hoje).dia });
    }
    if (x.msg) {
      itens.push({ t: "msg", chave: `m${x.msg.id}`, msg: x.msg });
      continue;
    }
    if (!marcou && x.n!.chegou > corte) {
      marcou = true;
      itens.push({ t: "novo", chave: "novo", n: novas.length });
      if (esconde.size) itens.push({ t: "mais", chave: "mais", n: esconde.size });
    }
    if (!esconde.has(x.n!)) itens.push({ t: "novidade", chave: x.n!.chave, n: x.n! });
  }
  return itens;
}
