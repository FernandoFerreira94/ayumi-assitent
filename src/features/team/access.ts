import type { Role } from "./permissions";

/**
 * Telas que cada papel enxerga. Função pura: o menu esconde o item e a página redireciona.
 * Profissional (D5, vê só o próprio faturamento e a própria agenda): sem Financeiro do salão, WhatsApp, Mensagens,
 * Pagamentos (sinal e crédito do salão) e Equipe; sem Planos (vendas de pacotes), Agendamentos (todos do salão,
 * com sinal e pagamento), Serviços (receita do mês por serviço) e Vagas (horários do salão todo). A visão de ano
 * do Calendário fica em `canOpenYearView`.
 */
const HIDDEN_FOR_PROFESSIONAL = [
  "/financeiro",
  "/planos",
  "/agendamentos",
  "/servicos",
  "/vagas",
  "/ajustes/whatsapp",
  "/ajustes/mensagens",
  "/ajustes/pagamentos",
  "/ajustes/equipe",
] as const;

/** Caminho (ou filho dele) que o papel não abre. */
export function canOpenPath(role: Role, pathname: string): boolean {
  if (role !== "professional") return true;
  return !HIDDEN_FOR_PROFESSIONAL.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Visão de ano do Calendário (contagem do salão todo no ano): só dona e gerente. */
export const canOpenYearView = (role: Role) => role !== "professional";

/** Serviços: dona e gerente editam; profissional só visualiza. */
export const canEditServices = (role: Role) => role === "owner" || role === "admin";
