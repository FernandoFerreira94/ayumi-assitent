"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { clients } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { fichaCardData, insertFicha, listFichaVersions, tenantFichaKinds } from "./core";
import { parseFicha, type FichaKind } from "./rules";
import { fichaBlocks, toFichaView, type FichaBlockData, type FichaView } from "./view";

const UUID = /^[0-9a-f-]{36}$/i;
const isKind = (kind: unknown): kind is FichaKind => kind === "lash" || kind === "color";

export type SaveFichaInput = { clientId: string; kind: FichaKind; data: unknown; appointmentId?: string };

/** Grava uma versão nova da ficha; o tipo precisa estar entre os segmentos do estúdio. */
export async function saveFicha(input: SaveFichaInput): Promise<ActionResult<{ id: string }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = writable;
  if (!UUID.test(input.clientId) || !isKind(input.kind)) return fail("VALIDATION");
  if (input.appointmentId !== undefined && !UUID.test(input.appointmentId)) return fail("VALIDATION", "appointmentId");
  const data = parseFicha(input.kind, input.data);
  if (!data) return fail("VALIDATION", "data");
  try {
    const res = await withTenant(tenantId, async (tx) => {
      if (!(await tenantFichaKinds(tx)).includes(input.kind)) return fail("VALIDATION", "kind");
      const [client] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, input.clientId)).limit(1);
      if (!client) return fail("NOT_FOUND");
      const saved = await insertFicha(tx, {
        tenantId,
        clientId: input.clientId,
        kind: input.kind,
        data,
        appointmentId: input.appointmentId ?? null,
        createdBy: userId,
      });
      return ok({ id: saved.id });
    });
    if (res.ok) revalidatePath("/clientes");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

/** Histórico de um tipo de ficha da cliente, da mais nova para a mais antiga. */
export async function loadFichaVersions(clientId: string, kind: FichaKind): Promise<ActionResult<FichaView[]>> {
  const { tenantId } = await requireTenant();
  if (!UUID.test(clientId) || !isKind(kind)) return fail("VALIDATION");
  try {
    const versions = await withTenant(tenantId, (tx) => listFichaVersions(tx, clientId, kind));
    return ok(versions.map(toFichaView));
  } catch {
    return fail("UNKNOWN");
  }
}

/** Mesmo dado do cartão da cliente, para quem está agendando. */
export async function loadFichaHint(clientId: string): Promise<ActionResult<FichaBlockData[]>> {
  const { tenantId } = await requireTenant();
  if (!UUID.test(clientId)) return fail("VALIDATION");
  try {
    return ok(
      await withTenant(tenantId, async (tx) => fichaBlocks(await fichaCardData(tx, clientId, await tenantFichaKinds(tx)))),
    );
  } catch {
    return fail("UNKNOWN");
  }
}
