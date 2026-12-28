import "server-only";
import { count, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, professionals, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import type { Status } from "@/features/appointments/schema";
import { lockTenant } from "@/features/blocks/core";
import { autoDonePaidCents, paidCentsSql, temSessaoReservada } from "@/features/wallet/core";
import type { Outcome } from "@/features/wallet/rules";

class Desfaz {
  constructor(readonly valor: unknown) {}
}

/**
 * Roda `fn` num savepoint e sempre desfaz. Devolve o resultado de `fn`.
 * Só serve para quem grava apenas no banco: efeito externo (Google, WhatsApp, fila) não volta.
 */
export async function ensaio<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T> {
  return tx
    .transaction(async (sp) => {
      throw new Desfaz(await fn(sp));
    })
    .catch((e) => {
      if (e instanceof Desfaz) return e.valor as T;
      throw e;
    });
}

export type Horario = {
  id: string;
  clientId: string;
  clientName: string;
  service: string;
  professionalId: string | null;
  /** Só em conta com 2 ou mais profissionais ativos */
  professional: string | null;
  startsAt: string;
  endsAt: string;
  status: Status;
  priceCents: number;
  paidCents: number;
  temPacote: boolean;
  /** Recebimento lançado ao concluir: sair de "concluído" o desfaz (mesmo filtro da anulação). */
  baixaCents: number;
  awaitingOwner: boolean;
  hasPhone: boolean;
  /** Respondeu SAIR: nada é enviado */
  optedOut: boolean;
  cancelNoticeOn: boolean;
};

/** Lê o atendimento e o trava (for update) até o fim da transação. */
export async function lerHorario(tx: Tx, id: string): Promise<Horario | null> {
  const [t] = await tx.select({ id: tenants.id, cancelNotice: tenants.cancelNotice }).from(tenants);
  if (!t) return null;
  // A trava do estúdio vem antes da linha, a mesma ordem de mover e editar: ao contrário, daria deadlock
  await lockTenant(tx, t.id);
  const [travado] = await tx.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, id)).for("update");
  if (!travado) return null;
  // Outro comando depois da trava: a soma do extrato precisa enxergar o pagamento que entrou enquanto ela esperava
  const [a] = await tx
    .select({
      clientId: appointments.clientId,
      clientName: clients.name,
      phone: clients.phoneE164,
      optedOutAt: clients.optedOutAt,
      service: serviceLabel,
      professionalId: appointments.professionalId,
      professional: professionals.displayName,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      priceCents: appointments.priceCents,
      paidCents: paidCentsSql,
      awaitingOwner: appointments.awaitingOwner,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, id));
  if (!a) return null;
  const [team] = await tx.select({ n: count() }).from(professionals).where(eq(professionals.active, true));
  const { phone, optedOutAt, professional, startsAt, endsAt, ...rest } = a;
  return {
    ...rest,
    id,
    professional: (team?.n ?? 0) >= 2 ? professional : null,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    hasPhone: !!phone,
    optedOut: !!optedOutAt,
    temPacote: await temSessaoReservada(tx, id),
    baixaCents: a.status === "done" ? await autoDonePaidCents(tx, id) : 0,
    cancelNoticeOn: t.cancelNotice,
  };
}

// Cliente e profissional vão pelo id: a tela mostra os dois, e trocar só um deles não muda o resto
const parteDoHorario = (h: Horario) =>
  JSON.stringify([h.status, h.startsAt, h.endsAt, h.clientId, h.professionalId, h.service, h.priceCents, h.paidCents]) +
  // O JSON escapa quebra de linha: ela separa as duas partes sem ambiguidade
  "\n";

/** Retrato do que o resumo mostrou: se qualquer item mudar até o toque final, nada é feito. */
export function seloDe(h: Horario, wallet: Outcome | null): string {
  return parteDoHorario(h) + JSON.stringify(wallet && [wallet.toCredit, wallet.retained, wallet.sessionBack]);
}

/** O horário ainda é o do resumo? Dá para conferir antes de gravar, sem saber o destino do dinheiro. */
export const mesmoHorario = (h: Horario, selo: string): boolean => selo.startsWith(parteDoHorario(h));

export type ConferenciaHorario = { horario: Horario; wallet: Outcome | null; selo: string };
