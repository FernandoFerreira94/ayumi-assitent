import { isLive } from "@/features/notifications/acoes";
import type { Aviso } from "@/features/notifications/core";
import type { AvisoDetail } from "@/features/notifications/detail";
import { OPEN_STAGES } from "@/features/waitlist/answer-rules";
import { toInstant } from "@/lib/dates";
import { firstName } from "@/lib/names";

const PERTO_MS = 3 * 3_600_000;

/** O que a Bubbly sugere em cada novidade. Regra fixa: nada aqui passa pelo modelo. */
export function sugestaoDe(aviso: Aviso, detalhe: AvisoDetail | null, now: Date): string {
  const { id } = aviso;
  if (id === "whatsapp") return "Sem ele os lembretes não saem. Sugiro conectar agora.";
  if (aviso.waitlist) {
    const { offer, entries } = aviso.waitlist;
    if (offer && OPEN_STAGES.includes(offer.stage)) return "A oferta já foi. Agora é esperar a resposta.";
    return `Sugiro oferecer para ${firstName(entries[0]?.clientName ?? "quem espera").slice(0, 30)}, que espera há mais tempo.`;
  }
  if (id.startsWith("holiday-")) return "Sugiro decidir logo, antes de alguém pedir esse dia.";
  if (id.startsWith("birthday-")) return "Sugiro mandar o parabéns pela conversa.";
  if (id.startsWith("joined-")) return "Vale conferir os horários e os serviços da pessoa nova.";
  if (id === "share-request") return "Você escolhe quais clientes o salão pode ver.";
  if (id.startsWith("to-")) return "Dá para resolver tudo de uma vez em Pendências.";

  const a = detalhe?.appointment;
  if (!a) return "Sugiro abrir a conversa e responder.";
  if (!isLive(a.status)) return "Esse horário já foi resolvido. Não precisa fazer nada.";
  if (id.startsWith("close-")) return "Já passou. Foi atendido ou faltou?";
  if (aviso.approval) return "Sugiro responder logo: o horário só vale com a sua aprovação.";
  if (aviso.intent === "cancel") return "Dá para oferecer outro horário antes de cancelar.";
  if (aviso.intent === "reschedule") return detalhe.asked ? "O horário pedido está livre. Sugiro aceitar." : "Sugiro escolher um horário novo agora.";
  if (aviso.intent === "confirm") return aviso.tone === "success" ? "Está tudo certo. Não precisa fazer nada." : "Escreveu mais alguma coisa depois. Vale ler a conversa.";
  if (id.startsWith("noreply-")) {
    if (a.status !== "pending_confirmation") return "Esse horário já foi resolvido. Não precisa fazer nada.";
    if (!a.hasPhone) return "Está sem WhatsApp no cadastro. Sugiro ligar.";
    const falta = toInstant(a.date, a.start).getTime() - now.getTime();
    return falta > PERTO_MS ? "Sugiro pedir de novo." : "Falta pouco. Sugiro chamar no WhatsApp.";
  }
  return "Só para você saber. Já está na agenda.";
}
