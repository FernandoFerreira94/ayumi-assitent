import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import type { Actor } from "@/features/team/permissions";
import { formatBRL, todayStr } from "@/lib/dates";
import { METHOD_LABEL, dm, type PayMethod } from "./format";
import { closingScope, getClosing, type ClosingLine, type ClosingRecord } from "./queries";

export type ReceiptView = {
  salon: string;
  closing: ClosingRecord;
  line: ClosingLine;
};

/**
 * Dados do recibo de UMA profissional num fechamento. A dona vê qualquer linha do salão; a profissional só a dela;
 * gerente, outro salão ou id que não existe: null (a página responde 404 igual para todos, sem dizer o motivo).
 */
export async function loadReceipt(
  me: Actor & { tenantId: string },
  closingId: string,
  professionalId: string,
): Promise<ReceiptView | null> {
  const scope = closingScope(me);
  if (!scope) return null;
  const closing = await withTenant(me.tenantId, (tx) => getClosing(tx, closingId, scope));
  const line = closing?.lines.find((l) => l.professionalId === professionalId);
  if (!closing || !line) return null;
  const [t] = await getDb().select({ name: tenants.name }).from(tenants).where(eq(tenants.id, me.tenantId));
  return { salon: t?.name ?? "", closing, line };
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "1 a 15 de dezembro de 2026"; "24 de novembro a 7 de dezembro de 2026" quando o período vira o mês. */
export function longPeriod(p: { start: string; end: string }): string {
  const d = (x: string) => String(+x.slice(8, 10));
  const m = (x: string) => MONTHS[+x.slice(5, 7) - 1]!;
  const y = (x: string) => x.slice(0, 4);
  if (p.start === p.end) return `${d(p.start)} de ${m(p.start)} de ${y(p.start)}`;
  if (p.start.slice(0, 7) === p.end.slice(0, 7)) return `${d(p.start)} a ${d(p.end)} de ${m(p.end)} de ${y(p.end)}`;
  const startYear = y(p.start) !== y(p.end) ? ` de ${y(p.start)}` : "";
  return `${d(p.start)} de ${m(p.start)}${startYear} a ${d(p.end)} de ${m(p.end)} de ${y(p.end)}`;
}

/** "16/12/2026" de um instante, no fuso do salão. */
export const fullDate = (at: Date): string => {
  const day = todayStr(at);
  return `${dm(day)}/${day.slice(0, 4)}`;
};

/** "R$ 1.424,00" com centavos sempre e espaço comum (o Intl usa o inseparável). */
export const exactMoney = (cents: number): string => formatBRL(cents).replace(/ /g, " ");

/** "Pix · 16/12/2026" (forma e data do pagamento) ou null se ainda não foi registrado. */
export function paidLine(l: Pick<ClosingLine, "paidAt" | "paidMethod">): string | null {
  if (!l.paidAt) return null;
  return `${METHOD_LABEL[(l.paidMethod ?? "other") as PayMethod]} · ${fullDate(new Date(l.paidAt))}`;
}
