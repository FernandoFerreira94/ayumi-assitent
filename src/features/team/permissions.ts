/**
 * Quem pode o quê no salão. Função pura: as actions consultam aqui e o RLS continua só por salão,
 * então o isolamento entre profissionais do mesmo salão é regra de app (testada em tests/db).
 *
 * - owner: tudo, inclusive plano/cobrança e excluir o salão.
 * - admin (Gerente, segmento 1): equipe (convidar, horários), agenda de todas, clientes e serviços. Sem dinheiro do
 *   salão (financeiro, carteira), Ajustes do salão, vínculo/comissão, Recursos, plano nem excluir o salão.
 * - professional (D5): edita só a própria agenda (atendimentos, bloqueios, expediente), vê e edita os clientes
 *   do salão, vê só o próprio faturamento; só visualiza serviços; sem Ajustes do salão, financeiro do salão, equipe nem plano. Gerencia o próprio calendário (calendar.own).
 * - reception (balcão): agenda de todas, clientes e registrar pagamento. Nenhum número do salão.
 */

export const ROLES = ["owner", "admin", "professional", "reception"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  /** Atendimento, bloqueio, expediente e listas de vagas de UMA profissional (alvo = a dona da agenda). */
  "agenda.edit",
  "clients.manage",
  "services.manage",
  /** Marcar o atendimento como pago (alvo = a profissional dele). */
  "payment.register",
  /** Despesas e números do salão todo. */
  "finance.salon",
  /** Faturamento de uma profissional (alvo = ela). */
  "finance.own",
  /** Ajustes do salão: perfil, WhatsApp, calendários, mensagens, avisos, IA, Google, exportar dados. */
  "salon.settings",
  /** Link do calendário, iCloud e Google de UMA profissional (alvo = ela): a profissional gerencia o próprio. */
  "calendar.own",
  /** Equipe: criar/editar/desativar profissionais e convidar. */
  "team.manage",
  /** Vínculo, comissão, onde cai o dinheiro e papel de quem já entrou: só a dona. */
  "team.terms",
  /** Ajustes > Recursos (comissão automática, o que a profissional vê...): só a dona. */
  "salon.features",
  /** Fechar o período, ver e pagar a equipe toda: só a dona. */
  "payroll.manage",
  /** Fechamento de UMA profissional (alvo = ela): a profissional vê só o próprio. */
  "payroll.own",
  "billing.manage",
  "salon.delete",
] as const;
export type Action = (typeof ACTIONS)[number];

export type Context = {
  /** Profissional ligada ao login de quem pede (null se o login não atende). */
  ownProfessionalId?: string | null;
  /** Dona do que está sendo mexido; null = salão todo (ex.: feriado). */
  targetProfessionalId?: string | null;
};

/** Login atual, como `requireTenant()` devolve. */
export type Actor = { role: Role; professionalId: string | null };

/** O que a gerente pode (qualquer alvo): o resto é da dona. */
const ADMIN_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  "team.manage",
  "agenda.edit",
  "clients.manage",
  "services.manage",
  "finance.own",
  "calendar.own",
  "payment.register",
]);

const RECEPTION_ACTIONS: ReadonlySet<Action> = new Set<Action>(["agenda.edit", "clients.manage", "payment.register"]);

export function can(role: Role, action: Action, ctx: Context = {}): boolean {
  if (role === "owner") return true;
  if (role === "admin") return ADMIN_ACTIONS.has(action);
  if (role === "reception") return RECEPTION_ACTIONS.has(action);
  if (role !== "professional") return false;
  switch (action) {
    case "clients.manage":
      return true;
    case "agenda.edit":
    case "payment.register":
    case "finance.own":
    case "calendar.own":
    case "payroll.own":
      // Só o que é dela: sem profissional ligada ao login, ou alvo do salão todo/de outra, nega.
      return ctx.ownProfessionalId != null && ctx.targetProfessionalId === ctx.ownProfessionalId;
    default:
      return false;
  }
}

/** `can` para quem chama de uma action: `canAs(await requireTenant(), "salon.settings")`. */
export const canAs = (actor: Actor, action: Action, targetProfessionalId?: string | null) =>
  can(actor.role, action, { ownProfessionalId: actor.professionalId, targetProfessionalId });

/**
 * Agenda que a pessoa mexe quando não escolhe uma: a da profissional dela (papel professional).
 * Owner e admin retornam undefined e seguem a profissional padrão do salão, como sempre foi.
 */
export const ownAgendaId = (actor: Actor): string | undefined =>
  actor.role === "professional" ? (actor.professionalId ?? undefined) : undefined;

/**
 * Agenda do Ajustes › Expediente: a ligada ao login, qualquer que seja o papel. Sem agenda (gerente que não atende),
 * undefined segue a profissional padrão do salão.
 */
export const hoursAgendaId = (actor: Actor): string | undefined => actor.professionalId ?? undefined;
