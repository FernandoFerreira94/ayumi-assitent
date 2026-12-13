import { formatBRL } from "@/lib/dates";
import { canEditOffer, type OfferActor, type OfferOwnership } from "./offer-actor";
import { inScope, scopeLabel } from "./offer-scope";
import type { TemplateRow } from "./packages";
import { packageFacts, type PromoFacts } from "./promo-text";
import type { PromotionRow } from "./promotions";
import {
  discountLabel,
  promotionFacts,
  promotionOffer,
  promotionStatus,
  type PromotionStatus,
} from "./promotion-rules";
import {
  autoPackageName,
  offPct,
  dayMonth,
  packagePreview,
  packagePrice,
  promoLine,
  promoStatus,
  referenceService,
  type PromoStatus,
} from "./rules";

/** Para quem vale e quem criou, do jeito que o cartão mostra (0136). */
type OfferTags = {
  scopeLabel: string;
  /** nome de quem criou, quando foi uma profissional */
  createdByName: string | null;
  /** quem está vendo mexe nesta oferta (a profissional só nas dela) */
  editable: boolean;
};

const tags = (o: OfferOwnership, names: Record<string, string>, editable: boolean): OfferTags => ({
  scopeLabel: scopeLabel(o.professionalIds, names),
  createdByName: o.createdByProfessionalId ? (names[o.createdByProfessionalId] ?? null) : null,
  editable,
});

/** No modo próprio aparecem as dela, as do salão todo e as que a dona fez incluindo ela. */
export const visibleTo = <O extends OfferOwnership>(actor: NonNullable<OfferActor>, offers: O[]) =>
  actor.mode === "salon" ? offers : offers.filter((o) => inScope(o.professionalIds, actor.professionalId));

/** Oferta só para consulta (a profissional vendo a do salão): nenhum valor em dinheiro sai do servidor. */
export function hideTemplatePrices(t: TemplateView): TemplateView {
  return {
    ...t,
    priceCents: 0,
    pricedCents: 0,
    fullCents: 0,
    saveCents: 0,
    offPct: 0,
    servicePriceCents: 0,
    services: t.services.map((s) => ({ ...s, priceCents: 0 })),
    preview: "",
    facts: { ...t.facts, priceCents: 0, unitCents: 0 } as PromoFacts,
  };
}

export const hidePromotionPrices = (p: PromotionView): PromotionView => ({
  ...p,
  services: p.services.map((s) => ({ ...s, priceCents: 0 })),
});

/** Modelos que quem pediu enxerga; o que não é dele sai sem preço. */
export function templateViews(
  actor: NonNullable<OfferActor>,
  rows: TemplateRow[],
  defaultDays: number,
  today: string,
  names: Record<string, string>,
): TemplateView[] {
  return visibleTo(actor, rows).map((t) => {
    const view = templateView(t, defaultDays, today, names, canEditOffer(actor, t));
    return view.editable ? view : hideTemplatePrices(view);
  });
}

/** Idem para as promoções. */
export function promotionViews(
  actor: NonNullable<OfferActor>,
  rows: PromotionRow[],
  today: string,
  names: Record<string, string>,
): PromotionView[] {
  return visibleTo(actor, rows).map((p) => {
    const view = promotionView(p, today, names, canEditOffer(actor, p));
    return view.editable ? view : hidePromotionPrices(view);
  });
}

export type TemplateView = TemplateRow & OfferTags & {
  pricedCents: number;
  preview: string;
  /** "De 01/12 a 31/12 · 12 de 30 clientes" (vazio sem período nem limite) */
  promo: string;
  status: PromoStatus;
  /** quanto a cliente economiza (sessões × preço do serviço − preço do pacote) */
  saveCents: number;
  /** valor cheio (sessões × serviço) e % de desconto sobre ele */
  fullCents: number;
  offPct: number;
  /** vagas que restam (null = sem limite) */
  left: number | null;
  /** dados para o texto de divulgar (`promoText`) */
  facts: PromoFacts;
};

/** Modelo com preço de hoje, frase pronta e situação da promoção. */
export function templateView(
  t: TemplateRow,
  defaultDays: number,
  today: string,
  names: Record<string, string> = {},
  editable = true,
): TemplateView {
  const ref = referenceService(t.services) ?? { priceCents: t.servicePriceCents };
  const priced = packagePrice(t, ref.priceCents);
  const full = t.sessionsTotal * ref.priceCents;
  const serviceNames = t.services.map((x) => x.name);
  const left = t.maxClients === null ? null : Math.max(0, t.maxClients - t.soldClients);
  const days = t.validDays ?? defaultDays;
  return {
    ...t,
    ...tags(t, names, editable),
    pricedCents: priced,
    saveCents: Math.max(0, full - priced),
    fullCents: full,
    offPct: offPct(full, priced),
    left,
    facts: packageFacts({
      ...t,
      autoName: t.name === autoPackageName(t, serviceNames),
      serviceNames,
      priceCents: priced,
      unitCents: ref.priceCents,
      validDays: days,
      left,
    }),
    preview: packagePreview(t, t.services, days, formatBRL),
    promo: promoLine(t, t.soldClients, dayMonth),
    status: promoStatus(t, today, t.soldClients),
  };
}

export type PromotionView = Omit<PromotionRow, "createdAt"> & OfferTags & {
  status: PromotionStatus;
  /** "20% de desconto em Esmaltação" */
  offer: string;
  /** "20%" ou "R$ 15,00" */
  label: string;
  /** vagas que restam (null = sem limite) */
  left: number | null;
  /** "De 01/12 a 31/12" (vazio sem período) */
  period: string;
  facts: PromoFacts;
};

/** Promoção com situação de hoje, vagas e o texto para divulgar. */
export function promotionView(
  p: PromotionRow,
  today: string,
  names: Record<string, string> = {},
  editable = true,
): PromotionView {
  const { createdAt: _created, ...rest } = p;
  void _created;
  const left = p.maxClients === null ? null : Math.max(0, p.maxClients - p.used);
  return {
    ...rest,
    ...tags(p, names, editable),
    status: promotionStatus(p, today, p.used),
    offer: promotionOffer(
      p.discount,
      p.services.map((s) => s.name),
    ),
    label: discountLabel(p.discount),
    left,
    period: promoLine({ startsOn: p.startsOn, endsOn: p.endsOn, maxClients: null }, null, dayMonth),
    facts: promotionFacts({ ...p, left }),
  };
}
