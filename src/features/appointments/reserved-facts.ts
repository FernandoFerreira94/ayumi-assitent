import { slotLabel } from "@/features/reminders/text";
import { formatBRL, formatShortDate, formatTime, todayStr } from "@/lib/dates";
import { depositWord } from "./reservation";

type Facts = {
  client: string;
  service: string;
  startsAt: string;
  endsAt: string;
  leftCents: number;
  full: boolean;
  linkExpiresAt: string | null;
  linkAt: string | null;
};

/** Duas linhas do aviso "Horário reservado": quando e o quê; e o pagamento com o estado do link. */
export function reservedFacts(info: Facts, now: Date): { title: string; when: string; pay: string } {
  const start = new Date(info.startsAt);
  const when = `${formatShortDate(todayStr(start))} · ${formatTime(start)}–${formatTime(new Date(info.endsAt))} · ${info.service}`;
  const link = info.linkAt
    ? `link sai ${slotLabel(new Date(info.linkAt), now)}`
    : info.linkExpiresAt
      ? `link vence ${slotLabel(new Date(info.linkExpiresAt), now)}`
      : "aguardando pagamento";
  return {
    title: `Horário reservado para ${info.client}`,
    when,
    pay: `${depositWord(info.full).Noun} ${formatBRL(info.leftCents)} · ${link}`,
  };
}
