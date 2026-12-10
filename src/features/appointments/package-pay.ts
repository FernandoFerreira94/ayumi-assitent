import { formatBRL, toInstant } from "@/lib/dates";
import { linkShortWhen, linkWhenLabel } from "@/features/payments/link-schedule";
import type { PackageSalePlan } from "@/features/wallet/package-sale";
import { METHOD_LABEL } from "./payment";
import type { Discount } from "./pricing";

/** Regras puras do "Pagamento do pacote" no Conferir (a folha PackagePaySheet e a linha do resumo). */

/** Padrão: tudo agora, pelo link se der; sem link, já recebido no Pix. */
export function defaultPackagePlan(t: { id: string; pricedCents: number }, canLink: boolean): PackageSalePlan {
  return {
    templateId: t.id,
    mode: "full",
    via: canLink ? "link" : "paid",
    method: canLink ? null : "pix",
    priceCents: t.pricedCents,
    depositCents: null,
    linkDate: null,
    linkTime: null,
    restDate: null,
    restTime: null,
  };
}

/**
 * Desconto do Conferir com pacote escolhido: vale sobre o preço do pacote (% arredondado ao centavo).
 * Desconto que zera ou passa do pacote é erro (`tooBig`) e não se aplica; desconto inválido também não.
 */
export function packageDiscount(
  priceCents: number,
  discount: Discount | null | "invalid",
): { discountCents: number; priceCents: number; tooBig: boolean } {
  if (!discount || discount === "invalid") return { discountCents: 0, priceCents, tooBig: false };
  const off = discount.kind === "pct" ? Math.round((priceCents * discount.value) / 100) : discount.value;
  if (off >= priceCents) return { discountCents: 0, priceCents, tooBig: true };
  const discountCents = Math.max(off, 0);
  return { discountCents, priceCents: priceCents - discountCents, tooBig: false };
}

/** A escolha guardada ainda vale? Não vale com outro pacote, sem link, ou com dia do link já passado/depois do horário. */
export function planStillValid(
  plan: PackageSalePlan,
  c: { templateId: string; priceCents: number; canLink: boolean; today: string; apptDate: string },
): boolean {
  if (plan.templateId !== c.templateId || plan.priceCents !== c.priceCents) return false;
  const usesLink = plan.via === "link" || plan.mode === "later" || plan.restDate !== null;
  if (usesLink && !c.canLink) return false;
  if (plan.linkDate !== null && (plan.linkDate < c.today || plan.linkDate > c.apptDate)) return false;
  if (plan.restDate !== null && plan.restDate < c.today) return false;
  return true;
}

/** Algum link de pagamento sai (agora ou agendado): é quando o "por onde recebe" importa. */
export const planUsesLink = (p: PackageSalePlan) => p.via === "link" || p.mode === "later" || p.restDate !== null;

/** Valor curto para a linha "Pagamento do pacote" do Conferir. */
export function planValue(p: PackageSalePlan): { text: string; tone: "wait" | "ok" } {
  const how = p.via === "paid" && p.method ? ` · ${METHOD_LABEL[p.method]}` : "";
  if (p.mode === "later" && p.linkDate && p.linkTime)
    return { text: `Link de ${formatBRL(p.priceCents)} · ${linkShortWhen(p.linkDate, p.linkTime)}`, tone: "wait" };
  if (p.mode === "split" && p.depositCents)
    return {
      text: `Sinal ${formatBRL(p.depositCents)} · resta ${formatBRL(p.priceCents - p.depositCents)}`,
      tone: p.via === "paid" ? "ok" : "wait",
    };
  return p.via === "paid"
    ? { text: `Tudo agora · recebido${how}`, tone: "ok" }
    : { text: `Tudo agora · link de ${formatBRL(p.priceCents)}`, tone: "wait" };
}

/** Linha de apoio abaixo da linha: como o sinal entra e quando sai o link do restante. */
export function planDetail(p: PackageSalePlan): string | null {
  if (p.mode !== "split" || !p.depositCents) return null;
  const sinal =
    p.via === "paid" ? `Sinal recebido${p.method ? ` (${METHOD_LABEL[p.method]})` : ""}` : "Link do sinal agora";
  const rest =
    p.restDate && p.restTime ? `link do restante ${linkShortWhen(p.restDate, p.restTime)}` : "restante fica a receber";
  return `${sinal} · ${rest}`;
}

/** Aviso depois de agendar com o pacote vendido junto; null = sem pacote vendido. `link` vem de createAppointment. */
export function packageToast(
  plan: PackageSalePlan | null,
  link: string | null | undefined,
  firstName: string,
): { kind: "success" | "warning"; title: string; description?: string } | null {
  if (!plan) return null;
  if (link === "sent") return { kind: "success", title: `Agendado. Link do pacote enviado para ${firstName}` };
  if (link === "scheduled") {
    const date = plan.linkDate ?? plan.restDate;
    const time = plan.linkTime ?? plan.restTime;
    return {
      kind: "success",
      title:
        date && time
          ? `Agendado. Link do pacote sai ${linkWhenLabel(toInstant(date, time))}`
          : "Agendado. Link do pacote agendado",
    };
  }
  if (link)
    return {
      kind: "warning",
      title: "Agendado, mas o link do pacote não saiu",
      description: "Dá para reenviar pela ficha do cliente.",
    };
  return {
    kind: "success",
    title: plan.mode === "split" ? "Agendado. Sinal do pacote recebido" : "Agendado. Pacote pago",
  };
}
