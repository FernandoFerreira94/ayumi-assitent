import type { TourStep } from "./steps";

/** Páginas que têm um tour próprio de 2 balões (abre na primeira visita, depois que o tour do app foi visto). */
export type PageTourId = "financeiro" | "clientes" | "pagamentos-equipe";

const next = (target: string, title: string, text: string): TourStep => ({ target, title, text, advance: "next" });

export const PAGE_TOURS: Record<PageTourId, TourStep[]> = {
  financeiro: [
    next('[data-tour="fin-resumo"]', "Seu mês em um número", "Ganhos menos despesas, já calculado."),
    next('[data-tour="fin-despesa"]', "Gastou? Lance aqui", "O saldo se ajusta sozinho."),
  ],
  clientes: [
    next('[data-tour="cli-trazer"]', "Traga seus clientes", "Do celular, do Google ou um por um."),
    next('[data-tour="cli-busca"]', "Ache em segundos", "Procure por nome ou telefone."),
  ],
  "pagamentos-equipe": [
    next('[data-tour="pag-resumo"]', "Quanto pagar à equipe", "O total em aberto e o que vence na semana."),
    next('[data-tour="pag-proximos"]', "Toque no nome para pagar", "Confira o período e registre o pagamento."),
  ],
};

/** Ids vêm do cliente (server action): só os conhecidos entram no banco. */
export function isPageTourId(id: unknown): id is PageTourId {
  return typeof id === "string" && Object.hasOwn(PAGE_TOURS, id);
}
