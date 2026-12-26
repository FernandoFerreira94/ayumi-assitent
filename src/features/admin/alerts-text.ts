// Textos dos avisos do dono (puros, testáveis). Nada de nome de salão, pessoa ou cliente no push:
// o texto passa pelos servidores da Apple/Google. O detalhe fica no painel (só o dono entra).
import type { PushPayload } from "@/features/push/port";
import type { HandoffReason } from "@/features/suporte-ia/agent";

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
  /** Chamados não resolvidos em que a pessoa espera a equipe há mais de 24 h. */
  staleTickets: number;
  /** Sugestões do agente dos chamados que ainda dá para aprovar. */
  pendingSuggestions: number;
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

/** `daysLeft` 0 = o token geral venceu ou não deu para ler; `usd` = saldo da carteira. */
export type GupshupAlert = { kind: "token"; daysLeft: number } | { kind: "wallet"; usd: number };

/** O que para o WhatsApp de todos os salões na Gupshup: token geral vencendo ou carteira baixa. */
export function gupshupAlert(a: GupshupAlert): PushPayload {
  const renew = "Gere outro no portal da Gupshup e troque GUPSHUP_PARTNER_TOKEN no app e no worker.";
  const body =
    a.kind === "wallet"
      ? `A carteira da Gupshup está com US$ ${a.usd.toFixed(2).replace(".", ",")}. Recarregue para os salões não pararem de enviar.`
      : a.daysLeft
        ? `O token geral da Gupshup vence em ${plural(a.daysLeft, "dia", "dias")}. ${renew}`
        : `O token geral da Gupshup venceu ou não pôde ser lido. ${renew}`;
  return { title: "Bubbly Admin · atenção", body, url: "/admin/uso", tag: `admin-gupshup-${a.kind}` };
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

/** Por que a IA do suporte chamou o dono: os motivos da passagem mais os dois avisos que a rota gera sozinha. */
export type HumanAlertReason = HandoffReason | "esperando" | "falha";

export const HUMAN_ALERT_REASON: Record<HumanAlertReason, string> = {
  dinheiro: "dúvida de pagamento",
  cancelamento: "quer cancelar",
  exclusao: "quer apagar a conta",
  reembolso: "pediu reembolso",
  bug: "erro no app",
  reclamacao: "reclamação",
  pediu_pessoa: "quer falar com uma pessoa",
  nao_sei: "a Bubbly não soube responder",
  complicou: "a conversa complicou",
  esperando: "a pessoa escreveu de novo e espera você",
  falha: "a Bubbly não conseguiu responder",
};

/** Alguém do suporte precisa de você. Sem telefone, nome ou texto: o tópico do ntfy é público. */
export function supportHumanAlert(reason: HumanAlertReason): PushPayload {
  return {
    title: "Bubbly Admin",
    body: `Atendimento no WhatsApp de suporte: ${HUMAN_ALERT_REASON[reason]}.`,
    url: "/admin/suporte",
    tag: "bolha-human",
  };
}

/** Resumo da manhã. Alerta (WhatsApp caído) vai na frente, porque é o que pede ação. */
export function digestAlert(d: Digest): PushPayload {
  const parts: string[] = [];
  if (d.whatsappDown) parts.push(`⚠️ ${plural(d.whatsappDown, "estabelecimento com WhatsApp caído", "estabelecimentos com WhatsApp caído")}`);
  if (d.staleTickets)
    parts.push(plural(d.staleTickets, "chamado esperando há mais de 24 h", "chamados esperando há mais de 24 h"));
  if (d.pendingSuggestions)
    parts.push(plural(d.pendingSuggestions, "sugestão esperando você", "sugestões esperando você"));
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
