import type { AppointmentView } from "@/features/recent-actions/store";
import type { Aviso } from "./core";
import type { AvisoDetail } from "./detail";
import { hourLabel, slotLabel } from "./dia";
import { OPEN_STAGES } from "@/features/waitlist/answer-rules";
import { formatBRL, formatTime, todayStr, toInstant } from "@/lib/dates";

export type AcaoId =
  | "confirmar"
  | "pedir"
  | "aceitar"
  | "escolher"
  | "remarcar"
  | "whatsapp"
  | "editar"
  | "cancelar"
  | "aprovar"
  | "recusar"
  | "oferecer"
  | "agendar"
  | "ir"
  | "atendido"
  | "faltou"
  | "desfazer";

export type Acoes = { principal: { id: AcaoId; label: string } | null; outras: AcaoId[] };

/** Nome de cada ação fora do botão principal. */
export const ACAO_LABEL: Record<AcaoId, string> = {
  confirmar: "Confirmar horário",
  pedir: "Pedir de novo",
  aceitar: "Aceitar",
  escolher: "Escolher horário",
  remarcar: "Remarcar",
  whatsapp: "WhatsApp",
  editar: "Editar",
  cancelar: "Cancelar",
  aprovar: "Aprovar",
  recusar: "Recusar",
  oferecer: "Oferecer",
  agendar: "Agendar",
  ir: "Abrir",
  atendido: "Foi atendido",
  faltou: "Faltou",
  desfazer: "Desfazer",
};

const NONE: Acoes = { principal: null, outras: [] };
const main = (id: AcaoId, label = ACAO_LABEL[id]) => ({ id, label });

export const isLive = (s: AppointmentView["status"]) =>
  s === "pending_confirmation" || s === "confirmed" || s === "reschedule_requested";

/** Os avisos que falam do app (não de um horário): só levam à tela de hoje. */
function destino(id: Aviso["id"]): string | null {
  if (id === "whatsapp") return "Conectar de novo";
  if (id === "google") return "Conectar Google Agenda";
  if (id === "share-request") return "Escolher clientes";
  if (id.startsWith("holiday-")) return "Decidir o feriado";
  if (id.startsWith("joined-")) return "Ver equipe";
  if (id.startsWith("to-") || id === "unsynced") return "Ver pendências";
  return null;
}

/** O que dá para fazer em cada card, conforme o aviso e o horário como está agora (tabela do spec). */
export function avisoAcoes(aviso: Aviso, detail: AvisoDetail | null): Acoes {
  const goto = destino(aviso.id);
  if (goto) return { principal: main("ir", goto), outras: [] };
  if (detail?.readOnly) return NONE;
  if (aviso.waitlist) {
    const open = !!aviso.waitlist.offer && OPEN_STAGES.includes(aviso.waitlist.offer.stage);
    return { principal: main("oferecer", open ? "Ver oferta" : "Oferecer"), outras: ["agendar"] };
  }
  if (aviso.id.startsWith("birthday-")) return { principal: main("whatsapp", "Abrir conversa"), outras: [] };
  if (!detail) return NONE;
  const a = detail.appointment;
  if (!a) return aviso.id.startsWith("message-") ? { principal: main("whatsapp", "Abrir conversa"), outras: [] } : NONE;
  const phone = a.hasPhone;
  const keep = (ids: AcaoId[]) => ids.filter((x) => phone || (x !== "whatsapp" && x !== "pedir"));
  if (!isLive(a.status)) return { principal: null, outras: keep(a.status === "done" ? ["editar", "whatsapp"] : ["whatsapp"]) };
  if (aviso.id.startsWith("close-")) return { principal: main("atendido"), outras: keep(["faltou", "remarcar", "whatsapp"]) };
  if (aviso.approval) return { principal: main("aprovar"), outras: keep(["whatsapp", "recusar"]) };
  if (aviso.id.startsWith("noreply-")) {
    const waiting = a.status === "pending_confirmation";
    return {
      principal: waiting ? main("confirmar") : null,
      outras: keep(waiting ? ["pedir", "remarcar", "whatsapp", "cancelar"] : ["remarcar", "whatsapp", "cancelar"]),
    };
  }
  if (aviso.intent === "reschedule") {
    const asked = detail.asked;
    return asked
      ? {
          principal: main("aceitar", `Aceitar ${slotLabel(asked.date, asked.time, new Date())}`),
          outras: keep(["remarcar", "whatsapp", "cancelar"]),
        }
      : { principal: main("escolher"), outras: keep(["whatsapp", "cancelar"]) };
  }
  if (aviso.intent === "cancel") return { principal: main("cancelar", "Cancelar horário"), outras: keep(["remarcar", "whatsapp"]) };
  const all: AcaoId[] = keep(["editar", "remarcar", "whatsapp", "cancelar"]);
  if (aviso.intent === "confirm") return { principal: null, outras: all };
  return { principal: main("ir", "Ver na agenda"), outras: all };
}

/** As informações do card aberto, na ordem; o que está vazio não aparece. */
export function avisoFatos(detail: AvisoDetail, now: Date): { label: string; value: string }[] {
  const a = detail.appointment;
  const facts: { label: string; value: string }[] = [];
  if (a) {
    const end = formatTime(new Date(toInstant(a.date, a.start).getTime() + a.minutes * 60_000));
    facts.push({ label: "Serviço", value: a.serviceName });
    facts.push({ label: "Horário", value: `${slotLabel(a.date, a.start, now)} às ${hourLabel(end)}` });
    if (a.dueCents > 0) facts.push({ label: "Valor", value: `${formatBRL(a.dueCents)} a receber` });
    if (detail.toldAt) {
      const at = new Date(detail.toldAt);
      facts.push({ label: "Aviso enviado", value: slotLabel(todayStr(at), formatTime(at), now) });
    }
  }
  if (detail.message) facts.push({ label: "Mensagem", value: `“${detail.message.slice(0, 120)}”` });
  return facts;
}
