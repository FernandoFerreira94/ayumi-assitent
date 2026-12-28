// Um comando do dono, do texto à resposta. Tudo que grava ou envia depois do "sim" passa por `execute`.
import { extendedEnd, type GrantCheck } from "@/features/billing/trial-grant";
import type { HistoryItem } from "@/features/bolha/reply";
import type { Read } from "./interpret";
import type { LeadRow } from "./leads";
import type { OpenRequest, Payload, Requests } from "./requests";
import { checkForm, isNo, isYes, needsYes, type Form, type Order } from "./rules";
import {
  alertText,
  CANCELED,
  CANT_DO,
  CONFIRM_END,
  confirmText,
  CONFLICT,
  doneText,
  EXPIRED,
  FAILED,
  foundText,
  MANY_ACCOUNTS,
  NOT_UNDERSTOOD,
  REFUSALS,
  savedText,
  tooManyGrants,
  tooManyWelcomes,
  welcomeMessage,
  type WelcomeResult,
} from "./texts";

export const MAX_GRANTS_PER_DAY = 10;
export const MAX_WELCOMES_PER_DAY = 20;

export type Executed =
  | { status: "ok"; leadId: string; endsAt: Date | null }
  | { status: "gone" }
  | { status: "conflict" }
  | { status: "refused"; reason: keyof typeof REFUSALS };

export type OwnerDeps = {
  /** null = modelo falhou ou respondeu fora do formato. */
  read(i: { text: string; history: HistoryItem[]; open: Form | null }): Promise<Read | null>;
  overCap(): Promise<boolean>;
  requests: Requests;
  accounts(q: { phone: string | null; email: string | null }): Promise<string[]>;
  checkAccount(tenantId: string, now: Date): Promise<GrantCheck>;
  usedToday(now: Date): Promise<{ grants: number; welcomes: number }>;
  execute(i: { requestId: string; order: Order; tenantId: string | null; now: Date }): Promise<Executed>;
  welcome(i: { requestId: string; phone: string; text: string }): Promise<WelcomeResult>;
  markWelcomed(leadId: string): Promise<void>;
  findLeads(term: string): Promise<LeadRow[]>;
  alert(text: string): Promise<void>;
  now(): Date;
};

export type OwnerReply = { text: string; ai: boolean };

const isOpen = (r: Awaited<ReturnType<Requests["current"]>>): r is OpenRequest => !!r && !("expired" in r);

async function run(deps: OwnerDeps, requestId: string, order: Order, tenantId: string | null, now: Date): Promise<string> {
  // Falha aqui não grava nada (uma transação só); o webhook não reentrega, então a resposta avisa
  const r = await deps.execute({ requestId, order, tenantId, now }).catch(() => null);
  if (!r) return FAILED;
  if (r.status === "gone") return CANCELED;
  if (r.status === "conflict") return CONFLICT;
  if (r.status === "refused") return REFUSALS[r.reason];
  if (!needsYes(order)) return savedText(order);
  let welcome: WelcomeResult | null = null;
  if (order.welcome && order.lead.phone) {
    welcome = await deps.welcome({
      requestId,
      phone: order.lead.phone,
      text: welcomeMessage(order, r.endsAt, !!tenantId),
    });
    if (welcome === "sent") await deps.markWelcomed(r.leadId).catch(() => {});
  }
  await deps.alert(alertText(order)).catch(() => {});
  return doneText(order, r.endsAt, welcome);
}

/** `null` = não é comando: a mensagem segue o atendimento de sempre. */
export async function handleOwner(
  i: { phone: string; text: string; messageId: string; history: HistoryItem[] },
  deps: OwnerDeps,
): Promise<OwnerReply | null> {
  const now = deps.now();
  const fixed = (text: string): OwnerReply => ({ text, ai: false });
  const current = await deps.requests.current(i.phone, now);
  const open = isOpen(current) ? current : null;
  const yes = isYes(i.text);
  if (yes) {
    if (open?.status === "pending") {
      // O "sim" só vale logo depois da confirmação: se veio outra conversa no meio, ele responde a ela
      if (!i.history.findLast((h) => h.role === "out")?.text.includes(CONFIRM_END)) {
        await deps.requests.close(open.id, "canceled");
        return null;
      }
      const { order, tenantId } = open.payload;
      return fixed(await run(deps, open.id, order!, tenantId ?? null, now));
    }
    if (current && !open) return fixed(EXPIRED);
    if (!open) return null;
  }
  if (open && isNo(i.text)) {
    await deps.requests.close(open.id, "canceled");
    return fixed(CANCELED);
  }
  if (await deps.overCap()) return fixed(NOT_UNDERSTOOD);
  const read = await deps.read({ text: i.text, history: i.history, open: open?.payload.form ?? null });
  const said = (text: string): OwnerReply => ({ text, ai: true });
  if (!read) return said(NOT_UNDERSTOOD);
  if (read.tipo === "outro") return null;
  if (read.tipo === "nao_faz") return said(CANT_DO);
  if (read.tipo === "buscar") return said(foundText(read.termo, await deps.findLeads(read.termo)));

  const written = [...i.history.filter((h) => h.role === "in").map((h) => h.text), i.text];
  const checked = checkForm(read.form, written);
  const save = async (status: "draft" | "pending", payload: Payload) =>
    deps.requests.open({ messageId: i.messageId, phone: i.phone, status, payload, now });
  if (!checked.ok) {
    await save("draft", { form: read.form });
    return said(checked.ask);
  }
  const { order } = checked;
  // O e-mail desempata quando o telefone está em mais de uma conta
  const byEmail = order.lead.email ? await deps.accounts({ phone: null, email: order.lead.email }) : [];
  const accounts = byEmail.length === 1 ? byEmail : await deps.accounts({ phone: order.lead.phone, email: null });
  if (accounts.length > 1) {
    await save("draft", { form: read.form });
    return said(MANY_ACCOUNTS);
  }
  const tenantId = accounts[0] ?? null;
  let endsAt: Date | null = null;
  if (order.days !== null && tenantId) {
    const account = await deps.checkAccount(tenantId, now);
    if (!account.ok) {
      if (open) await deps.requests.close(open.id, "canceled");
      return said(REFUSALS[account.reason]);
    }
    endsAt = extendedEnd(account.currentEnd, order.days, now);
  }
  if (needsYes(order)) {
    const used = await deps.usedToday(now);
    if (order.days !== null && used.grants >= MAX_GRANTS_PER_DAY) return said(tooManyGrants(MAX_GRANTS_PER_DAY));
    if (order.welcome && used.welcomes >= MAX_WELCOMES_PER_DAY) return said(tooManyWelcomes(MAX_WELCOMES_PER_DAY));
  }
  const id = await save("pending", { form: read.form, order, tenantId });
  if (needsYes(order)) return said(confirmText(order, endsAt));
  return said(await run(deps, id, order, tenantId, now));
}
