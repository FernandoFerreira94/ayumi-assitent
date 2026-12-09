import type { TemplateView } from "./views";

/**
 * Pacote à venda para oferecer no passo "Qual serviço?": só os que estão valendo (`running`) e cobrem o serviço.
 * Havendo vários, o de maior economia por sessão; empate, o mais barato. null = nada a oferecer.
 */
export function offerForService(templates: readonly TemplateView[], serviceId: string): TemplateView | null {
  const perSession = (t: TemplateView) => t.saveCents / Math.max(1, t.sessionsTotal);
  let best: TemplateView | null = null;
  for (const t of templates) {
    if (t.status !== "running" || !t.serviceIds.includes(serviceId)) continue;
    if (
      !best ||
      perSession(t) > perSession(best) ||
      (perSession(t) === perSession(best) && t.pricedCents < best.pricedCents)
    )
      best = t;
  }
  return best;
}
