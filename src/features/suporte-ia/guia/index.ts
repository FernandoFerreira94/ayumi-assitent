import { agenda } from "./agenda";
import { ajustes } from "./ajustes";
import { bubbly } from "./bubbly";
import { clientes } from "./clientes";
import { comecar } from "./comecar";
import { dinheiro } from "./dinheiro";
import { equipe } from "./equipe";
import { online } from "./online";
import { servicos } from "./servicos";
import { whatsapp } from "./whatsapp";
import { fichaUrl, type Ficha } from "./tipos";

export type { Ficha } from "./tipos";

/** Todas as fichas, na ordem em que aparecem no índice do prompt. */
export const GUIA: readonly Ficha[] = [...comecar, ...agenda, ...clientes, ...servicos, ...whatsapp, ...online, ...dinheiro, ...equipe, ...ajustes, ...bubbly];

/** Uma linha por ficha: "- id: titulo. resumo", com a restrição de quem lê quando houver. */
export function indiceGuia(): string {
  return GUIA.map((f) => {
    const marca = [f.quem === "dono" ? "(dono)" : "", f.plano === "empresa" ? "(plano Empresa)" : "", f.plano === "agenda-automatica" ? "(adicional Agenda automática)" : ""]
      .filter(Boolean)
      .join(" ");
    return `- ${f.id}: ${f.titulo}. ${f.resumo}${marca ? ` ${marca}` : ""}`;
  }).join("\n");
}

/** O que o modelo recebe: sem rotas internas, ids da busca nem fonte, e com o link completo. */
export type FichaAberta = Omit<Ficha, "telas" | "busca" | "fonte" | "link"> & { link?: string };
export type AbrirResultado = { ok: true; data: FichaAberta[] } | { ok: false; data: "ficha_inexistente" | "so_dono" };

const MAX_ABERTAS = 2;
const porId = new Map(GUIA.map((f) => [f.id, f]));

/**
 * Abre até 2 fichas pelo id (repetido conta uma vez). Id que não existe é ignorado; sem nenhum válido,
 * `ficha_inexistente`. Profissional da equipe não recebe ficha do dono: sem nenhuma permitida, `so_dono`.
 */
export function abrirFichas(ids: readonly string[], quem: "owner" | "staff" | "unknown"): AbrirResultado {
  const pedidas = [...new Set(ids)].slice(0, MAX_ABERTAS).flatMap((id) => porId.get(id) ?? []);
  if (!pedidas.length) return { ok: false, data: "ficha_inexistente" };
  const permitidas = quem === "staff" ? pedidas.filter((f) => f.quem === "todos") : pedidas;
  if (!permitidas.length) return { ok: false, data: "so_dono" };
  return { ok: true, data: permitidas.map(abrir) };
}

/** Campo a campo, para um campo interno novo na ficha não vazar para o modelo. */
function abrir(f: Ficha): FichaAberta {
  return {
    id: f.id,
    titulo: f.titulo,
    resumo: f.resumo,
    quem: f.quem,
    plano: f.plano,
    ...(f.link ? { link: fichaUrl(f.link) } : {}),
    passos: f.passos,
    ...(f.duvidas ? { duvidas: f.duvidas } : {}),
    ...(f.naoFaz ? { naoFaz: f.naoFaz } : {}),
  };
}
