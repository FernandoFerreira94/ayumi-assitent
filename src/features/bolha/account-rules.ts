// Ferramentas de consulta da Bolha na conta vinculada: definições e textos (puro, testável sem banco).
import { PLANS } from "@/features/billing/plans";
import type { PlanView } from "@/features/billing/view";

export type AccountToolName = "estado_whatsapp" | "plano_e_teste" | "mensagens_com_falha";
export type AccountRunner = (name: AccountToolName) => Promise<string>;
export type FailedMessages = { sent: number; failed: number; lastFailedAt: Date | null };

const NO_INPUT = { type: "object" as const, properties: {}, additionalProperties: false };

/** Sem parâmetro nenhum: o estabelecimento vem do vínculo do telefone, nunca do modelo. */
export const ACCOUNT_TOOLS = [
  {
    name: "estado_whatsapp",
    description:
      "Diz se o WhatsApp do estabelecimento está conectado na Bubbly agora. Use quando a pessoa falar de lembrete que não chegou, mensagem que não sai ou WhatsApp desconectado.",
    input_schema: NO_INPUT,
  },
  {
    name: "plano_e_teste",
    description:
      "Diz a situação da assinatura do estabelecimento: teste grátis e até quando, plano ativo, próxima cobrança, pagamento atrasado, cancelada ou só consulta. Use em dúvida de plano, cobrança ou acesso.",
    input_schema: NO_INPUT,
  },
  {
    name: "mensagens_com_falha",
    description:
      "Conta quantas mensagens o estabelecimento mandou aos clientes nos últimos 7 dias e quantas falharam. Use quando a pessoa disser que os clientes não recebem as mensagens.",
    input_schema: NO_INPUT,
  },
] as const;

export const ACCOUNT_TOOL_NAMES: ReadonlySet<string> = new Set(ACCOUNT_TOOLS.map((t) => t.name));

const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const day = (iso: string | Date) => dayFmt.format(typeof iso === "string" ? new Date(iso) : iso);
const planName = (id: string | null) => PLANS.find((p) => p.id === id)?.name ?? "o plano";

/** Situação da assinatura em uma ou duas frases, sem valor (o bot fala de preço só pela base). */
export function planText(v: PlanView): string {
  switch (v.state) {
    case "off":
      return "A cobrança ainda não começou: a conta usa a Bubbly de graça por enquanto, com tudo liberado.";
    case "courtesy":
      return "A conta está em cortesia: uso liberado sem cobrança.";
    case "trial":
      return v.trialEndsAt
        ? `A conta está no teste grátis, que vai até ${day(v.trialEndsAt)}. Para continuar depois, é só escolher um plano em Ajustes > Plano.`
        : "A conta está no teste grátis. Para continuar depois, é só escolher um plano em Ajustes > Plano.";
    case "none":
      return "A conta não tem assinatura. Dá para assinar em Ajustes > Plano.";
    case "pending":
      return "Há uma assinatura esperando a confirmação do pagamento no Mercado Pago.";
    case "active": {
      const next = v.nextPaymentAt ? ` A próxima cobrança é em ${day(v.nextPaymentAt)}.` : "";
      const until = v.cancelAtPeriodEnd && v.currentPeriodEnd ? ` Foi cancelada e segue valendo até ${day(v.currentPeriodEnd)}.` : "";
      return `Assinatura ativa: ${planName(v.planId)}${v.interval === "year" ? " (anual)" : ""}.${until || next}`;
    }
    case "past_due":
      return "O último pagamento da assinatura não passou. É preciso atualizar a forma de pagamento em Ajustes > Plano; chame uma pessoa se a dúvida for de cobrança.";
    case "canceled":
      return v.currentPeriodEnd
        ? `A assinatura foi cancelada e vale até ${day(v.currentPeriodEnd)}.`
        : "A assinatura foi cancelada.";
    case "read_only": {
      const why = v.readOnlyReason === "trial" ? "o teste grátis acabou" : "a assinatura foi cancelada";
      const until = v.readOnlyUntil ? `, até ${day(v.readOnlyUntil)}` : "";
      return `A conta está só para consulta porque ${why}${until}. Para voltar a usar tudo, é só assinar em Ajustes > Plano; nada se perde até lá.`;
    }
  }
}

export function whatsappText(state: "open" | "other" | "unavailable"): string {
  if (state === "open") return "O WhatsApp do estabelecimento está conectado.";
  if (state === "other")
    return "O WhatsApp do estabelecimento está desconectado. É preciso conectar de novo em Ajustes > WhatsApp com o código de pareamento.";
  return "Não deu para ver o estado do WhatsApp agora (pode não ter sido conectado ainda). Conectar fica em Ajustes > WhatsApp.";
}

export function failedText(f: FailedMessages, now: Date): string {
  if (f.sent === 0) return "Nos últimos 7 dias o estabelecimento não mandou mensagens aos clientes pela Bubbly.";
  if (f.failed === 0) return `Nos últimos 7 dias saíram ${f.sent} mensagens e nenhuma falhou.`;
  const last = f.lastFailedAt ? ` A última falha foi em ${day(f.lastFailedAt)}.` : "";
  const recent = f.lastFailedAt && now.getTime() - f.lastFailedAt.getTime() < 86_400_000 ? " (nas últimas 24 h)" : "";
  return `Nos últimos 7 dias saíram ${f.sent} mensagens e ${f.failed} falharam${recent}.${last} Falha costuma ser WhatsApp desconectado ou número do cliente errado.`;
}

export type AccountToolInput =
  | { name: "estado_whatsapp"; state: "open" | "other" | "unavailable" }
  | { name: "plano_e_teste"; plan: PlanView }
  | { name: "mensagens_com_falha"; failed: FailedMessages };

export function accountToolText(i: AccountToolInput, now: Date): string {
  switch (i.name) {
    case "estado_whatsapp":
      return whatsappText(i.state);
    case "plano_e_teste":
      return planText(i.plan);
    case "mensagens_com_falha":
      return failedText(i.failed, now);
  }
}
