import PT from "../../../messages/pt-BR/login.json";

/**
 * Teste grátis: uma verdade só para o texto do aviso do login, e a regra de fundadora.
 *
 * Desde 01/01/2027 cada conta nova tem 7 dias de teste antes do plano. A data de cobrança, quando houver, entra em
 * `BILLING_STARTS_AT` (ISO, horário de Brasília), e quem já tinha estúdio antes dela fica como fundadora.
 */
export const BILLING_STARTS_AT: string | null = null;

export const LAUNCH_NOTICE: { readonly title: string; readonly text: string } = {
  title: PT.aviso.titulo,
  text: PT.aviso.texto,
};

/**
 * Fundadora = estúdio criado antes do início da cobrança. Sem data marcada, todo estúdio é fundador.
 * Não grava nada no banco: a data de criação do estúdio já basta, e o preço entra junto com a cobrança.
 */
export function isFounder(tenantCreatedAt: Date, billingStartsAt: string | null = BILLING_STARTS_AT): boolean {
  if (!billingStartsAt) return true;
  return tenantCreatedAt.getTime() < new Date(billingStartsAt).getTime();
}
