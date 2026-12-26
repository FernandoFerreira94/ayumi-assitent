import type { ChangeAuthor } from "@/db/author";
import type { appointmentEvents } from "@/db/schema";
import { openingLabel } from "@/features/waitlist/rules";
import { formatDayMonth, formatTime, todayStr } from "@/lib/dates";

export type EventKind = (typeof appointmentEvents.$inferSelect)["kind"];

export type EventRow = {
  id: number;
  appointmentId: string;
  kind: EventKind;
  authorKind: ChangeAuthor["kind"];
  authorUserId: string | null;
  authorName: string | null;
  fromStartsAt: Date | null;
  toStartsAt: Date;
  fromProfessionalId: string | null;
  toProfessionalId: string | null;
  fromStatus: string | null;
  toStatus: string;
  createdAt: Date;
};

export type HistoryEntry = { id: number; kind: EventKind; title: string; who: string; when: string };

/** "qui 24/12 · 14h" */
export const slotText = (d: Date): string => openingLabel(todayStr(d), formatTime(d));

/** Dentro de uma frase, mantém o que `slotText` escreveu (dia da semana, data e hora) na mesma linha. */
export const keepSlotTogether = (text: string): string =>
  text.replace(/(\S+) (\d{2}\/\d{2}) · /g, "$1\u00a0$2\u00a0·\u00a0");

export const professionalName = (id: string | null, names: ReadonlyMap<string, string>) =>
  (id && names.get(id)) || "outra profissional";

export const staffText = (e: EventRow) => `Por ${e.authorName ?? "alguém da equipe"}`;

const AUTHOR: Record<Exclude<ChangeAuthor["kind"], "staff">, string> = {
  client_link: "Pelo cliente, no link",
  client_whatsapp: "Pelo cliente, no WhatsApp",
  ai: "Pela IA",
  system: "Automático",
};

export const authorText = (e: EventRow) => (e.authorKind === "staff" ? staffText(e) : AUTHOR[e.authorKind]);

function title(e: EventRow, names: ReadonlyMap<string, string>): string {
  const from = e.fromStartsAt ? slotText(e.fromStartsAt) : "";
  const to = slotText(e.toStartsAt);
  const fromPro = professionalName(e.fromProfessionalId, names);
  const toPro = professionalName(e.toProfessionalId, names);
  switch (e.kind) {
    case "created":
      return `Marcado para ${to}`;
    case "moved":
      return e.fromProfessionalId === e.toProfessionalId
        ? `Mudou de ${from} para ${to}`
        : `Mudou de ${from} com ${fromPro} para ${to} com ${toPro}`;
    case "professional_changed":
      return `Passou de ${fromPro} para ${toPro}`;
    case "confirmed":
      return "Confirmado";
    case "cancelled":
      return "Cancelado";
    case "reopened":
      return "Voltou para a agenda";
    case "approved":
      return "Pedido aprovado";
    case "refused":
      return "Pedido recusado";
    case "done":
      return "Concluído";
    case "no_show":
      return "Marcado como falta";
    case "resumed":
      // O mesmo tipo marca o confirmado que voltou a aguardar (0171)
      return e.fromStatus === "confirmed" && e.toStatus === "pending_confirmation"
        ? "Voltou para Aguardando confirmação"
        : "Reaberto";
  }
}

export function historyEntry(e: EventRow, names: ReadonlyMap<string, string>): HistoryEntry {
  return {
    id: e.id,
    kind: e.kind,
    title: title(e, names),
    who: authorText(e),
    when: `${formatDayMonth(e.createdAt)} às ${formatTime(e.createdAt)}`,
  };
}
