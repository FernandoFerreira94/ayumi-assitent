import type { IconName, Tint } from "@/components/ui/Icon";
import type { MessageKey, MessageSettings } from "./core";
import { DEFAULT_REPLY, type ReplyKind } from "./text";

/**
 * Central de mensagens (Ajustes > Mensagens): as mensagens editáveis em grupos, na ordem da jornada da cliente.
 * Arquivo puro (sem banco nem React) para a tela e os testes.
 */
export const MESSAGE_GROUPS: { title: string; hint: string; icon: IconName; tint: Tint; keys: MessageKey[] }[] = [
  { title: "Ao agendar", hint: "Logo que você marca", icon: "calendar", tint: "lavender", keys: ["booking"] },
  { title: "Lembretes", hint: "Antes do horário", icon: "clock", tint: "orange", keys: ["first", "second", "deposit"] },
  {
    title: "Mudanças no horário",
    hint: "Quando você mexe no horário",
    icon: "reschedule",
    tint: "blue",
    keys: ["reschedule", "cancel"],
  },
  {
    title: "Respostas do cliente",
    hint: "Quando ele responde 1, 2 ou 3",
    icon: "chat",
    tint: "green",
    keys: ["replies"],
  },
];

export const MESSAGE_NAME: Record<MessageKey, string> = {
  booking: "Agendamento",
  first: "1º aviso",
  second: "2º aviso",
  deposit: "Sinal pendente",
  reschedule: "Remarcação",
  cancel: "Cancelamento",
  replies: "Respostas",
};

/** A frase debaixo do título da folha. */
export const MESSAGE_ABOUT: Record<MessageKey, string> = {
  booking: "Confirma que o horário foi marcado",
  first: "Lembra o cliente do horário",
  second: "Igual ao 1º aviso, mais perto do horário",
  deposit: "Lembra do sinal que falta",
  reschedule: "Avisa o novo dia e horário",
  cancel: "Avisa que o horário foi cancelado",
  replies: "Quando ele responde ao aviso",
};

/** O que a cliente deixa de receber: aparece ao desativar e no editor desligado. */
export const OFF_CONSEQUENCE: Record<MessageKey, string> = {
  booking:
    "O cliente não recebe nada quando você marca. Se você pedir sinal, a mensagem com o valor e o Pix continua saindo. O 1º aviso continua saindo, se estiver ligado.",
  first:
    "O cliente não recebe o lembrete nem o pedido para confirmar o horário. Se o 2º aviso estiver ligado, ele vira o único lembrete.",
  second: "O cliente não recebe o lembrete perto do horário.",
  deposit:
    "Quem tem sinal pendente não recebe lembrete nem cobrança antes do horário. O horário continua só reservado até você marcar o sinal como recebido.",
  reschedule: "O cliente não fica sabendo pelo WhatsApp quando você muda o dia ou o horário.",
  cancel: "O cliente não recebe aviso quando você cancela, mesmo com “Avisar o cliente” ligado.",
  replies:
    "Quando o cliente responder 1, 2 ou 3, o app entende e avisa você, mas ele não recebe nenhuma resposta automática.",
};

/** Abas das respostas, na ordem das opções do aviso (1 Confirmado, 2 Reagendar, 3 Cancelar). */
export const REPLY_TABS: {
  kind: ReplyKind;
  label: string;
  field: "replyConfirm" | "replyReschedule" | "replyCancel";
}[] = [
  { kind: "confirm", label: "Confirmado", field: "replyConfirm" },
  { kind: "reschedule", label: "Reagendar", field: "replyReschedule" },
  { kind: "cancel", label: "Cancelar", field: "replyCancel" },
];

export function isOn(key: MessageKey, s: MessageSettings): boolean {
  switch (key) {
    case "booking":
      return s.bookingOn;
    case "first":
      return s.first;
    case "second":
      return s.secondHours !== null;
    case "deposit":
      return s.depositOn;
    case "reschedule":
      return s.rescheduleOn;
    case "cancel":
      return s.cancelOn;
    case "replies":
      return s.replyOn;
  }
}

/** Texto próprio da dona (diferente do padrão do app). */
export function isEdited(key: MessageKey, s: MessageSettings): boolean {
  const own = (t: string | null, fallback?: string) => !!t?.trim() && t.trim() !== fallback;
  switch (key) {
    case "booking":
      return own(s.bookingTemplate);
    case "first":
      return own(s.reminderTemplate);
    case "second":
      return own(s.secondTemplate);
    case "deposit":
      return own(s.depositTemplate);
    case "reschedule":
      return own(s.rescheduleTemplate);
    case "cancel":
      return own(s.cancelTemplate);
    case "replies":
      return REPLY_TABS.some((t) => own(s[t.field], DEFAULT_REPLY[t.kind]));
  }
}

/** Quando sai: linha curta debaixo do nome (com as horas dos avisos). */
export function whenLabel(key: MessageKey, s: MessageSettings): string {
  switch (key) {
    case "booking":
      return "Sai ao criar o agendamento";
    case "first":
      return `Sai ${s.hours} h antes`;
    case "second":
      return `Sai ${s.secondHours ?? 3} h antes`;
    case "deposit":
      return "No lugar do 1º e do 2º aviso, enquanto falta o sinal";
    case "reschedule":
      return "Sai ao mudar o dia ou o horário";
    case "cancel":
      return "Sai ao cancelar com “Avisar o cliente” ligado";
    case "replies":
      return "Só quando ele responde 1, 2 ou 3 ao aviso";
  }
}

export const ALL_KEYS = MESSAGE_GROUPS.flatMap((g) => g.keys);

/** "5 de 6 mensagens ativas" e quem está desligada. */
export function activeSummary(s: MessageSettings): { on: number; total: number; off: MessageKey[] } {
  const off = ALL_KEYS.filter((k) => !isOn(k, s));
  return { on: ALL_KEYS.length - off.length, total: ALL_KEYS.length, off };
}

/** Linha de apoio do resumo: "Desligada: 2º aviso", "Desligadas: 2º aviso e Respostas" ou "Todas ligadas". */
export function offLine(off: MessageKey[]): string {
  if (!off.length) return "Todas ligadas: o cliente recebe tudo";
  const names = off.map((k) => MESSAGE_NAME[k]);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
  return `${names.length === 1 ? "Desligada" : "Desligadas"}: ${list}`;
}

/** Um grupo da Central resumido para o aviso antes de conectar o WhatsApp (dados prontos para o cliente). */
export type GroupBrief = { title: string; icon: IconName; tint: Tint; on: number; total: number; edited: boolean };

/** O que vai sair assim que o WhatsApp conectar: por grupo, quantas ligadas e se tem texto da dona. */
export function groupsBrief(s: MessageSettings): GroupBrief[] {
  return MESSAGE_GROUPS.map((g) => ({
    title: g.title,
    icon: g.icon,
    tint: g.tint,
    on: g.keys.filter((k) => isOn(k, s)).length,
    total: g.keys.length,
    edited: g.keys.some((k) => isEdited(k, s)),
  }));
}

/** Selo do grupo: "Ligada", "Ligadas", "1 de 2 ligadas", "Desligada" ou "Desligadas". */
export function briefBadge({ on, total }: Pick<GroupBrief, "on" | "total">): string {
  if (on === total) return total > 1 ? "Ligadas" : "Ligada";
  if (on === 0) return total > 1 ? "Desligadas" : "Desligada";
  return `${on} de ${total} ligadas`;
}
