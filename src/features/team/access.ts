import { can, type Role } from "./permissions";
import type { Bond } from "./terms";

/**
 * Telas que cada papel enxerga. Função pura: o menu esconde o item e a página redireciona.
 * Profissional (D5, vê só o próprio faturamento e a própria agenda): sem Financeiro do salão, WhatsApp, Mensagens,
 * Pagamentos (sinal e crédito do salão), Equipe, Recursos e Gestão (números do salão); sem Agendamentos (todos do
 * salão, com sinal e pagamento) e Serviços (receita do mês por serviço). Vagas abre, mas só com as dela. Planos
 * depende do contrato dela (`canOpenPlans`) e a visão de ano do Calendário fica em `canOpenYearView`.
 */
const HIDDEN_FOR_PROFESSIONAL = [
  "/financeiro",
  "/agendamentos",
  "/servicos",
  "/produtos",
  "/ajustes/whatsapp",
  "/ajustes/mensagens",
  "/pagamentos",
  "/ajustes/pagamentos",
  "/ajustes/agendamento",
  "/ajustes/plano",
  "/equipe",
  "/recursos",
  "/gestao",
  "/meu-caixa",
] as const;

/** "Meus serviços" e "Meus números" são da profissional; dona e gerente usam /servicos e /gestao. */
const ONLY_PROFESSIONAL = "/meus-servicos";
const MY_NUMBERS = "/meus-numeros";

/**
 * Gerente (segmento 1): sem dinheiro do salão (Financeiro, Planos, Pagamentos) e sem Ajustes do salão
 * (WhatsApp, Mensagens, Recursos). Agenda de todas, Agendamentos, Serviços (sem a receita), Vagas, Equipe e Expediente.
 */
const HIDDEN_FOR_ADMIN = [
  "/financeiro",
  "/planos",
  "/ajustes/whatsapp",
  "/ajustes/mensagens",
  "/pagamentos",
  "/ajustes/pagamentos",
  "/ajustes/agendamento",
  "/ajustes/plano",
  "/recursos",
  "/meu-caixa",
  ONLY_PROFESSIONAL,
  MY_NUMBERS,
] as const;

/** Recepção (balcão): nada com número do salão (inclusive Produtos, que mostra o vendido no mês) nem equipe. */
const HIDDEN_FOR_RECEPTION = [
  ...HIDDEN_FOR_ADMIN.filter((p) => p !== "/meu-caixa"),
  "/produtos",
  "/equipe",
  "/gestao",
] as const;

const HIDDEN: Partial<Record<Role, readonly string[]>> = {
  // Meu caixa é o caixa do balcão: a dona vê tudo no Financeiro
  owner: ["/meu-caixa", ONLY_PROFESSIONAL, MY_NUMBERS],
  professional: HIDDEN_FOR_PROFESSIONAL,
  admin: HIDDEN_FOR_ADMIN,
  reception: HIDDEN_FOR_RECEPTION,
};

/** Caminho (ou filho dele) que o papel não abre. Aceita href com `?aba=...` ou `#`: só o caminho conta. */
export function canOpenPath(role: Role, pathname: string): boolean {
  const hidden = HIDDEN[role] ?? [];
  const path = pathname.split(/[?#]/)[0];
  return !hidden.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * Planos: a dona sempre; a profissional só com a chave do contrato (`ownsOffers`, ver `offerActorOf`); a gerente
 * nunca. A página e o menu usam esta regra, que o `canOpenPath` sozinho não alcança (a chave é de cada uma).
 */
export const canOpenPlans = (role: Role, ownsOffers: boolean) =>
  role === "owner" || (role === "professional" && ownsOffers);

/** Dinheiro do salão nas telas que todos abrem (caixas do Painel, receita por serviço, gasto da cliente): só a dona. */
export const canSeeMoney = (role: Role) => role === "owner";

/**
 * Ganhos do dia no topo do Painel: a dona vê os do salão e a profissional os dela (a agenda já vem só com os
 * atendimentos dela). Gerente e recepção não recebem os valores.
 */
export const canSeeDayMoney = (role: Role) => role === "owner" || role === "professional";

/**
 * Controles do salão nas telas que todos abrem (iCloud em Calendários, perfil e endereço do salão, contatos do
 * Google, localização do salão): só quem tem `salon.settings` (a dona). Os outros nem veem o controle.
 */
export const canEditSalon = (role: Role) => can(role, "salon.settings");

/** "Não precisa" na folha do retorno (`skipReturn`): só a dona, igual a `finance.salon`. */
export const canSkipReturn = (role: Role) => can(role, "finance.salon");

/** Visão de ano do Calendário (contagem do salão todo no ano): só dona e gerente. */
export const canOpenYearView = (role: Role) => role !== "professional";

/**
 * Expediente da própria agenda: a CLT segue o horário que o estúdio define (a dona ou a gerente mexem pela Equipe).
 * Parceria e aluguel decidem o próprio. Só olha a profissional; os outros papéis não passam por esta regra.
 */
export const canEditOwnHours = (role: Role, bond: Bond | null) => !(role === "professional" && bond === "employee");

/** Serviços: dona e gerente editam; profissional só visualiza. */
export const canEditServices = (role: Role) => role === "owner" || role === "admin";

/**
 * Gerentes e recepção sem agenda própria ("não atende") para a lista da Equipe: só nome e papel. O id do login fica no
 * servidor (a gerente também abre a Equipe e nunca recebe ids de outros logins).
 */
export function managerRows(
  members: { userId: string; role: Role; professionalId: string | null; name: string | null }[],
): { name: string; role: "admin" | "reception" }[] {
  return members.flatMap((m) =>
    (m.role === "admin" || m.role === "reception") && !m.professionalId
      ? [{ name: m.name ?? (m.role === "admin" ? "Gerente" : "Recepção"), role: m.role }]
      : [],
  );
}
