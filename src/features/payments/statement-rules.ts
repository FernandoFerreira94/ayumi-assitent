/**
 * Página Pagamentos (versão A, "Extrato do mês"): regras puras do extrato. O banco entrega as linhas
 * (extrato da carteira, cobranças do Mercado Pago e sinais pedidos pelo Pix próprio); aqui viram movimentos,
 * totais, filtros e grupos por dia. Sem banco, sem relógio escondido: `now` vem de fora.
 */
import { addDays, todayStr } from "@/lib/dates";

export type MoveKind = "paid" | "waiting" | "expired" | "refund";
/** De onde veio: Mercado Pago, comprovante conferido, marcado à mão, baixa ao concluir, pacote, crédito avulso, Pix próprio pedido. */
export type MoveSource = "mercadopago" | "proof" | "manual" | "done" | "package" | "credit" | "pix_key" | "sale";
export type PayMethod = "pix" | "cartao" | "dinheiro";

export type PayMove = {
  id: string;
  kind: MoveKind;
  source: MoveSource;
  method: PayMethod | null;
  cents: number;
  /** Quando aconteceu: pago/estornado = data do movimento; aguardando/vencido = quando o pedido saiu. */
  at: Date;
  clientId: string;
  clientName: string;
  appointmentId: string | null;
  service: string | null;
  startsAt: Date | null;
  /** O que falta pagar no dia (só com atendimento). */
  restCents: number | null;
  /** Prazo do link (aguardando/vencido pelo Mercado Pago). */
  expiresAt: Date | null;
  reason: string | null;
  /** Comprovante aceito do horário (imagem em /api/deposit-proofs/<id>, some em 90 dias). */
  proofId: string | null;
  /** Só na venda de produtos (`source: "sale"`), para abrir o detalhe dela. */
  saleId?: string;
  /** Aguardando/vencido pelo Mercado Pago: era o link do sinal ou o do restante (ausente = sinal). */
  chargeKind?: "deposit" | "balance" | "package" | "package_balance";
};

export type LedgerRow = {
  id: string;
  kind: "payment" | "refund";
  cents: number;
  method: PayMethod | null;
  reason: string | null;
  externalId: string | null;
  clientPackageId: string | null;
  appointmentId: string | null;
  occurredAt: Date;
};

export const AUTO_DONE = "Recebido ao concluir";

/** Origem de um pagamento/devolução do extrato. `proofAppointments` = horários com comprovante aceito. */
export function ledgerSource(r: LedgerRow, proofAppointments: ReadonlySet<string>): MoveSource {
  if (r.externalId?.startsWith("mp:")) return "mercadopago";
  if (r.clientPackageId) return "package";
  if (r.reason === AUTO_DONE) return "done";
  if (!r.appointmentId) return "credit";
  if (proofAppointments.has(r.appointmentId)) return "proof";
  return "manual";
}

/** Cobrança online ainda sem pagamento: aguardando enquanto o link vale; vencida depois. Pago/estorno vêm do extrato. */
export function chargeKind(status: string, expiresAt: Date, now: Date): "waiting" | "expired" | null {
  if (status === "expired") return "expired";
  if (status === "open") return expiresAt > now ? "waiting" : "expired";
  return null;
}

export type Totals = {
  receivedCents: number;
  paidCount: number;
  viaMp: number;
  waitingCents: number;
  waitingCount: number;
  refundCents: number;
  refundCount: number;
  expiredCount: number;
};

/** Números do topo. Recebido = pagamentos − devoluções (o "Entrou no caixa" do Financeiro, só destes movimentos). */
export function statementTotals(moves: readonly PayMove[]): Totals {
  const t: Totals = {
    receivedCents: 0,
    paidCount: 0,
    viaMp: 0,
    waitingCents: 0,
    waitingCount: 0,
    refundCents: 0,
    refundCount: 0,
    expiredCount: 0,
  };
  for (const m of moves) {
    if (m.kind === "paid") {
      t.receivedCents += m.cents;
      t.paidCount += 1;
      if (m.source === "mercadopago") t.viaMp += 1;
    } else if (m.kind === "refund") {
      t.receivedCents -= m.cents;
      t.refundCents += m.cents;
      t.refundCount += 1;
    } else if (m.kind === "waiting") {
      t.waitingCents += m.cents;
      t.waitingCount += 1;
    } else t.expiredCount += 1;
  }
  return t;
}

export type MoveFilter = "todos" | "pagos" | "aguardando" | "vencidos" | "estornos";
export const FILTERS: { id: MoveFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "pagos", label: "Pagos" },
  { id: "aguardando", label: "Aguardando" },
  { id: "vencidos", label: "Vencidos" },
  { id: "estornos", label: "Estornos" },
];
const FILTER_KIND: Record<Exclude<MoveFilter, "todos">, MoveKind> = {
  pagos: "paid",
  aguardando: "waiting",
  vencidos: "expired",
  estornos: "refund",
};

export const isFilter = (v: unknown): v is MoveFilter => FILTERS.some((f) => f.id === v);

export function filterMoves(moves: readonly PayMove[], f: MoveFilter): PayMove[] {
  return f === "todos" ? [...moves] : moves.filter((m) => m.kind === FILTER_KIND[f]);
}

export function filterCounts(moves: readonly PayMove[]): Record<MoveFilter, number> {
  const c = { todos: moves.length, pagos: 0, aguardando: 0, vencidos: 0, estornos: 0 };
  for (const m of moves) {
    for (const [f, k] of Object.entries(FILTER_KIND) as [Exclude<MoveFilter, "todos">, MoveKind][]) if (m.kind === k) c[f] += 1;
  }
  return c;
}

const TZ = "America/Sao_Paulo";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** "Hoje · qua., 3 de dez.", "Ontem · …" ou só a data. */
export function dayLabel(key: string, now: Date): string {
  const today = todayStr(now);
  const pretty = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(
    new Date(`${key}T12:00:00-03:00`),
  );
  if (key === today) return `Hoje · ${pretty}`;
  if (key === addDays(today, -1)) return `Ontem · ${pretty}`;
  return pretty;
}

/** Mais novo primeiro, agrupado por dia (no fuso do estabelecimento). */
export function groupByDay(moves: readonly PayMove[], now: Date): { key: string; label: string; items: PayMove[] }[] {
  const sorted = [...moves].sort((a, b) => b.at.getTime() - a.at.getTime());
  const out: { key: string; label: string; items: PayMove[] }[] = [];
  for (const m of sorted) {
    const key = dayKey(m.at);
    const last = out[out.length - 1];
    if (last?.key === key) last.items.push(m);
    else out.push({ key, label: dayLabel(key, now), items: [m] });
  }
  return out;
}

const METHOD: Record<PayMethod, string> = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro" };

/** Como foi pago, curto (linha e detalhe). */
export function methodLabel(m: PayMove): string {
  if (m.kind === "waiting" || m.kind === "expired")
    return m.source === "mercadopago" ? "Link do Mercado Pago" : "Pix próprio";
  const how = m.method ? METHOD[m.method] : null;
  if (m.source === "mercadopago") return how ? `${how} · Mercado Pago` : "Mercado Pago";
  if (m.source === "proof") return "Comprovante";
  return how ?? "Sem forma";
}

/** O que é o movimento, para o subtítulo do detalhe. */
export function moveTitle(m: PayMove): string {
  if (m.source === "sale") return "Venda de produtos";
  if (m.kind === "refund") return m.source === "mercadopago" ? "Estorno no Mercado Pago" : "Devolvido ao cliente";
  const isBalance = m.chargeKind === "balance" || m.chargeKind === "package_balance";
  const what = isBalance ? "restante" : "sinal";
  if (m.kind === "waiting") return isBalance ? "Restante aguardando pagamento" : "Sinal aguardando pagamento";
  if (m.kind === "expired") return `Link do ${what} vencido`;
  if (m.chargeKind === "package_balance") return "Restante do pacote";
  if (m.chargeKind === "package") return "Pacote";
  if (m.source === "done") return "Recebido ao concluir";
  if (m.source === "package") return "Venda de pacote";
  if (m.source === "credit") return "Crédito lançado";
  return "Sinal do horário";
}

/** Ação principal do detalhe pela situação. */
export function moveAction(m: PayMove): "resend" | "proof" | "agenda" | "client" | "sale" {
  if (m.source === "sale") return "sale";
  if ((m.kind === "waiting" || m.kind === "expired") && m.source === "mercadopago" && m.appointmentId) return "resend";
  if (m.source === "proof") return "proof";
  return m.appointmentId ? "agenda" : "client";
}
