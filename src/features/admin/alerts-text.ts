// Textos dos avisos do dono (puros, testáveis). Nada de nome de salão, pessoa ou cliente no push:
// o texto passa pelos servidores da Apple/Google. O detalhe fica no painel (só o dono entra).
import type { PushPayload } from "@/features/push/port";

export type Digest = {
  /** Salões criados ontem (dia de UTC-3). */
  newSalons: number;
  /** Salões com alguém da equipe usando o app ontem. */
  activeSalons: number;
  appointments: number;
  messagesOut: number;
  /** Salões com WhatsApp ligado no app mas desconectado na Evolution ou na Meta (lembretes não saem). */
  whatsappDown: number;
  /** Salões sem uso há mais de 7 dias (não contam os de menos de 7 dias de cadastro). */
  idleSalons: number;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function signupAlert(): PushPayload {
  return {
    title: "Bubbly Admin",
    body: "Novo estabelecimento cadastrado. Toque para ver no painel.",
    url: "/admin/uso",
    tag: "admin-signup",
  };
}

/** A Meta recusou, pausou ou mudou a categoria de um modelo do catálogo. */
export function templateAlert(templateName: string): PushPayload {
  return {
    title: "Bubbly Admin · atenção",
    body: `A Meta mudou o estado do modelo ${templateName}. Confira no painel da Meta.`,
    url: "/admin/uso",
    tag: `admin-template-${templateName}`,
  };
}

/** `unreachable` = o servidor do WhatsApp nem respondeu; reconectar o número não resolve. */
export type SupportWaAlertKind = "down" | "unreachable" | "up";

const SUPPORT_WA_BODY: Record<SupportWaAlertKind, string> = {
  down: "O WhatsApp de suporte está desconectado e a Bubbly parou de responder. Toque para conectar de novo.",
  unreachable: "O servidor do WhatsApp não responde, então a Bubbly parou de atender no suporte. Confira a Evolution no Railway.",
  up: "O WhatsApp de suporte voltou a funcionar.",
};

/** Queda ou volta do número de suporte da Bubbly. A mesma tag troca o aviso antigo pelo novo no celular. */
export function supportWaAlert(kind: SupportWaAlertKind): PushPayload {
  return { title: "Bubbly Admin", body: SUPPORT_WA_BODY[kind], url: "/admin/suporte", tag: "admin-support-wa" };
}

/** Resumo da manhã. Alerta (WhatsApp caído) vai na frente, porque é o que pede ação. */
export function digestAlert(d: Digest): PushPayload {
  const parts: string[] = [];
  if (d.whatsappDown) parts.push(`⚠️ ${plural(d.whatsappDown, "estabelecimento com WhatsApp caído", "estabelecimentos com WhatsApp caído")}`);
  if (d.newSalons) parts.push(plural(d.newSalons, "estabelecimento novo", "estabelecimentos novos"));
  parts.push(`${plural(d.activeSalons, "estabelecimento usou", "estabelecimentos usaram")} o app ontem`);
  parts.push(`${plural(d.appointments, "agendamento", "agendamentos")} e ${plural(d.messagesOut, "mensagem", "mensagens")}`);
  if (d.idleSalons) parts.push(plural(d.idleSalons, "estabelecimento parado há 7+ dias", "estabelecimentos parados há 7+ dias"));
  return {
    title: d.whatsappDown ? "Bubbly Admin · atenção" : "Bubbly Admin · ontem",
    body: parts.join(" · "),
    url: "/admin/uso",
    tag: "admin-digest",
  };
}
