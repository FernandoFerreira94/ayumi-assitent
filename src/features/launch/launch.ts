/**
 * Lançamento grátis: uma verdade só para o texto do aviso e para a regra de fundadora.
 *
 * Grátis até 31/12/2026 e, a partir de 01/01/2027, 7 dias de teste antes do plano (decisão do Fernando, 09/12/2026, e 7 dias desde 17/12/2026;
 * a promessa de preço de fundadora saiu do aviso). A data de cobrança, quando houver, entra em
 * `BILLING_STARTS_AT` (ISO, horário de Brasília), o aviso passa a mostrar a data e quem já tinha
 * estúdio antes dela fica como fundadora.
 */
export const BILLING_STARTS_AT: string | null = null;

export const LAUNCH_NOTICE = {
  title: "Grátis até 31/12",
  text: "Até 31 de dezembro o Bubbly é grátis, sem cartão. A partir de 1º de janeiro você tem 7 dias de teste grátis e, depois deles, escolhe um plano para continuar.",
} as const;

/**
 * Fundadora = estúdio criado antes do início da cobrança. Sem data marcada, todo estúdio é fundador.
 * Não grava nada no banco: a data de criação do estúdio já basta, e o preço entra junto com a cobrança.
 */
export function isFounder(tenantCreatedAt: Date, billingStartsAt: string | null = BILLING_STARTS_AT): boolean {
  if (!billingStartsAt) return true;
  return tenantCreatedAt.getTime() < new Date(billingStartsAt).getTime();
}
