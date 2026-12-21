import { normalizePixKey } from "@/features/wallet/pix-brcode";

/**
 * Por onde o estabelecimento recebe o sinal ou o pagamento por link, do jeito que o envio decide
 * (booking-send/openCharge): Mercado Pago só com o modo escolhido, o MP ligado no servidor e a conta ativa;
 * senão vai a chave Pix própria; sem chave, nada configurado.
 */
export type Payout =
  | { kind: "mercadopago" }
  | { kind: "mercadopago_off" }
  | { kind: "pix"; key: string }
  | { kind: "none" };

export function payoutOf(t: {
  mode: "pix_key" | "mercadopago" | null | undefined;
  mpOn: boolean;
  accountActive: boolean;
  pixKey: string | null | undefined;
}): Payout {
  if (t.mode === "mercadopago" && t.mpOn) return t.accountActive ? { kind: "mercadopago" } : { kind: "mercadopago_off" };
  const key = normalizePixKey(t.pixKey) ?? (t.pixKey?.trim() || null);
  return key ? { kind: "pix", key: maskPixKey(key) } : { kind: "none" };
}

const tail = (d: string) => `final ${d.slice(-4)}`;

/** Chave Pix só com o suficiente para reconhecer (nunca a chave inteira na tela de cobrança). */
export function maskPixKey(raw: string): string {
  const key = normalizePixKey(raw) ?? raw.trim();
  const at = key.indexOf("@");
  if (at > 0) return `${key[0]}•••${key.slice(at)}`;
  if (/^[0-9a-f]{8}-/i.test(key)) return `aleatória ${tail(key)}`;
  const d = key.replace(/\D/g, "");
  if (key.startsWith("+")) return `celular ${tail(d)}`;
  if (d.length === 11) return `CPF ${tail(d)}`;
  if (d.length === 14) return `CNPJ ${tail(d)}`;
  return tail(key);
}

/** Texto do chip: curto, diz por onde o dinheiro entra. */
export function payoutLabel(p: Payout): string {
  switch (p.kind) {
    case "mercadopago":
      return "Recebe pelo Mercado Pago";
    case "mercadopago_off":
      return "Mercado Pago desconectado";
    case "pix":
      return `Recebe na sua chave Pix · ${p.key}`;
    case "none":
      return "Sem forma de receber";
  }
}

/** Precisa de atenção (nada configurado ou conta caiu): o chip vira aviso e leva a Pagamentos. */
export const payoutNeedsSetup = (p: Payout) => p.kind === "none" || p.kind === "mercadopago_off";

/** Tem chave Pix para mandar na cobrança? Uma verdade só para a tela e para o envio. */
export const hasPixKey = (t: { pixKey?: string | null } | null | undefined): boolean => !!t?.pixKey?.trim();
