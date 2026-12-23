import type Anthropic from "@anthropic-ai/sdk";
import type { PhoneTicket } from "@/features/chamados/whatsapp";
import type { Sender } from "./identify";
import { abrirFichas } from "./guia";

/**
 * Lista fechada de ferramentas do agente. O estúdio sempre vem do contexto montado pelo código
 * (`ctx.tenantId`), nunca de um parâmetro do modelo: uma mensagem com ordem embutida não troca de conta.
 */
export type ToolContext = { phone: string; sender: Sender; tenantId: string | null; verified: boolean; tickets: PhoneTicket[] };

export type ToolName =
  | "abrir_ficha"
  | "ver_conta"
  | "ver_pagamentos"
  | "reenviar_link_app"
  | "enviar_link_redefinir_senha"
  | "enviar_link_conectar_whatsapp";

/** Resumo da assinatura do estúdio. Sem nenhum dado das clientes do salão. */
export type AccountSummary = {
  plan: string;
  status: "teste" | "ativa" | "atrasada" | "cancelada";
  trialDaysLeft: number | null;
  nextPayment: { date: string; amountCents: number } | null;
  whatsappConnected: boolean;
  staffCount: number;
};

export type PaymentRow = {
  date: string;
  amountCents: number;
  status: "pago" | "pendente" | "recusado" | "estornado";
  method: "cartao" | "pix";
};

export type ToolDeps = {
  account(tenantId: string): Promise<AccountSummary>;
  payments(tenantId: string): Promise<PaymentRow[]>;
  sendAppLink(phone: string): Promise<boolean>;
  sendPasswordReset(tenantId: string): Promise<boolean>;
  sendConnectLink(tenantId: string, phone: string): Promise<boolean>;
};

export type ToolResult = { ok: boolean; data: unknown };

const noInput = { type: "object" as const, properties: {} };

export const TOOL_DEFS: Anthropic.Tool[] = [
  {
    name: "abrir_ficha",
    description:
      "Abre a ficha do guia do app (passo a passo e link) pelo id do índice. Use antes de explicar como fazer algo. Até 2 ids, só se a pessoa perguntou de dois assuntos.",
    input_schema: {
      type: "object",
      properties: { ids: { type: "array", items: { type: "string" }, description: "Ids da lista do guia, como estão escritos lá." } },
      required: ["ids"],
    },
  },
  { name: "ver_conta", description: "Mostra plano, situação da assinatura, dias de teste, próxima cobrança, WhatsApp conectado e tamanho da equipe do estúdio desta conversa.", input_schema: noInput },
  { name: "ver_pagamentos", description: "Mostra os 3 últimos pagamentos da assinatura do estúdio desta conversa.", input_schema: noInput },
  { name: "reenviar_link_app", description: "Manda de novo, neste WhatsApp, o link para instalar o app.", input_schema: noInput },
  { name: "enviar_link_redefinir_senha", description: "Manda para o e-mail do dono do estúdio o link de criar uma senha nova.", input_schema: noInput },
  { name: "enviar_link_conectar_whatsapp", description: "Manda neste WhatsApp o link da tela de conectar o WhatsApp do estúdio.", input_schema: noInput },
];

/** Ferramentas que a profissional não usa: plano, pagamento e configuração do estúdio são do dono. */
const OWNER_ONLY = new Set<ToolName>(["ver_conta", "ver_pagamentos", "enviar_link_redefinir_senha", "enviar_link_conectar_whatsapp"]);

const sent = (ok: boolean): ToolResult => (ok ? { ok: true, data: "enviado" } : { ok: false, data: "falhou" });

function isToolName(name: string): name is ToolName {
  return TOOL_DEFS.some((t) => t.name === name);
}

/** Estúdio da conversa, só se for um dos estúdios da pessoa (ou de número vinculado por código). */
function accountTenant(ctx: ToolContext): string | null {
  if (!ctx.tenantId) return null;
  if (ctx.sender.tenants.length && !ctx.sender.tenants.some((t) => t.id === ctx.tenantId)) return null;
  return ctx.tenantId;
}

export async function runTool(name: string, input: unknown, ctx: ToolContext, deps: ToolDeps): Promise<ToolResult> {
  if (!isToolName(name)) return { ok: false, data: "ferramenta_inexistente" };

  if (name === "abrir_ficha") {
    const raw = (input as { ids?: unknown } | null)?.ids;
    const ids = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : [];
    return abrirFichas(ids, ctx.sender.kind);
  }

  // Endereço público, mandado só para quem escreveu: não depende de ter conta
  if (name === "reenviar_link_app") return sent(await deps.sendAppLink(ctx.phone));

  const tenantId = accountTenant(ctx);
  // "sem_conta" aqui faria o modelo dizer que a conta não existe; ela só não foi escolhida ainda
  if (!ctx.tenantId && ctx.sender.tenants.length > 1) return { ok: false, data: "use_template_qual_estudio" };
  if (!tenantId) return { ok: false, data: "sem_conta" };
  if (ctx.sender.kind === "unknown" && !ctx.verified) return { ok: false, data: "nao_verificado" };
  if (ctx.sender.kind === "staff" && OWNER_ONLY.has(name)) return { ok: false, data: "so_dono" };

  switch (name) {
    case "ver_conta":
      return { ok: true, data: await deps.account(tenantId) };
    case "ver_pagamentos":
      return { ok: true, data: (await deps.payments(tenantId)).slice(0, 3) };
    case "enviar_link_redefinir_senha":
      return sent(await deps.sendPasswordReset(tenantId));
    case "enviar_link_conectar_whatsapp":
      return sent(await deps.sendConnectLink(tenantId, ctx.phone));
  }
}
