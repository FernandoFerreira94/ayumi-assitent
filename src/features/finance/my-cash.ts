import { and, desc, eq, gt, gte, lt, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Tx } from "@/db/client";
import { appointments, clientLedger, clients, professionals, services } from "@/db/schema";
import type { PaymentMethod } from "@/features/appointments/payment";
import { dayRange } from "@/lib/dates";

export type CashMethod = PaymentMethod | "outro";

export type MyCash = {
  totalCents: number;
  byMethod: Record<CashMethod, number>;
  items: {
    id: string;
    clientName: string;
    label: string;
    at: Date;
    method: CashMethod;
    professionalName: string | null;
    amountCents: number;
  }[];
};

/**
 * "Meu caixa": o dinheiro que este login registrou no dia, direto do extrato (sinal pago por outra pessoa não
 * entra; pagamento desmarcado sai). Nunca soma o que os outros receberam.
 */
export async function myCashToday(tx: Tx, userId: string, day: string): Promise<MyCash> {
  const [from, to] = dayRange(day);
  const reversal = alias(clientLedger, "reversal");
  const rows = await tx
    .select({
      id: clientLedger.id,
      clientName: clients.name,
      serviceName: services.name,
      at: clientLedger.occurredAt,
      method: clientLedger.method,
      professionalName: professionals.displayName,
      amountCents: clientLedger.amountCents,
    })
    .from(clientLedger)
    .innerJoin(clients, eq(clients.id, clientLedger.clientId))
    .leftJoin(appointments, eq(appointments.id, clientLedger.appointmentId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(
      and(
        eq(clientLedger.createdBy, userId),
        eq(clientLedger.kind, "payment"),
        gt(clientLedger.amountCents, 0),
        gte(clientLedger.occurredAt, from),
        lt(clientLedger.occurredAt, to),
        notExists(tx.select({ one: sql`1` }).from(reversal).where(eq(reversal.reversesId, clientLedger.id))),
      ),
    )
    .orderBy(desc(clientLedger.occurredAt));

  const byMethod: MyCash["byMethod"] = { pix: 0, dinheiro: 0, cartao: 0, outro: 0 };
  const items = rows.map((r) => {
    const method: CashMethod = r.method ?? "outro";
    byMethod[method] += r.amountCents;
    return {
      id: r.id,
      clientName: r.clientName,
      label: r.serviceName ?? "Pacote ou venda",
      at: r.at,
      method,
      professionalName: r.professionalName,
      amountCents: r.amountCents,
    };
  });
  return { totalCents: items.reduce((t, i) => t + i.amountCents, 0), byMethod, items };
}
