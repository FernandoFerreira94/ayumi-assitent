import type { Member } from "@/features/push/recipients";
import type { ChangeGroup } from "./store";
import { authorText, professionalName, slotText, type EventKind, type EventRow } from "./text";

/** Tipos que mudam o que está na agenda; confirmar e aprovar ficam só no histórico. */
export const SCHEDULE_KINDS = [
  "created",
  "moved",
  "professional_changed",
  "cancelled",
  "refused",
  "reopened",
] as const satisfies readonly EventKind[];

export type NetChange = {
  effect: "added" | "moved" | "removed";
  from: Date | null;
  to: Date | null;
  passedTo: string | null;
  last: EventRow;
};

const OPEN = new Set(["pending_confirmation", "confirmed", "reschedule_requested"]);

/** null = a agenda do salão todo. `rows`: um horário, em ordem de id. */
export function netChangeFor(professionalId: string | null, rows: readonly EventRow[]): NetChange | null {
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last) return null;
  const mine = (pro: string | null) => professionalId === null || pro === professionalId;
  // Compara só as pontas: o que foi desfeito no meio do caminho não conta
  const was = first.fromStatus !== null && OPEN.has(first.fromStatus) && mine(first.fromProfessionalId);
  const is = OPEN.has(last.toStatus) && mine(last.toProfessionalId);
  const from = first.fromStartsAt;
  const to = last.toStartsAt;

  if (!was && is) return { effect: "added", from: null, to, passedTo: null, last };
  if (was && !is) {
    const passedTo = OPEN.has(last.toStatus) ? last.toProfessionalId : null;
    return { effect: "removed", from, to: null, passedTo, last };
  }
  if (was && is && from?.getTime() !== to.getTime()) return { effect: "moved", from, to, passedTo: null, last };
  return null;
}

/**
 * As linhas que são novidade para a pessoa: depois da última que ela mesma fez (todas, se não fez nenhuma).
 * O que ela fez é o que já sabe do horário, então é daí que a comparação parte.
 */
export function sinceOwnChange(userId: string, rows: readonly EventRow[]): readonly EventRow[] {
  return rows.slice(rows.findLastIndex((r) => r.authorUserId === userId) + 1);
}

/** O que esta pessoa vê no sino para um horário. */
export function bellChangeFor(viewer: Member, rows: readonly EventRow[]): NetChange | null {
  if (viewer.role === "reception") return null;
  const news = sinceOwnChange(viewer.userId, rows);
  // O que o link marcou ou o sistema fez antes da primeira mudança já teve aviso próprio
  const start = news.findIndex(
    (r) =>
      r.authorKind === "staff" ||
      r.authorKind === "ai" ||
      r.authorKind === "client_whatsapp" ||
      (r.authorKind === "client_link" && r.kind !== "created"),
  );
  if (start < 0) return null;
  const cut = news.slice(start);
  const last = cut[cut.length - 1];
  if (last.authorKind === "system") return null;

  // Mudança feita pela cliente (ou pela IA, a pedido dela): dona e gerente também precisam saber
  const byClient = last.authorKind === "ai" || last.authorKind === "client_whatsapp" || last.authorKind === "client_link";
  if (byClient && (viewer.role === "owner" || viewer.role === "admin")) {
    return netChangeFor(null, cut);
  }
  return viewer.professionalId ? netChangeFor(viewer.professionalId, cut) : null;
}

/**
 * Horários com novidade para quem olha. `withOwnRow`: horários que já têm linha própria no sino (marcados pelo link ou pela IA,
 * que mostra o horário atual); a mudança que a cliente fez neles pelo link não vira uma segunda linha.
 */
export function bellItems(
  viewer: Member,
  groups: readonly ChangeGroup[],
  withOwnRow: ReadonlySet<string>,
): { group: ChangeGroup; net: NetChange }[] {
  return groups.flatMap((group) => {
    const net = bellChangeFor(viewer, group.rows);
    const ownRow = net?.last.authorKind === "client_link" || net?.last.authorKind === "ai";
    if (!net || (ownRow && withOwnRow.has(group.appointmentId))) return [];
    return [{ group, net }];
  });
}

/** Quem fez, quando foi a cliente: o sino e o push já dizem de quem é o horário no título. */
const CLIENT_CHANNEL: Partial<Record<EventRow["authorKind"], string>> = {
  client_whatsapp: "Pelo WhatsApp",
  client_link: "Pelo link",
};

export function changeText(
  n: NetChange,
  clientName: string,
  names: ReadonlyMap<string, string>,
): { title: string; body: string } {
  const who = CLIENT_CHANNEL[n.last.authorKind] ?? authorText(n.last);
  const from = n.from ? slotText(n.from) : "";
  const to = n.to ? slotText(n.to) : "";
  switch (n.effect) {
    case "added":
      return { title: `Novo horário: ${clientName}`, body: `${to}. ${who}.` };
    case "moved":
      return { title: `Horário de ${clientName} mudou`, body: `De ${from} para ${to}. ${who}.` };
    case "removed":
      // Pedido que nunca foi aceito não é "cancelado"
      if (n.last.kind === "refused") return { title: `Pedido de ${clientName} foi recusado`, body: `${from}. ${who}.` };
      return n.passedTo
        ? {
            title: `Horário de ${clientName} saiu da sua agenda`,
            body: `${from} passou para ${professionalName(n.passedTo, names)}. ${who}.`,
          }
        : { title: `Horário de ${clientName} foi cancelado`, body: `${from}. ${who}.` };
  }
}
