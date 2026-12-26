/** Linhas e frases da tela de conferência. Puro: a tela só mostra o que sai daqui. */
import { dayShort } from "@/features/appointments/day-short";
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
      ? ["O horário fica livre.", ...dinheiro, baixa]
      : [
          ...dinheiro,
          h.temPacote && !w?.sessionBack ? "A sessão do pacote conta como usada." : "",
          baixa,
          "Nenhuma mensagem é enviada.",
        ];
  return [{ tom: para === "cancelled" ? "fail" : "wait", texto: frases.filter(Boolean).join(" ") }];
}

/** Aviso no WhatsApp só faz sentido com telefone e antes do horário. */
export const podeAvisar = (h: Horario, now: Date): boolean => h.hasPhone && new Date(h.startsAt) > now;
