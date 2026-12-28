import { asc, eq, isNull, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { aiConversations, aiGuestMessages, appointments, clients, expenseCategories, expenses, messages, professionals, services, tenants } from "@/db/schema";
import { loadAgentConfig } from "@/features/agenda-ia/config";
import { EMOJI_LABEL, TONE_LABEL } from "@/features/agenda-ia/voice";
import { LEVEL_LABEL } from "@/features/agenda-ia/config-rules";
import { receivedCents, serviceLabel } from "@/features/appointments/core";
import { PAYOUT_LABEL } from "@/features/team/payout";
import { paidSales, payMethodOf } from "@/features/sales/core";
import { toCsv, toCsvGrid } from "./export-csv";
import { buildDespesasDemonstrativo } from "./export-demonstrativo";

export type ExportFiles = {
  clientes: string;
  agendamentos: string;
  despesas: string;
  equipe: string;
  vendas: string;
  agendaAutomatica: string | null;
};

/** Planilhas CSV só com os dados deste estúdio (LGPD, portabilidade). A da Agenda automática só vem se houver uso. */
export async function exportTenantData(tenantId: string, now = new Date()): Promise<ExportFiles> {
  const data = await withTenant(tenantId, async (tx) => {
    const [salon] = await tx
      .select({
        name: tenants.name,
        ownerName: tenants.ownerName,
        businessPhone: tenants.businessPhone,
        segments: tenants.segments,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    return {
      salon,
      cli: await tx
        .select({
          nome: clients.name,
          telefone: clients.phoneE164,
          instagram: clients.instagram,
          email: clients.email,
          observacoes: clients.notes,
        })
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
      equipe: await tx
        .select({
          nome: professionals.displayName,
          comoRecebe: professionals.payoutMethod,
          dadosDePagamento: professionals.payoutDetails,
        })
        .from(professionals)
        .orderBy(asc(professionals.position), asc(professionals.createdAt)),
      vendas: await paidSales(tx, [new Date(0), new Date("9999-01-01")]),
      ia: await loadAgentConfig(tx, tenantId),
      iaMsgs: [
        ...(await tx
          .select({ em: messages.createdAt, contato: clients.name, texto: messages.body, quem: sql<string>`'IA'` })
          .from(messages)
          .innerJoin(clients, eq(clients.id, messages.clientId))
          .where(eq(messages.kind, "ai"))),
        // Quem ainda não é cliente só existe aqui: vai a conversa inteira
        ...(await tx
          .select({
            em: aiGuestMessages.createdAt,
            contato: aiConversations.phone,
            texto: aiGuestMessages.body,
            quem: sql<string>`case ${aiGuestMessages.direction} when 'in' then 'Contato' else 'IA' end`,
          })
          .from(aiGuestMessages)
          .innerJoin(aiConversations, eq(aiConversations.id, aiGuestMessages.conversationId))),
      ].sort((a, b) => a.em.getTime() - b.em.getTime()),
      desp: await tx
        .select({
          data: expenses.spentOn,
          valorCentavos: expenses.amountCents,
          categoria: expenses.category,
          nota: expenses.note,
        })
        .from(expenses)
        .orderBy(asc(expenses.spentOn)),
      cats: await tx
        .select({
          id: expenseCategories.id,
          name: expenseCategories.name,
          tint: expenseCategories.tint,
          icon: expenseCategories.icon,
        })
        .from(expenseCategories),
    };
  });
  const { ia, iaMsgs } = data;
  const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  return {
    clientes: toCsv(data.cli, ["nome", "telefone", "email", "observacoes"]),
    // Só a parte dos produtos; a do serviço já está nos agendamentos
    vendas: toCsv(
      data.vendas.map((v) => ({
        data: v.paidAt.toISOString(),
        cliente: v.clientName ?? "Venda avulsa",
        produtos: v.summary,
        valor: reais(v.cents),
        forma: payMethodOf(v.method),
      })),
      ["data", "cliente", "produtos", "valor", "forma"],
    ),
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
    // Como a dona paga cada profissional (chave Pix, conta): dado dela, sai junto com o resto (LGPD)
    equipe: toCsv(
      data.equipe.map((e) => ({
        nome: e.nome,
        comoRecebe: e.comoRecebe ? PAYOUT_LABEL[e.comoRecebe] : "",
        dadosDePagamento: e.dadosDePagamento ?? "",
      })),
      ["nome", "comoRecebe", "dadosDePagamento"],
    ),
    agendaAutomatica:
      ia.enabled || iaMsgs.length
        ? toCsvGrid([
            ["Agenda automática", ia.enabled ? "Ligada" : "Desligada"],
            ["Atender quem não está cadastrado", ia.guestsOn ? "Sim" : "Não"],
            ["Agendar", LEVEL_LABEL[ia.levels.book]],
            ["Remarcar", LEVEL_LABEL[ia.levels.reschedule]],
            ["Cancelar", LEVEL_LABEL[ia.levels.cancel]],
            ["Jeito de falar", TONE_LABEL[ia.tone]],
            ["Emojis", EMOJI_LABEL[ia.emoji]],
            ["Minhas regras", ia.rules],
            ["Regras ligadas", ia.rulesOn ? "Sim" : "Não"],
            [],
            ["quando", "contato", "quem", "mensagem"],
            ...iaMsgs.map((m) => [m.em.toISOString(), m.contato, m.quem, m.texto]),
          ])
        : null,
    despesas: buildDespesasDemonstrativo({
      studio: data.salon?.name ?? "",
      ownerName: data.salon?.ownerName ?? null,
      businessPhone: data.salon?.businessPhone ?? null,
      segments: data.salon?.segments ?? [],
      now,
      doneStartsAt: data.ag.filter((a) => a.status === "done").map((a) => a.inicio),
      expenses: data.desp.map((d) => ({
        spentOn: d.data,
        amountCents: d.valorCentavos,
        category: d.categoria,
        note: d.nota,
      })),
      categories: data.cats,
      receitaCents:
        receivedCents(data.ag.map((a) => ({ priceCents: a.valorCentavos, status: a.status }))) +
        data.vendas.reduce((t, v) => t + v.cents, 0),
    }),
  };
}
