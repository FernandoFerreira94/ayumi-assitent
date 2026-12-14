import { inScope, type Scope } from "./offer-scope";
import { sessionValue } from "./rules";

/**
 * Uso do pacote no atendimento (puro, roda no navegador e no servidor): qual pacote a cliente vai usar ao agendar,
 * qual sessão é esta ("3 de 6") e quantas restam. A tela de agendar, o cartão do atendimento e as mensagens de
 * WhatsApp leem daqui, para os três dizerem a mesma coisa.
 */

/** Pacote da cliente com as sessões que restam (o que `packages.clientPackageList` devolve). */
export type PackageOnHand = {
  id: string;
  name: string;
  serviceIds: string[];
  sessionsTotal: number;
  priceCents: number;
  expiresOn: string | null;
  left: number;
  /** 0138: só com estas profissionais (null = salão todo) */
  professionalIds?: Scope;
  /** nomes de quem está no escopo, para a tela explicar (só o que `loadClientPackages` devolve) */
  professionalNames?: string[];
  /**
   * Sessões que o horário pode segurar. Pacote pago: igual a `left`. Pacote vendido por link ainda não pago
   * (sem `session_grant`): sessions_total − reservas + devoluções, para o horário marcado segurar a 1ª sessão.
   */
  usable?: number;
  /** Venda por link ainda não paga (o horário segura a sessão, mas ela só vira paga quando o link cair). */
  pending?: boolean;
};

/** Sessões que o pacote oferece a um novo horário. */
export const sessionsAvailable = (p: Pick<PackageOnHand, "left" | "usable">) => p.usable ?? p.left;

export type PickedSession = {
  clientPackageId: string;
  name: string;
  /** serviços em que a sessão vale */
  serviceIds: string[];
  valueCents: number;
  /** sessões que restam depois desta */
  left: number;
  total: number;
  /** pacote ainda não pago (link): a sessão fica "aguardando pagamento" */
  pending: boolean;
};

/** Pacote com sessão, no prazo, que cobre um dos serviços (sem olhar quem atende). */
const covers = (p: PackageOnHand, serviceIds: readonly string[], day: string) =>
  (p.expiresOn === null || p.expiresOn >= day) && sessionsAvailable(p) > 0 && p.serviceIds.some((id) => serviceIds.includes(id));

/**
 * O pacote que valeria se não fosse o escopo: só quando nenhum outro entra com esta profissional (o agendar explica
 * o porquê). Sem profissional conhecida, o escopo não filtra nada e não há o que avisar.
 */
export function outOfScopePackage<P extends PackageOnHand>(
  pkgs: readonly P[],
  serviceIds: readonly string[],
  day: string,
  professionalId?: string | null,
): P | null {
  if (!professionalId || chooseSession(pkgs, serviceIds, day, professionalId)) return null;
  return pkgs.find((p) => covers(p, serviceIds, day)) ?? null;
}

/**
 * Pacote valendo no dia para um dos serviços (o primeiro da lista, que já vem ordenada pelo que vence antes) e o
 * valor da próxima sessão (preço ÷ sessões; a sobra dos centavos vai na última). null = sem pacote para usar.
 * Pacote fora do escopo de quem atende é ignorado; sem `professionalId` (a tela ainda não sabe quem) não filtra.
 */
export function chooseSession(
  pkgs: readonly PackageOnHand[],
  serviceIds: readonly string[],
  day: string,
  professionalId?: string | null,
): PickedSession | null {
  const pkg = pkgs.find(
    (p) => covers(p, serviceIds, day) && (!professionalId || inScope(p.professionalIds ?? null, professionalId)),
  );
  if (!pkg) return null;
  const avail = sessionsAvailable(pkg);
  const used = pkg.sessionsTotal - avail;
  return {
    clientPackageId: pkg.id,
    name: pkg.name,
    serviceIds: pkg.serviceIds,
    valueCents: sessionValue(pkg.priceCents, pkg.sessionsTotal, Math.min(used, pkg.sessionsTotal - 1)),
    left: avail - 1,
    total: pkg.sessionsTotal,
    pending: pkg.pending === true,
  };
}

/**
 * Total do atendimento com a sessão do pacote: a sessão cobre 1 serviço do pacote (o mais caro entre os agendados)
 * e entra pelo valor da sessão, já pago. `owed` = o que a cliente ainda paga.
 */
export function totalWithSession(
  pricedTotal: number,
  booked: readonly { id: string; priceCents: number }[],
  pick: PickedSession | null,
): { totalCents: number; owedCents: number } {
  if (!pick) return { totalCents: pricedTotal, owedCents: pricedTotal };
  const covered = Math.max(0, ...booked.filter((x) => pick.serviceIds.includes(x.id)).map((x) => x.priceCents));
  const totalCents = Math.max(0, pricedTotal - covered + pick.valueCents);
  return { totalCents, owedCents: totalCents - pick.valueCents };
}

/** Sessão de pacote usada num atendimento: "sessão 3 de 6", com quantas restam no pacote hoje. */
export type SessionUse = { name: string; n: number; total: number; left: number; /** restante do pacote a receber */ due?: number };

/** Lê o JSON que `packages.sessionUseSql` devolve; null quando o atendimento não segura sessão de pacote. */
export function parseSessionUse(raw: unknown): SessionUse | null {
  const v = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
  if (!v || !v.held) return null;
  const total = Number(v.total);
  const n = Number(v.n);
  if (!Number.isFinite(total) || !Number.isFinite(n) || total < 1 || n < 1) return null;
  const due = Number(v.due);
  return {
    name: String(v.name ?? ""),
    n: Math.min(n, total),
    total,
    left: Math.max(0, Number(v.left) || 0),
    ...(due > 0 ? { due } : {}),
  };
}

/** Linha sutil na mensagem de WhatsApp (sem valores nem nome do pacote): "✨ Sessão 3 de 6 do seu pacote". */
export const sessionMessageLine = (u: Pick<SessionUse, "n" | "total">) =>
  u.total > 1 && u.n === u.total ? "✨ Última sessão do seu pacote" : `✨ Sessão ${u.n} de ${u.total} do seu pacote`;

/** "Sessão 3 de 6 · restam 3" (cartão e agendar). */
export const sessionUseText = (u: Pick<SessionUse, "n" | "total" | "left">) =>
  `Sessão ${u.n} de ${u.total} · ${u.left === 0 ? "não restam mais" : `resta${u.left === 1 ? "" : "m"} ${u.left}`}`;
