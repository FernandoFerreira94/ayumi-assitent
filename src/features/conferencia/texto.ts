/** Linhas e frases da tela de conferência. Puro: a tela só mostra o que sai daqui. */
import { daySpan, outsideHours, pauseOverlap } from "@/features/appointments/agenda-grid";
import { dayShort } from "@/features/appointments/day-short";
import { duration, hhmm } from "@/features/appointments/timeline";
import { weekdayOf, type Day } from "@/features/hours/slots";
import type { Linha, Efeito } from "@/components/ui/Conferencia";
import type { Outcome } from "@/features/wallet/rules";
import { formatBRL, formatTime, todayStr } from "@/lib/dates";
import { firstName } from "@/lib/names";
import type { Horario } from "./server";

type Para = "confirmed" | "cancelled" | "no_show";

function quando(iso: string): string {
  const d = new Date(iso);
  return `${dayShort(todayStr(d)).toLowerCase()}, ${formatTime(d)}`;
}

export const semMensagens = (nome: string) => `${firstName(nome)} pediu para não receber mensagens. Nada é enviado.`;

/** `para` só muda o Confirmar, que acrescenta o que ainda falta receber. */
export function linhasDoHorario(h: Horario, para?: Para): Linha[] {
  const falta = h.priceCents - h.paidCents;
  return [
    { label: "Cliente", value: h.clientName },
    { label: "Serviço", value: h.service },
    ...(h.professional ? [{ label: "Profissional", value: h.professional }] : []),
    { label: "Quando", value: quando(h.startsAt) },
    { label: "Valor", value: formatBRL(h.priceCents) },
    ...(h.paidCents > 0 ? [{ label: "Já pago", value: formatBRL(h.paidCents) }] : []),
    ...(para === "confirmed" && falta > 0 ? [{ label: "Falta receber", value: formatBRL(falta) }] : []),
  ];
}

export function efeitosDoStatus(para: Para, h: Horario, w: Outcome | null): Efeito[] {
  if (para === "confirmed")
    return [{ tom: "ok", texto: "O horário fica como confirmado. Nenhuma mensagem é enviada agora." }];
  const dinheiro = [
    w && w.toCredit > 0 ? `${formatBRL(w.toCredit)} viram crédito para ${firstName(h.clientName)}.` : "",
    w && w.retained > 0 ? `O sinal de ${formatBRL(w.retained)} fica para o estabelecimento.` : "",
    w?.sessionBack ? "A sessão volta para o pacote." : "",
  ];
  const baixa = h.baixaCents > 0 ? `O recebimento de ${formatBRL(h.baixaCents)} lançado ao concluir é desfeito.` : "";
  const frases =
    para === "cancelled"
      ? ["O horário fica livre.", ...dinheiro, baixa, h.optedOut && h.hasPhone ? semMensagens(h.clientName) : ""]
      : [
          ...dinheiro,
          h.temPacote && !w?.sessionBack ? "A sessão do pacote conta como usada." : "",
          baixa,
          "Nenhuma mensagem é enviada.",
        ];
  return [{ tom: para === "cancelled" ? "fail" : "wait", texto: frases.filter(Boolean).join(" ") }];
}

/** Aviso no WhatsApp só faz sentido com telefone, sem SAIR e antes do horário. */
export const podeAvisar = (h: Horario, now: Date): boolean => h.hasPhone && !h.optedOut && new Date(h.startsAt) > now;

type Momento = { date: string; time: string; professional?: string };

/** Antes e depois de um horário que muda. Sai do que a tela mostrou: remarcar não tem leitura do servidor. */
export type Mudanca = {
  cliente: string;
  servico: string;
  servicoAntes?: string;
  preco?: string;
  /** Em minutos; a linha só aparece quando muda. */
  duracao?: { de: number; para: number };
  de: Momento;
  para: Momento;
  /** Faixa da pausa que o horário novo pega, "12:00 às 13:00". */
  pausa?: string;
  foraDoExpediente?: boolean;
  podeAvisar: boolean;
  /** Separado de `podeAvisar`: horário no passado também não avisa, mas não é falta de WhatsApp. */
  semTelefone?: boolean;
  /** Respondeu SAIR */
  optedOut?: boolean;
  /** O servidor manda o aviso mesmo sem a caixa (horário novo já na janela do 1º lembrete) */
  saiSozinho?: boolean;
};

/**
 * Pausa e "fora do expediente" do horário novo. `week` é o expediente de quem atende; sem ele não se afirma nada.
 */
export function avisosDoExpediente(
  para: { date: string; time: string },
  minutes: number,
  week: Day[] | null | undefined,
): { pausa?: string; foraDoExpediente?: boolean } {
  if (!week) return {};
  const pause = pauseOverlap({ date: para.date, time: para.time, minutes, week });
  const start = Number(para.time.slice(0, 2)) * 60 + Number(para.time.slice(3));
  return {
    pausa: pause ? `${hhmm(pause.start)} às ${hhmm(pause.end)}` : undefined,
    foraDoExpediente: outsideHours({ start, end: start + Math.max(minutes, 1) }, daySpan(week[weekdayOf(para.date)] ?? null)),
  };
}

const tempo = (min: number) => duration({ start: 0, end: min });
const momento = (m: Momento) => `${dayShort(m.date).toLowerCase()}, ${m.time}`;

export function conferenciaDaMudanca(m: Mudanca): { titulo: string; linhas: Linha[]; efeitos: Efeito[]; caixa?: string } {
  const nome = firstName(m.cliente);
  const antes = <T extends string>(de: T | undefined, para: T) => (de && de !== para ? { antes: de } : {});
  const linhas: Linha[] = [
    { label: "Cliente", value: m.cliente },
    { label: "Serviço", value: m.servico, ...antes(m.servicoAntes, m.servico) },
    ...(m.para.professional
      ? [{ label: "Profissional", value: m.para.professional, ...antes(m.de.professional, m.para.professional) }]
      : []),
    { label: "Quando", value: momento(m.para), ...antes(momento(m.de), momento(m.para)) },
    ...(m.duracao && m.duracao.de !== m.duracao.para
      ? [{ label: "Duração", value: tempo(m.duracao.para), antes: tempo(m.duracao.de) }]
      : []),
    ...(m.preco ? [{ label: "Valor", value: m.preco }] : []),
  ];
  const optedOut = !!m.optedOut && !m.semTelefone;
  const oferece = m.podeAvisar && !optedOut && !m.saiSozinho;
  const aviso = optedOut
    ? semMensagens(m.cliente)
    : m.saiSozinho
      ? `${nome} recebe o aviso no WhatsApp: o novo horário já está dentro do prazo do lembrete.`
      : m.podeAvisar
    ? `${nome} ainda não sabe da mudança. Marque abaixo se quiser avisar agora.`
    : m.semTelefone
      ? `${nome} não tem WhatsApp. Avise por onde vocês conversam.`
      : // Só a profissional mudou: o servidor não manda nada, e o resumo diz
        momento(m.de) === momento(m.para)
        ? "Nenhuma mensagem é enviada."
        : "";
  const efeitos: Efeito[] = [
    ...(aviso ? [{ tom: "info" as const, texto: aviso }] : []),
    ...(m.pausa ? [{ tom: "wait" as const, texto: `Pega sua pausa, das ${m.pausa}.` }] : []),
    ...(m.foraDoExpediente ? [{ tom: "wait" as const, texto: "Fica fora do expediente." }] : []),
  ];
  return {
    titulo: "Remarcar para este horário?",
    linhas,
    efeitos,
    caixa: oferece ? `Avisar ${nome} no WhatsApp` : undefined,
  };
}
