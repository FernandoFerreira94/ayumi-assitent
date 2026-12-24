"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { listProfessionals } from "@/features/team/core";
import { mayEditBlock } from "@/features/team/guard";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { insertBlock, insertDaysBlock, listClashes, removeBlock, type BlockClash } from "./core";
import { blockInput, daysBlockInput } from "./schema";

type Member = Extract<Awaited<ReturnType<typeof writableOrReadOnly>>, { ok: true }>;

/**
 * De quem é o bloqueio (null = o salão todo), com a permissão conferida.
 * Profissional bloqueia só a agenda dela; dona e gerente escolhem na folha (vazio = o salão todo, como sempre).
 */
async function blockTarget(me: Member, chosen: string): Promise<ActionResult<{ professionalId: string | null }>> {
  const picked = me.role === "professional" ? "" : chosen;
  // Vale qualquer ativa do salão, mesmo quando só há uma (o Desfazer devolve o bloqueio à mesma pessoa)
  if (picked && !(await withTenant(me.tenantId, listProfessionals)).some((p) => p.id === picked && p.active))
    return fail("FORBIDDEN");
  const professionalId = picked || ownAgendaId(me);
  return canAs(me, "agenda.edit", professionalId) ? ok({ professionalId: professionalId ?? null }) : fail("FORBIDDEN");
}

const invalid = (e: z.ZodError) => fail("VALIDATION", String(e.issues[0]?.path[0] ?? ""));

export async function createBlock(_prev: ActionResult<{ id: string }> | null, fd: FormData) {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const target = await blockTarget(me, String(fd.get("professionalId") ?? ""));
  if (!target.ok) return target;
  const { professionalId } = target.data;
  const date = fd.get("date") ?? "";
  const reason = fd.get("reason") ?? undefined;
  let insert: (tx: Tx) => Promise<ActionResult<{ id: string }>>;
  if (fd.get("mode") === "days") {
    const parsed = daysBlockInput.safeParse({ date, endDate: fd.get("endDate") ?? undefined, reason });
    if (!parsed.success) return invalid(parsed.error);
    insert = (tx) => insertDaysBlock(tx, tenantId, parsed.data, professionalId, fd.get("force") === "1");
  } else {
    const parsed = blockInput.safeParse({ date, start: fd.get("start") ?? "", end: fd.get("end") ?? "", reason });
    if (!parsed.success) return invalid(parsed.error);
    insert = (tx) => insertBlock(tx, tenantId, parsed.data, professionalId);
  }
  try {
    const res = await withTenant(tenantId, insert);
    if (res.ok) {
      revalidatePath("/agenda");
      revalidatePath("/calendario");
      revalidatePath("/vagas");
    }
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

/** Quem está marcado nos dias que se quer bloquear: o total e os primeiros 5, só da agenda que seria bloqueada. */
export async function blockClashes(
  date: string,
  endDate: string,
  professionalId = "",
): Promise<ActionResult<{ total: number; items: BlockClash[] }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const target = await blockTarget(me, String(professionalId));
  if (!target.ok) return target;
  const parsed = daysBlockInput.safeParse({ date, endDate });
  if (!parsed.success) return invalid(parsed.error);
  try {
    const rows = await withTenant(me.tenantId, (tx) => listClashes(tx, parsed.data, target.data.professionalId));
    return ok({ total: rows.length, items: rows.slice(0, 5) });
  } catch {
    return fail("UNKNOWN");
  }
}

export async function deleteBlock(id: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const p = z.string().uuid().safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    const res = await withTenant(tenantId, async (tx) =>
      (await mayEditBlock(tx, me, p.data)) ? removeBlock(tx, p.data) : fail("FORBIDDEN"),
    );
    if (res.ok) {
      revalidatePath("/agenda");
      revalidatePath("/calendario");
      revalidatePath("/vagas");
    }
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}
