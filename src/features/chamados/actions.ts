"use server";

// Ações do cliente nos chamados. Valem também com a conta em "só consulta": é o canal de ajuda.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { notifyOwner } from "@/features/admin/notify-owner";
import { supportBody } from "@/features/support/rules";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { confirmTicket, loginPhone, markTicketRead, openTicket, replyToTicket } from "./core";
import { ownerTicketAlert } from "./texts";

const ticketNumber = z.number().int().positive();

function refresh() {
  revalidatePath("/ajustes/suporte");
  revalidatePath("/ajustes");
  revalidatePath("/agenda");
}

export async function openTicketAction(body: string): Promise<ActionResult<{ number: number }>> {
  const { tenantId, userId, role } = await requireTenant();
  const p = supportBody.safeParse(body);
  if (!p.success) return fail("VALIDATION", "body");
  let r;
  try {
    const phone = await loginPhone(userId, tenantId);
    r = await withTenant(tenantId, (tx) => openTicket(tx, { userId, role }, { tenantId, phone }, p.data));
  } catch (e) {
    log("error", "ticket_open_failed", errCode(e));
    return fail("UNKNOWN");
  }
  if (r.status === "limit") return fail("TICKET_LIMIT");
  // Sem await: o aviso ao dono não segura a tela (e `notifyOwner` nunca lança)
  void notifyOwner(ownerTicketAlert(r.number, "novo", null));
  refresh();
  return ok({ number: r.number });
}

export async function writeTicketAction(number: number, body: string): Promise<ActionResult> {
  const { tenantId, userId, role } = await requireTenant();
  const n = ticketNumber.safeParse(number);
  if (!n.success) return fail("NOT_FOUND");
  const p = supportBody.safeParse(body);
  if (!p.success) return fail("VALIDATION", "body");
  let r;
  try {
    r = await withTenant(tenantId, (tx) => replyToTicket(tx, { userId, role }, n.data, p.data, new Date()));
  } catch (e) {
    log("error", "ticket_write_failed", errCode(e));
    return fail("UNKNOWN");
  }
  if (r.result === "not_found") return fail("NOT_FOUND");
  if (r.result === "closed") return fail("TICKET_CLOSED");
  if (r.result === "rate_limited") return fail("SUPPORT_RATE_LIMITED");
  if (r.notifyOwner) void notifyOwner(ownerTicketAlert(n.data, r.result === "reopened" ? "reaberto" : "resposta", null));
  refresh();
  return ok();
}

export async function confirmTicketAction(number: number): Promise<ActionResult> {
  const { tenantId, userId, role } = await requireTenant();
  const n = ticketNumber.safeParse(number);
  if (!n.success) return fail("NOT_FOUND");
  let done;
  try {
    done = await withTenant(tenantId, (tx) => confirmTicket(tx, { userId, role }, n.data));
  } catch (e) {
    log("error", "ticket_confirm_failed", errCode(e));
    return fail("UNKNOWN");
  }
  refresh();
  return done ? ok() : fail("NOT_FOUND");
}

export async function markTicketReadAction(number: number): Promise<ActionResult> {
  const { tenantId, userId, role } = await requireTenant();
  const n = ticketNumber.safeParse(number);
  if (!n.success) return fail("NOT_FOUND");
  await withTenant(tenantId, (tx) => markTicketRead(tx, { userId, role }, n.data));
  refresh();
  return ok();
}
