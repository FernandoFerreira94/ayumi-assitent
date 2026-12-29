import { asc, eq, isNull, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { aiConversations, aiGuestMessages, appointments, clientFichas, clientLedger, clientPackages, clients, expenseCategories, expenses, messages, professionals, services, tenants } from "@/db/schema";
import { loadAgentConfig } from "@/features/agenda-ia/config";
import { EMOJI_LABEL, TONE_LABEL } from "@/features/agenda-ia/voice";
import { LEVEL_LABEL } from "@/features/agenda-ia/config-rules";
import { receivedCents, serviceLabel } from "@/features/appointments/core";
import { PAYOUT_LABEL } from "@/features/team/payout";
import { paidSales, payMethodOf } from "@/features/sales/core";
import { fichaSummary, parseFicha } from "@/features/fichas/rules";
import { packageSessionsLeft } from "@/features/wallet/rules";
import { todayStr } from "@/lib/dates";
import { toCsv, toCsvGrid } from "./export-csv";
import { buildDespesasDemonstrativo } from "./export-demonstrativo";

export type ExportFiles = {
  clientes: string;
  agendamentos: string;
  despesas: string;
  equipe: string;
  vendas: string;
  agendaAutomatica: string | null;
  pacotes: string | null;
  carteira: string | null;
  fichas: string | null;
};

const LEDGER_LABEL: Record<typeof clientLedger.$inferSelect.kind, string> = {
  payment: "Pagamento",
  refund: "Devolução",
  credit_in: "Crédito",
  credit_use: "Uso de crédito",
  retained: "Retido",
  expire: "Vencido",
  session_grant: "Sessões do pacote",
  session_reserve: "Sessão reservada",
  session_use: "Sessão usada",
  session_return: "Sessão devolvida",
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
      pacotes: await tx
        .select({
          id: clientPackages.id,
          cliente: clients.name,
          pacote: clientPackages.name,
          sessoes: clientPackages.sessionsTotal,
          valorCentavos: clientPackages.priceCents,
          vendidoEm: clientPackages.soldOn,
          valeAte: clientPackages.expiresOn,
          aReceber: clientPackages.awaitingCents,
          canceladoEm: clientPackages.cancelledAt,
        })
        .from(clientPackages)
        .innerJoin(clients, eq(clients.id, clientPackages.clientId))
        .orderBy(asc(clients.name), asc(clientPackages.soldOn)),
      movs: await tx
        .select({
          quando: clientLedger.occurredAt,
          cliente: clients.name,
          kind: clientLedger.kind,
          amountCents: clientLedger.amountCents,
          sessions: clientLedger.sessions,
          forma: clientLedger.method,
          motivo: clientLedger.reason,
          id: clientLedger.id,
          appointmentId: clientLedger.appointmentId,
          reversesId: clientLedger.reversesId,
          clientPackageId: clientLedger.clientPackageId,
          occurredAt: clientLedger.occurredAt,
        })
        .from(clientLedger)
        .innerJoin(clients, eq(clients.id, clientLedger.clientId))
        .orderBy(asc(clientLedger.occurredAt), asc(clientLedger.createdAt)),
      fichas: await tx
        .select({
          quando: clientFichas.createdAt,
          cliente: clients.name,
          kind: clientFichas.kind,
          data: clientFichas.data,
        })
        .from(clientFichas)
        .innerJoin(clients, eq(clients.id, clientFichas.clientId))
        .where(isNull(clients.anonymizedAt))
        .orderBy(asc(clients.name), asc(clientFichas.createdAt)),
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
  const hoje = todayStr(now);
  const csvOuNada = (rows: Record<string, string | number | null>[], cols: string[]) => (rows.length ? toCsv(rows, cols) : null);
  return {
    pacotes: csvOuNada(
      data.pacotes.map((p) => {
        const restantes = packageSessionsLeft(data.movs, p.id);
        const situacao = p.canceladoEm
          ? "Cancelado"
          : p.aReceber != null
            ? "Aguardando pagamento"
            : p.valeAte && p.valeAte < hoje
              ? "Vencido"
              : restantes <= 0
                ? "Usado"
                : "Ativo";
        return {
          cliente: p.cliente,
          pacote: p.pacote,
          sessoes: p.sessoes,
          restantes,
          valor: reais(p.valorCentavos),
          vendido_em: p.vendidoEm,
          vale_ate: p.valeAte,
          situacao,
        };
      }),
      ["cliente", "pacote", "sessoes", "restantes", "valor", "vendido_em", "vale_ate", "situacao"],
    ),
    carteira: csvOuNada(
      data.movs.map((m) => ({
        quando: m.quando.toISOString(),
        cliente: m.cliente,
        tipo: LEDGER_LABEL[m.kind],
        valor: reais(m.amountCents),
        sessoes: m.sessions,
        forma: m.forma,
        motivo: m.motivo,
      })),
      ["quando", "cliente", "tipo", "valor", "sessoes", "forma", "motivo"],
    ),
    fichas: csvOuNada(
      data.fichas.map((f) => {
        const ficha = parseFicha(f.kind, f.data);
        return {
          quando: f.quando.toISOString(),
          cliente: f.cliente,
          tipo: f.kind === "lash" ? "Cílios" : "Coloração",
          resumo: ficha ? fichaSummary(f.kind, ficha) : "",
          dados: JSON.stringify(f.data),
        };
      }),
      ["quando", "cliente", "tipo", "resumo", "dados"],
    ),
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
