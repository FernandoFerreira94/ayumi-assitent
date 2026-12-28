// Textos fixos dos comandos do dono e a mensagem que a pessoa recebe. O modelo não escreve nenhum deles.
import { formatDateBR } from "./dates";
import type { LeadRow } from "./leads";
import type { Order } from "./rules";
import { phoneLabel } from "@/lib/phone";
import type { GrantRefusal } from "@/features/billing/trial-grant";

const SIGNUP = "https://app.bubbly.app.br/login";
const APP = "https://app.bubbly.app.br";

export const CONFIRM_END = "Posso fazer?";
export const CANCELED = "Tudo bem, não fiz nada.";
export const EXPIRED = "Esse pedido passou do tempo. Me manda de novo?";
export const NOT_UNDERSTOOD = "Não consegui entender agora. Me manda de novo?";
export const CANT_DO =
  "Por aqui eu só salvo contato, libero dias grátis, mando boas-vindas e busco um contato salvo. O resto é no Admin.";
export const CONFLICT = "Esse telefone e esse e-mail são de contatos diferentes. Confira no Admin.";
export const MANY_ACCOUNTS = "Achei mais de uma conta com esse telefone. Qual é o e-mail da conta?";
export const FAILED = "Não consegui fazer agora. Confira no Admin e me manda de novo.";
export const tooManyGrants = (n: number) => `Já foram ${n} liberações hoje. Use o Admin ou tente amanhã.`;
export const tooManyWelcomes = (n: number) => `Já foram ${n} mensagens hoje. Tente amanhã.`;

export const REFUSALS: Record<GrantRefusal, string> = {
  subscribed: "Essa conta já tem assinatura. Para dar cortesia, use o Admin.",
  closed: "Essa conta está encerrada. Veja no Admin.",
  test_account: "Essa é uma conta de teste interno. Use o Admin.",
  not_found: FAILED,
};

const who = (o: Order) => [o.lead.name, o.lead.phone ? phoneLabel(o.lead.phone) : o.lead.email].join(", ");

/** `endsAt`: fim do teste de quem já tem conta; null = dias contados do cadastro. */
export function confirmText(o: Order, endsAt: Date | null): string {
  const lines = ["Confere pra mim? 🫧", who(o), "• Salvar o contato"];
  if (o.days !== null)
    lines.push(`• ${o.days} dias grátis${endsAt ? `: o teste vai até ${formatDateBR(endsAt)}` : ", contados do cadastro"}`);
  if (o.welcome) lines.push("• Mandar as boas-vindas com o link agora");
  lines.push(CONFIRM_END);
  return lines.join("\n");
}

export const savedText = (o: Order) => `Salvei: ${who(o)}.`;

export function welcomeMessage(o: Order, endsAt: Date | null, hasAccount: boolean): string {
  const hi = `Oi, ${o.lead.name}! Eu sou a Bubbly 🫧`;
  const bye = "Qualquer dúvida, é só me responder aqui 💜";
  if (hasAccount) {
    const middle = endsAt
      ? `Seu teste grátis agora vai até ${formatDateBR(endsAt)}. É só entrar por aqui: ${APP}`
      : `É só entrar por aqui: ${APP}`;
    return [hi, middle, bye].join("\n\n");
  }
  if (o.days === null) return [hi, `Crie sua conta por aqui: ${SIGNUP}`, bye].join("\n\n");
  return [
    hi,
    `Você ganhou ${o.days} dias grátis para testar a agenda e a gestão do seu negócio.`,
    `Crie sua conta por aqui: ${SIGNUP}\nNo cadastro, informe este mesmo número de telefone e os dias entram sozinhos.`,
    bye,
  ].join("\n\n");
}

export type WelcomeResult = "sent" | "opt_out" | "rejected" | "unknown";

const WHY: Record<Exclude<WelcomeResult, "sent">, string> = {
  rejected: "mas esse número não tem WhatsApp.",
  unknown: "mas não sei se a mensagem saiu. Confira a conversa.",
  opt_out: "mas essa pessoa pediu para não receber mensagens.",
};

export function doneText(o: Order, endsAt: Date | null, welcome: WelcomeResult | null): string {
  const days = o.days === null ? null : endsAt ? `teste até ${formatDateBR(endsAt)}` : `${o.days} dias reservados`;
  const done = ["Contato salvo", days].filter((x): x is string => !!x);
  if (welcome && welcome !== "sent") return `${done.join(" e ")}, ${WHY[welcome]}`;
  if (welcome) done.push("boas-vindas enviadas");
  const last = done.pop()!;
  return `Feito! ${done.length ? `${done.join(", ")} e ${last}` : last}.`;
}

function leadLine(l: LeadRow): string {
  const facts = [
    l.tenantId ? "tem conta" : l.grantDays ? `${l.grantDays} dias reservados` : null,
    l.welcomedAt ? "boas-vindas enviadas" : null,
  ].filter(Boolean);
  return `• ${l.name}, ${l.phone ? phoneLabel(l.phone) : l.email}${facts.length ? `: ${facts.join(", ")}` : ""}`;
}

export const foundText = (term: string, leads: LeadRow[]) =>
  leads.length ? `Achei:\n${leads.map(leadLine).join("\n")}` : `Não achei contato com “${term}”.`;

export const alertText = (o: Order) =>
  `Comando pelo WhatsApp: ${[o.days !== null && `${o.days} dias grátis`, o.welcome && "1 mensagem"].filter(Boolean).join(" e ")}`;
