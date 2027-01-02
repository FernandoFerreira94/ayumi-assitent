import { balao, type TourStep } from "./steps";

/** Páginas que têm um tour próprio de 2 balões (abre na primeira visita, depois que o tour do app foi visto). */
export type PageTourId = "financeiro" | "clientes" | "pagamentos-equipe";

export const PAGE_TOURS: Record<PageTourId, TourStep[]> = {
  financeiro: [balao("finResumo", '[data-tour="fin-resumo"]'), balao("finDespesa", '[data-tour="fin-despesa"]')],
  clientes: [balao("cliTrazer", '[data-tour="cli-trazer"]'), balao("cliBusca", '[data-tour="cli-busca"]')],
  "pagamentos-equipe": [balao("pagResumo", '[data-tour="pag-resumo"]'), balao("pagProximos", '[data-tour="pag-proximos"]')],
};

/** Ids vêm do cliente (server action): só os conhecidos entram no banco. */
export function isPageTourId(id: unknown): id is PageTourId {
  return typeof id === "string" && Object.hasOwn(PAGE_TOURS, id);
}
