import { asc, eq, isNull } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments, clients, expenses, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { toCsv } from "./export-csv";

export type ExportFiles = { clientes: string; agendamentos: string; despesas: string };

/** Três planilhas CSV só com os dados deste estúdio (LGPD, portabilidade). */
export async function exportTenantData(tenantId: string): Promise<ExportFiles> {
  const data = await withTenant(tenantId, async (tx) => ({
    cli: await tx
      .select({ nome: clients.name, telefone: clients.phoneE164, email: clients.email, observacoes: clients.notes })
      .from(clients)
      .where(isNull(clients.anonymizedAt))
      .orderBy(asc(clients.name)),
    ag: await tx
      .select({
        inicio: appointments.startsAt,
        cliente: clients.name,
        servicos: serviceLabel,
        valorCentavos: appointments.priceCents,
        status: appointments.status,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .orderBy(asc(appointments.startsAt)),
    desp: await tx
      .select({ data: expenses.spentOn, valorCentavos: expenses.amountCents, categoria: expenses.category, nota: expenses.note })
      .from(expenses)
      .orderBy(asc(expenses.spentOn)),
  }));
  const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  return {
    clientes: toCsv(data.cli, ["nome", "telefone", "email", "observacoes"]),
    agendamentos: toCsv(
      data.ag.map((a) => ({
        inicio: a.inicio.toISOString(),
        cliente: a.cliente,
        servicos: a.servicos,
        valor: reais(a.valorCentavos),
        status: a.status,
      })),
      ["inicio", "cliente", "servicos", "valor", "status"],
    ),
    despesas: toCsv(
      data.desp.map((d) => ({ data: String(d.data), valor: reais(d.valorCentavos), categoria: d.categoria, nota: d.nota })),
      ["data", "valor", "categoria", "nota"],
    ),
  };
}
