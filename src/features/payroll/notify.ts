import "server-only";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { payrollClosings, payrollLines } from "@/db/schema";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { pushFromEnv } from "@/features/push/webpush";
import { membersOf } from "@/features/team/membership";
import { formatBRL, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { periodLabel, type Period } from "./period";

const METHOD_LABEL: Record<string, string> = { pix: "Pix", cash: "dinheiro", transfer: "transferência", other: "outro" };

/** "R$ 1.424" quando fecha em reais cheios, "R$ 1.424,50" nos demais (espaço comum, não o inseparável do Intl). */
const money = (cents: number) =>
  cents % 100 === 0
    ? `R$ ${(cents / 100).toLocaleString("pt-BR")}`
    : formatBRL(cents).replace(/ /g, " ");

type NoticeLine = {
  professionalId: string;
  bond: string;
  totalCents: number;
  direction: "pay" | "receive";
  paidMethod: string | null;
  closingId: string;
  period: Period;
};

/** Logins que são da profissional da linha: só o papel `professional`; dona e gerente nunca recebem este aviso. */
async function loginsOf(tenantId: string, professionalId: string): Promise<Set<string>> {
  const members = await membersOf(tenantId);
  return new Set(
    members.filter((m) => m.role === "professional" && m.professionalId === professionalId).map((m) => m.userId),
  );
}

const linesOf = (tenantId: string, where: ReturnType<typeof eq>): Promise<NoticeLine[]> =>
  withTenant(tenantId, (tx) =>
    tx
      .select({
        professionalId: payrollLines.professionalId,
        bond: payrollLines.bond,
        totalCents: payrollLines.totalCents,
        direction: payrollLines.direction,
        paidMethod: payrollLines.paidMethod,
        closingId: payrollLines.closingId,
        start: payrollClosings.periodStart,
        end: payrollClosings.periodEnd,
      })
      .from(payrollLines)
      .innerJoin(payrollClosings, eq(payrollClosings.id, payrollLines.closingId))
      .where(where)
      .then((rows) => rows.map(({ start, end, ...r }) => ({ ...r, period: { start, end } }))),
  );

async function deliver(
  tenantId: string,
  port: PushPort,
  lines: NoticeLine[],
  text: (l: NoticeLine) => { title: string; body: string },
) {
  for (const l of lines) {
    const only = await loginsOf(tenantId, l.professionalId);
    if (only.size === 0) continue; // sem login ligado: nada a enviar, sem erro
    await withTenant(tenantId, (tx) =>
      sendToAll(tx, port, { ...text(l), url: `/meus-numeros?fechamento=${l.closingId}`, tag: `fechamento-${l.closingId}` }, only),
    );
  }
}

/**
 * "Seu fechamento está pronto" para cada profissional do fechamento que tem login. Chamar depois do commit.
 * Nunca lança: falha de aviso não desfaz o fechamento (só o tipo do erro vai para o log).
 */
export async function notifyClosed(tenantId: string, closingId: string, port: PushPort | null = pushFromEnv()) {
  if (!port) return;
  try {
    const lines = await linesOf(tenantId, eq(payrollLines.closingId, closingId));
    await deliver(tenantId, port, lines, (l) => {
      const label = periodLabel(l.period, todayStr());
      const what = l.direction === "pay" ? "" : l.bond === "rent" ? "aluguel " : "a acertar ";
      return { title: "Seu fechamento está pronto", body: `${label}: ${what}${money(l.totalCents)}` };
    });
  } catch (e) {
    log("warn", "payroll_notify_closed_failed", errCode(e));
  }
}

/** "Pagamento registrado" para a profissional da linha paga. Chamar depois do commit; nunca lança. */
export async function notifyPaid(tenantId: string, lineId: string, port: PushPort | null = pushFromEnv()) {
  if (!port) return;
  try {
    const lines = await linesOf(tenantId, eq(payrollLines.id, lineId));
    await deliver(tenantId, port, lines, (l) => ({
      title: "Pagamento registrado",
      body: `${money(l.totalCents)} via ${METHOD_LABEL[l.paidMethod ?? ""] ?? "outro"}`,
    }));
  } catch (e) {
    log("warn", "payroll_notify_paid_failed", errCode(e));
  }
}
