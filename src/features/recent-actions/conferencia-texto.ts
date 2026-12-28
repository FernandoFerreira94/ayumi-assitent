/** Linhas e frases do resumo de Desfazer e Refazer, a partir do horário antes e depois. Puro. */
import type { Efeito, Linha } from "@/components/ui/Conferencia";
import { dayShort } from "@/features/appointments/day-short";
import { statusLabel } from "@/features/appointments/status-label";
import { semMensagens } from "@/features/conferencia/texto";
import type { Horario } from "@/features/conferencia/server";
import { formatBRL, formatTime, todayStr } from "@/lib/dates";
import { firstName } from "@/lib/names";
import type { UndoPreview } from "./preview";

function quando(h: Horario): string {
  const d = new Date(h.startsAt);
  return `${dayShort(todayStr(d)).toLowerCase()}, ${formatTime(d)}`;
}

const situacao = (h: Horario) =>
  statusLabel(
    { status: h.status, startsAt: new Date(h.startsAt), depositRequestedCents: null, paidCents: h.paidCents },
    new Date(h.startsAt),
  ).text;

const linha = (label: string, value: string, antes?: string): Linha =>
  antes !== undefined && antes !== value ? { label, value, antes } : { label, value };

const lost = (h: Horario) => h.status === "cancelled";

function linhas({ before: b, after: a }: UndoPreview): Linha[] {
  const pro = a.professional ?? b.professional;
  return [
    linha("Cliente", a.clientName),
    linha("Serviço", a.service),
    ...(pro ? [linha("Profissional", a.professional ?? pro, b.professional ?? undefined)] : []),
    linha("Quando", quando(a), quando(b)),
    linha("Situação", situacao(a), situacao(b)),
    linha("Valor", formatBRL(a.priceCents), formatBRL(b.priceCents)),
    ...(a.paidCents > 0 || b.paidCents > 0 ? [linha("Já pago", formatBRL(a.paidCents), formatBRL(b.paidCents))] : []),
  ];
}

function principal({ before: b, after: a, kind, wallet: w }: UndoPreview): Efeito | null {
  const frases: string[] = [];
  let tom: Efeito["tom"] = "info";
  if (kind === "payment") {
    tom = "wait";
    frases.push(`${formatBRL(b.paidCents - a.paidCents)} deixam de constar como recebidos no financeiro.`);
  } else if (kind === "redo_payment") {
    tom = "ok";
    frases.push(`${formatBRL(a.paidCents - b.paidCents)} voltam a constar como recebidos no financeiro.`);
  } else {
    if (lost(a) && !lost(b)) {
      tom = "fail";
      frases.push("O horário é cancelado e fica livre.");
    } else if (lost(b) && !lost(a)) {
      frases.push("O horário volta para a agenda.");
      if (a.paidCents > b.paidCents) frases.push(`${formatBRL(a.paidCents - b.paidCents)} voltam para este horário.`);
    } else if (a.startsAt !== b.startsAt || a.professionalId !== b.professionalId) {
      frases.push("O horário volta para onde estava e o atual fica livre.");
    }
    if (w && w.toCredit > 0) frases.push(`${formatBRL(w.toCredit)} viram crédito para ${firstName(a.clientName)}.`);
    if (w && w.retained > 0) frases.push(`O sinal de ${formatBRL(w.retained)} fica para o estabelecimento.`);
    if (w?.sessionBack) frases.push("A sessão volta para o pacote.");
    if (b.baixaCents > 0 && a.status !== "done")
      frases.push(`O recebimento de ${formatBRL(b.baixaCents)} lançado ao concluir é desfeito.`);
  }
  return frases.length ? { tom, texto: frases.join(" ") } : null;
}

function mensagem({ before, after, kind, asks }: UndoPreview, marcada: boolean): Efeito {
  const info = (texto: string): Efeito => ({ tom: "info", texto });
  const nome = firstName(after.clientName);
  const payment = kind === "payment" || kind === "redo_payment";
  if (!payment && before.optedOut && before.hasPhone) return info(semMensagens(after.clientName));
  if (!asks) return info("Nenhuma mensagem é enviada agora.");
  if (!marcada)
    return info(`${nome} já recebeu uma mensagem sobre este horário. Ela não some do WhatsApp e nenhuma nova é enviada.`);
  if (kind === "cancel")
    return info(
      before.cancelNoticeOn
        ? `${nome} recebe o aviso de cancelamento no WhatsApp.`
        : "O aviso de cancelamento está desligado em Ajustes: nada é enviado.",
    );
  return info(
    kind === "move"
      ? `${nome} recebe o aviso do horário no WhatsApp.`
      : `${nome} recebe a mensagem de agendamento no WhatsApp.`,
  );
}

export function conferenciaDoDesfazer(r: UndoPreview): {
  linhas: Linha[];
  efeitos: (marcada: boolean) => Efeito[];
  caixa?: string;
} {
  const main = principal(r);
  return {
    linhas: linhas(r),
    efeitos: (marcada) => [...(main ? [main] : []), mensagem(r, marcada)],
    caixa: r.asks && !r.before.optedOut ? `Avisar ${firstName(r.after.clientName)} no WhatsApp` : undefined,
  };
}
