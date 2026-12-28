/**
 * Resumo antes de Desfazer ou Refazer: o próprio `undoAction` rodado num savepoint e desfeito, com o horário lido
 * antes e depois. `undoSeen` só grava se o horário ainda for o do resumo.
 */
import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentEvents, clientLedger } from "@/db/schema";
import { ensaio, lerHorario, mesmoHorario, seloDe, type Horario } from "@/features/conferencia/server";
import type { Outcome } from "@/features/wallet/rules";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { asksNotice, undoKind, type UndoKind } from "./rules";
import { findRawAction } from "./store";
import { undoAction, type Undone } from "./undo";

export type UndoPreview = {
  before: Horario;
  after: Horario;
  kind: UndoKind | "redo_payment";
  wallet: Outcome | null;
  /** O cliente já soube da ação: dá para marcar "Avisar no WhatsApp" */
  asks: boolean;
  selo: string;
};

type Me = Parameters<typeof undoAction>[1];

class Mudou extends Error {}

async function appointmentOf(tx: Tx, id: string): Promise<string | null> {
  const key = id.slice(2);
  const [row] = id.startsWith("e:")
    ? await tx
        .select({ id: appointmentEvents.appointmentId })
        .from(appointmentEvents)
        .where(eq(appointmentEvents.id, Number(key)))
    : await tx.select({ id: clientLedger.appointmentId }).from(clientLedger).where(eq(clientLedger.id, key));
  return row?.id ?? null;
}

export async function previewUndo(tx: Tx, me: Me, id: string, now = new Date()): Promise<ActionResult<UndoPreview>> {
  const appointmentId = await appointmentOf(tx, id);
  const before = appointmentId ? await lerHorario(tx, appointmentId) : null;
  if (!before) return fail("NOT_FOUND");
  // Antes do ensaio: depois dele a ação já não é a mesma
  const raw = id.startsWith("r:") ? null : await findRawAction(tx, me, id);
  const tried = await ensaio(tx, async (sp) => {
    const r = await undoAction(sp, me, id, false, now);
    return r.ok ? ok({ undone: r.data, after: (await lerHorario(sp, r.data.appointmentId))! }) : r;
  });
  // Permissão e travas são as do próprio Desfazer: sem passar por elas, nada do horário sai daqui
  if (!tried.ok) return tried;
  const wallet = tried.data.undone.wallet ?? null;
  return ok({
    before,
    after: tried.data.after,
    kind: raw ? undoKind(raw.action) : "redo_payment",
    wallet,
    asks: !!raw && asksNotice(raw.action, raw.state, now),
    selo: seloDe(before, wallet),
  });
}

export async function undoSeen(
  tx: Tx,
  me: Me,
  id: string,
  notifyClient: boolean,
  selo?: string,
): Promise<ActionResult<Undone>> {
  if (selo === undefined) return undoAction(tx, me, id, notifyClient);
  try {
    return await tx.transaction(async (sp) => {
      const appointmentId = await appointmentOf(sp, id);
      // Lido (e travado) antes de gravar
      const antes = appointmentId ? await lerHorario(sp, appointmentId) : null;
      if (antes && !mesmoHorario(antes, selo)) throw new Mudou();
      const r = await undoAction(sp, me, id, notifyClient);
      if (antes && r.ok && seloDe(antes, r.data.wallet ?? null) !== selo) throw new Mudou();
      return r;
    });
  } catch (e) {
    if (e instanceof Mudou) return fail("CHANGED");
    throw e;
  }
}
