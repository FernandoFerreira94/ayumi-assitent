/** Motivo de cartão recusado em poucas famílias, para a cliente entender o que fazer (sem expor o código cru). */
export type RejectReason = "funds" | "data" | "authorize" | "blocked" | "duplicate" | "generic";

export function rejectReason(detail?: string | null): RejectReason {
  const d = detail ?? "";
  if (/insufficient|amount_limit|max_amount/.test(d)) return "funds";
  if (/bad_filled|invalid_|security_code|expiration|card_number|bad_request/.test(d)) return "data";
  if (/call_for_authorize|required_call|authorize/.test(d)) return "authorize";
  if (/disabled|blacklist|blocked/.test(d)) return "blocked";
  if (/duplicated/.test(d)) return "duplicate";
  return "generic";
}

export const REJECT_TEXT: Record<RejectReason, string> = {
  funds: "Saldo ou limite insuficiente neste cartão.",
  data: "Algum dado do cartão não bateu. Confira número, validade e código de segurança.",
  authorize:
    "O banco pediu para você autorizar este pagamento. Libere no app do banco e tente de novo, ou pague por Pix.",
  blocked: "Este cartão está bloqueado para compras online.",
  duplicate: "Esse pagamento acabou de ser tentado. Espere um minuto antes de tentar de novo.",
  generic: "O banco recusou este cartão.",
};
