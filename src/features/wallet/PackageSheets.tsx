"use client";

import { Etapas } from "@/components/ui/Etapas";
import Link from "next/link";
import { useEffect, useId, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { Gatilho } from "@/components/ui/Gatilho";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { DateRangeField } from "@/components/ui/DateRangeField";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "@/features/appointments/payment";
import { fieldToCents } from "@/features/appointments/PaymentFields";
import type { LinkShortcut } from "@/features/payments/package-link-schedule";
import type { PackageLinkOutcome } from "@/features/payments/package-link";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { maskMoney, parseMoney } from "@/lib/money";
import {
  createPackageTemplateAction,
  loadPackageTemplates,
  packageLinkShortcutsAction,
  resendPackageLinkAction,
  sellPackageAction,
  updatePackageTemplateAction,
} from "./actions";
import { loadClientFixedSlot } from "@/features/fixed-slots/actions";
import { SessionsChoice, type SoldPackage } from "@/features/fixed-slots/SessionsChoice";
import { LinkWhenPicker, whenSummary, type LinkWhen } from "./ui/package-link-when";
import { PayoutChip } from "@/features/payments/ui/PayoutChip";
import { DeleteOffer, isLive, splitByLive, StatusBadge, statusLabel, ToggleOffer } from "./OfferControls";
import { parseDiscount } from "@/features/appointments/pricing";
import type { Scope } from "./offer-scope";
import { matchesScopeFilter, ScopeFilter, type ScopeFilterValue } from "./ScopeFilter";
import { scopeReady, ScopeStep, type Pro } from "./ScopeStep";
import { packageFacts, type SalonInfo } from "./promo-text";
import {
  autoPackageName,
  dayMonth,
  offPct,
  packagePrice,
  promoLine,
  referenceService,
  serviceNames,
  type PackageKind,
} from "./rules";
import { ShareTextPanel, ShareTextSheet } from "./ShareText";
import type { TemplateView } from "./views";

const chip =
  "escolha inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-line bg-surface px-3 text-sm font-bold transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";
const field = "min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base";
const sheet = (side: ReturnType<typeof useSheetSide>) =>
  sheetClass(
    side,
    "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
    "sheet z-50 flex flex-col",
  );

type Svc = { id: string; name: string; priceCents: number };

/** Motivo de o link não ter saído na hora (a venda fica; a dona reenvia). */
const UNSENT_CODE: Record<Exclude<PackageLinkOutcome, "sent">, ErrorCode> = {
  not_pending: "PACKAGE_NOT_PENDING",
  no_phone: "NO_PHONE",
  no_mercadopago: "PAY_LINK_OFF",
  whatsapp_unavailable: "WHATSAPP_UNAVAILABLE",
  messages_exhausted: "MESSAGES_EXHAUSTED",
  messages_paused: "MESSAGES_PAUSED",
  send_failed: "PACKAGE_LINK_NOT_SENT",
};

const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold";

/** Selos do pacote: sessões, serviços, economia, período e vagas (`status` acrescenta o selo de situação). */
function PackageChips({ t, cap = true, status = false }: { t: TemplateView; cap?: boolean; status?: boolean }) {
  const when = t.endsOn ? `até ${dayMonth(t.endsOn)}` : t.startsOn ? `a partir de ${dayMonth(t.startsOn)}` : null;
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={`${pill} bg-surface`}>
        <Icon name="ticket" size={13} className="text-primary-text" />
        {t.sessionsTotal} {t.sessionsTotal === 1 ? "sessão" : "sessões"}
      </span>
      <span className={`${pill} bg-surface`}>
        <Icon name="scissors" size={13} className="text-primary-text" />
        {serviceNames(t.services.map((x) => x.name))}
      </span>
      {t.saveCents > 0 ? <span className={`${pill} bg-ok-bg text-ok`}>economiza {formatBRL(t.saveCents)}</span> : null}
      {when ? (
        <span className={`${pill} bg-surface`}>
          <Icon name="calendar" size={13} className="text-primary-text" />
          {when}
        </span>
      ) : null}
      {cap && t.maxClients !== null ? (
        <span className={`${pill} bg-surface`}>
          <Icon name="users" size={13} className="text-primary-text" />
          {t.soldClients}/{t.maxClients} clientes
        </span>
      ) : null}
      {status && t.status !== "running" ? <StatusBadge status={t.status} g="o" /> : null}
    </span>
  );
}

/** Preço grande; com desconto, o cheio riscado e o % ao lado ("de R$ 160 · −25%"). */
export function PriceTag({ full, price }: { full: number; price: number }) {
  const pct = offPct(full, price);
  return (
    <span className="grid shrink-0 justify-items-end">
      <span className="text-xl font-bold tabular-nums text-primary-text">{formatBRL(price)}</span>
      {pct > 0 ? (
        <span className="flex items-center gap-1.5 text-xs font-bold">
          <s className="text-muted tabular-nums">{formatBRL(full)}</s>
          <span className="rounded-full bg-ok-bg px-1.5 py-0.5 text-ok">−{pct}%</span>
        </span>
      ) : null}
    </span>
  );
}

/** "12 de 30 clientes compraram · restam 18", com barra. Some sem limite. */
export function CapBar({ used, max, label }: { used: number; max: number | null; label: string }) {
  if (max === null) return null;
  const left = Math.max(0, max - used);
  const pct = Math.min(100, Math.round((used * 100) / max));
  return (
    <div className="grid gap-1.5 rounded-2xl bg-surface px-3 py-2.5">
      <p className="flex items-baseline justify-between gap-2 text-sm font-semibold">
        <span>
          <b className="text-lg tabular-nums text-primary-text">{used}</b> de <b className="tabular-nums">{max}</b>{" "}
          {label}
        </span>
        <span className={`shrink-0 whitespace-nowrap font-bold ${left === 0 ? "text-fail" : "text-ok"}`}>
          {left === 0 ? "esgotou" : `restam ${left}`}
        </span>
      </p>
      <span className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

/** "O que acontece" com o pacote à venda, em uma frase, conforme a situação. */
function packageHappens(t: TemplateView): string {
  switch (t.status) {
    case "running":
      return "Funcionando: aparece em Vender pacote.";
    case "scheduled":
      return "Ainda não começou: entra na venda no dia de início.";
    case "paused":
      return "Desativado: não aparece em Vender pacote. Quem comprou continua com as sessões.";
    case "sold_out":
      return "Esgotado: chegou no limite de clientes. Edite o limite para vender mais.";
    case "ended":
      return "Vencido: o período de venda acabou. Edite as datas para vender de novo.";
  }
}

/** Com quem a oferta vale. Some no salão de uma profissional só (se a oferta não tem escopo). */
export function ScopeBadge({ label }: { label: string }) {
  return <span className={`${pill} w-fit bg-surface text-primary-text`}>{label}</span>;
}

/** Quem criou, quando foi uma profissional. */
export const CreatedBy = ({ name }: { name: string | null }) =>
  name ? <p className="text-xs font-bold text-muted">criado pela {name}</p> : null;

function TemplateCard({ t, salon, professionals }: { t: TemplateView; salon: SalonInfo; professionals: Pro[] }) {
  const team = professionals.length > 0;
  const live = isLive(t.status);
  return (
    <li
      aria-label={`${t.name}: ${statusLabel(t.status, "o")}`}
      className={`grid gap-2 rounded-2xl px-4 py-3 ${live ? "bg-soft" : "border border-dashed border-line bg-surface/60"}`}
    >
      <div className="flex items-start gap-3">
        <div className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap gap-1.5">
            <StatusBadge status={t.status} g="o" />
            {team || t.professionalIds ? <ScopeBadge label={t.scopeLabel} /> : null}
          </span>
          <p className={`font-bold ${live ? "" : "text-muted"}`}>{t.name}</p>
        </div>
        <span className={live ? "" : "opacity-60"}>
          <PriceTag full={t.fullCents} price={t.pricedCents} />
        </span>
      </div>
      <PackageChips t={t} cap={false} />
      <CapBar used={t.soldClients} max={t.maxClients} label="compraram" />
      <p className="text-sm font-semibold text-muted">{packageHappens(t)}</p>
      <div className="flex flex-wrap items-center gap-2">
        {live ? <ShareTextSheet title={t.name} facts={t.facts} salon={salon} /> : null}
        <ToggleOffer target="package" id={t.id} title={t.name} paused={t.paused} g="o" />
        <EditTemplateSheet t={t} professionals={professionals} />
        <DeleteOffer target="package" id={t.id} title={t.name} used={t.soldClients} />
      </div>
      <CreatedBy name={t.createdByName} />
    </li>
  );
}

/** Planos > Pacotes: ativos em cima; desativados, vencidos e esgotados embaixo, sempre à vista. */
export function PackageTemplates({
  templates,
  services,
  validDays,
  salon,
  professionals = [],
  own = false,
}: {
  templates: TemplateView[];
  services: Svc[];
  validDays: number;
  salon: SalonInfo;
  /** Profissionais ativas; com 2 ou mais a dona vê o filtro e o passo "Para quem?". */
  professionals?: Pro[];
  /** Visão da profissional: só as dela, sem filtro nem "Para quem?". */
  own?: boolean;
}) {
  const [filter, setFilter] = useState<ScopeFilterValue>("all");
  const team = !own && professionals.length > 1;
  const { live, off } = splitByLive(templates.filter((t) => matchesScopeFilter(t.professionalIds, filter)));
  return (
    <div className="glass grid gap-3 rounded-[1.75rem] p-5">
      <div className="flex items-center justify-between gap-2">
        <TileTitle as="h2" icon="ticket" tint="lavender">
          Pacotes à venda
        </TileTitle>
        {templates.length ? (
          <span className={`${pill} ${live.length ? "bg-ok-bg text-ok" : "bg-surface"}`}>
            {live.filter((t) => t.status === "running").length} à venda
          </span>
        ) : null}
      </div>
      {team ? <ScopeFilter professionals={professionals} value={filter} onChange={setFilter} /> : null}
      {live.length === 0 ? (
        <div className="grid gap-2 rounded-2xl bg-soft px-4 py-4 text-center">
          <p className="font-bold">{templates.length ? "Nenhum pacote ativo" : "Nenhum pacote ainda"}</p>
          <p className="text-sm font-semibold text-muted">
            {templates.length ? "Reative um abaixo ou crie outro." : "Ex.: pague 3 esmaltações, leve 4."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {live.map((t) => (
            <TemplateCard key={t.id} t={t} salon={salon} professionals={team ? professionals : []} />
          ))}
        </ul>
      )}
      <NewTemplateSheet
        services={services}
        validDays={validDays}
        salon={salon}
        professionals={professionals}
        own={own}
      />
      {off.length ? (
        <section aria-label="Pacotes fora do ar" className="grid gap-2">
          <h3 className="flex items-center gap-2 pt-1 text-sm font-bold text-muted">
            Fora do ar
            <span className="rounded-full bg-surface px-2 py-0.5 text-xs tabular-nums">{off.length}</span>
          </h3>
          <ul className="grid gap-2">
            {off.map((t) => (
              <TemplateCard key={t.id} t={t} salon={salon} professionals={team ? professionals : []} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

const EDIT_BAD: Record<string, string> = {
  name: "Dê um nome de até 80 letras.",
  endsOn: "O fim vem depois do começo.",
  startsOn: "Confira a data de início.",
  maxClients: "De 1 a 10.000 clientes.",
};

/**
 * Editar pacote à venda: nome, período e limite (ex.: um vencido ganha datas novas). Sessões e preço ficam como
 * estão, porque quem já comprou guarda a cópia; para mudar isso, crie outro pacote.
 */
function EditTemplateSheet({ t, professionals }: { t: TemplateView; professionals: Pro[] }) {
  const [scope, setScope] = useState<Scope>(t.professionalIds);
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(t.name);
  const [startsOn, setStartsOn] = useState(t.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(t.endsOn ?? "");
  const [cap, setCap] = useState(t.maxClients === null ? "" : String(t.maxClients));
  const [bad, setBad] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setName(t.name);
      setScope(t.professionalIds);
      setStartsOn(t.startsOn ?? "");
      setEndsOn(t.endsOn ?? "");
      setCap(t.maxClients === null ? "" : String(t.maxClients));
      setBad(null);
      setError(null);
    }
  }

  function save() {
    setBad(null);
    setError(null);
    start(async () => {
      const r = await updatePackageTemplateAction({
        id: t.id,
        name,
        startsOn,
        endsOn,
        maxClients: cap,
        // sem "Para quem?" na folha o escopo fica como está
        professionalIds: professionals.length > 1 ? (scope ?? []) : undefined,
      }).catch(() => null);
      if (!r?.ok) {
        if (r && !r.ok && r.code === "VALIDATION" && r.field) setBad(r.field);
        else setError(r && !r.ok ? r.code : "NETWORK");
        return;
      }
      notify.success("Pacote salvo");
      setOpen(false);
    });
  }

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Botao
        como={Drawer.Trigger}
        aria-label={`Editar ${t.name}`}
        className="btn-glass flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold"
      >
        <Icon name="pencil" size={16} className="text-primary-text" />
        {t.status === "ended" ? "Editar datas" : "Editar"}
      </Botao>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content className={sheet(side)}>
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="text-xl font-bold">Editar pacote</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {t.sessionsTotal} {t.sessionsTotal === 1 ? "sessão" : "sessões"} · {formatBRL(t.pricedCents)}. Sessões e
              preço não mudam aqui: quem comprou fica como comprou.
            </Drawer.Description>
            <div className="grid gap-4">
              <label className="grid gap-1.5">
                <span className="text-sm font-bold">Nome</span>
                <input
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={bad === "name"}
                  className={field}
                />
              </label>
              <DateRangeField
                startLabel="Vende a partir de"
                endLabel="Vende até"
                startsOn={startsOn}
                endsOn={endsOn}
                onStartsOn={setStartsOn}
                onEndsOn={setEndsOn}
                invalid={bad}
              />
              {professionals.length > 1 ? (
                <div className="grid gap-1.5">
                  <p className="text-sm font-bold">Para quem?</p>
                  <ScopeStep professionals={professionals} value={scope} onChange={setScope} />
                </div>
              ) : null}
              <label className="grid gap-1.5">
                <span className="text-sm font-bold">Limite de clientes (vazio = sem limite)</span>
                <input
                  inputMode="numeric"
                  value={cap}
                  placeholder="Sem limite"
                  onChange={(e) => setCap(e.target.value.replace(/\D/g, "").slice(0, 5))}
                  aria-invalid={bad === "maxClients"}
                  className={field}
                />
                {t.soldClients ? (
                  <span className="text-sm font-semibold text-muted">
                    {t.soldClients} {t.soldClients === 1 ? "cliente já comprou" : "clientes já compraram"}.
                  </span>
                ) : null}
              </label>
            </div>
            {bad && EDIT_BAD[bad] ? (
              <p role="alert" className="mt-3 text-sm font-semibold text-fail">
                {EDIT_BAD[bad]}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                {messageFor(error)}
              </p>
            ) : null}
            <Botao
              type="button"
              onClick={save}
              disabled={pending || (professionals.length > 1 && !scopeReady(scope))}
              className="btn-tint mt-5 flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
            >
              {pending ? <span className="spin" aria-hidden="true" /> : null}
              {pending ? "Salvando…" : "Salvar"}
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

type StepId = "kind" | "scope" | "services" | "promo";
const STEP_TITLE: Record<StepId, string> = {
  kind: "Tipo",
  scope: "Para quem é este pacote?",
  services: "Serviços e sessões",
  promo: "Promoção",
};
/** O nome curto que cabe nas etapas. */
const STEP_SHORT: Record<StepId, string> = { kind: "Tipo", scope: "Para quem", services: "Serviços", promo: "Promoção" };
/** Em que passo está o campo que o servidor recusou. */
const STEP_OF: Record<string, StepId> = {
  kind: "kind",
  professionalIds: "scope",
  serviceIds: "services",
  sessionsPaid: "services",
  sessionsTotal: "services",
  priceCents: "services",
  startsOn: "promo",
  endsOn: "promo",
  maxClients: "promo",
  name: "promo",
};
const BAD_TEXT: Record<string, string> = {
  serviceIds: "Escolha pelo menos um serviço.",
  sessionsPaid: "O cliente paga menos sessões do que leva.",
  sessionsTotal: "De 1 a 100 sessões.",
  priceCents: "Digite o preço (ex.: 400,00).",
  endsOn: "O fim vem depois do começo.",
  maxClients: "De 1 a 10.000 clientes.",
  professionalIds: "Confira as profissionais escolhidas.",
};

/** Nome opcional da promoção, com sugestões de datas ("Natal", "Black Friday"). */
export function NameField({
  value,
  onChange,
  placeholder,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  invalid: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <label className="grid gap-1.5">
        <span className="text-sm font-bold">Nome da promoção (opcional)</span>
        <input
          aria-label="Nome da promoção (opcional)"
          value={value}
          maxLength={60}
          placeholder={placeholder || "Ex.: Natal"}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid}
          className={field}
        />
      </label>
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5" aria-label="Sugestões de nome">
        {NAME_IDEAS.map((idea) => (
          <li key={idea} className="shrink-0">
            <button
              type="button"
              aria-pressed={value === idea}
              onClick={() => onChange(value === idea ? "" : idea)}
              className={`min-h-10 rounded-full px-3.5 text-sm font-bold ${value === idea ? "btn-tint" : "btn-glass"}`}
            >
              {idea}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type PriceMode = "pct" | "brl" | "final";
const PRICE_MODES: [PriceMode, string][] = [
  ["pct", "Em %"],
  ["brl", "Em R$"],
  ["final", "Preço final"],
];
export const NAME_IDEAS = [
  "Natal",
  "Black Friday",
  "Dia das Mães",
  "Dia dos Namorados",
  "Aniversário do estabelecimento",
];

export function NewTemplateSheet({
  services,
  validDays,
  salon,
  professionals = [],
  own = false,
  control,
}: {
  services: Svc[];
  validDays: number;
  salon: SalonInfo;
  professionals?: Pro[];
  own?: boolean;
  /** Aberta de fora ("+ Criar oferta"): sem o botão próprio. */
  control?: { open: boolean; onOpenChange: (open: boolean) => void };
}) {
  const side = useSheetSide();
  const [selfOpen, setSelfOpen] = useState(false);
  const open = control?.open ?? selfOpen;
  const setOpen = control?.onOpenChange ?? setSelfOpen;
  const [scope, setScope] = useState<Scope>(null);
  const askScope = !own && professionals.length > 1;
  const steps: StepId[] = askScope ? ["kind", "scope", "services", "promo"] : ["kind", "services", "promo"];
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<PackageKind>("pay_x");
  const [serviceIds, setServiceIds] = useState<string[]>(services[0] ? [services[0].id] : []);
  const [paid, setPaid] = useState("3");
  const [total, setTotal] = useState("4");
  const [price, setPrice] = useState("");
  const [priceMode, setPriceMode] = useState<PriceMode>("pct");
  const [created, setCreated] = useState<{ name: string; facts: ReturnType<typeof packageFacts> } | null>(null);
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [cap, setCap] = useState("");
  const [name, setName] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  const picked = services.filter((s) => serviceIds.includes(s.id));
  const ref = referenceService(picked);
  const names = serviceNames(picked.map((s) => s.name));
  const discount = priceMode === "final" ? null : parseDiscount(priceMode, price);
  const draft = {
    kind,
    sessionsPaid: Number(paid) || 0,
    sessionsTotal: Number(total) || 0,
    priceCents: fieldToCents(price) ?? 0,
    discount: kind === "sessions" && discount && discount !== "invalid" ? discount : null,
  };
  const priceOk =
    priceMode === "final"
      ? fieldToCents(price) !== null
      : !!discount && discount !== "invalid" && (discount.kind === "brl" || discount.value < 100);
  const stepOk =
    !!ref &&
    draft.sessionsTotal > 0 &&
    draft.sessionsTotal <= 100 &&
    (kind === "sessions" ? priceOk : draft.sessionsPaid >= 1 && draft.sessionsPaid < draft.sessionsTotal);
  const priced = ref ? packagePrice(draft, ref.priceCents) : 0;
  const fullCents = ref ? draft.sessionsTotal * ref.priceCents : 0;
  const save = Math.max(0, fullCents - priced);
  const promo = promoLine(
    { startsOn: startsOn || null, endsOn: endsOn || null, maxClients: Number(cap) || null },
    null,
    dayMonth,
  );
  const autoName = ref
    ? autoPackageName(
        draft,
        picked.map((s) => s.name),
      )
    : "";
  const toggle = (id: string) =>
    setServiceIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const current = steps[step] ?? "kind";

  // Abrindo (pelo botão daqui ou por fora) sempre do começo
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setStep(0);
      setScope(null);
      setBad(null);
      setError(null);
      setCreated(null);
    }
  }

  function save_() {
    setBad(null);
    setError(null);
    start(async () => {
      const r = await createPackageTemplateAction({
        kind,
        name: name.trim() || autoName,
        serviceIds,
        sessionsPaid: paid,
        sessionsTotal: total,
        price,
        priceMode: kind === "sessions" ? priceMode : "final",
        startsOn,
        endsOn,
        maxClients: cap,
        professionalIds: scope ?? [],
      }).catch(() => null);
      if (!r?.ok) {
        if (r && !r.ok && r.code === "VALIDATION") {
          setBad(r.field ?? "kind");
          setStep(Math.max(0, steps.indexOf(STEP_OF[r.field ?? "kind"] ?? "kind")));
        } else setError(r && !r.ok ? r.code : "NETWORK");
        return;
      }
      const finalName = name.trim() || autoName;
      setCreated({
        name: finalName,
        facts: packageFacts({
          name: finalName,
          autoName: !name.trim(),
          kind,
          sessionsPaid: draft.sessionsPaid,
          sessionsTotal: draft.sessionsTotal,
          serviceNames: picked.map((s) => s.name),
          priceCents: priced,
          unitCents: ref?.priceCents ?? 0,
          validDays,
          startsOn: startsOn || null,
          endsOn: endsOn || null,
          maxClients: Number(cap) || null,
          left: null,
        }),
      });
      setName("");
      setStartsOn("");
      setEndsOn("");
      setCap("");
      notify.success("Pacote criado");
    });
  }

  const summary = ref ? (
    <div className="grid gap-1 rounded-2xl bg-soft px-4 py-3">
      <p className="font-bold">
        {draft.sessionsTotal} {draft.sessionsTotal === 1 ? "sessão" : "sessões"} · {names}
      </p>
      <p className="text-base font-semibold" aria-live="polite">
        {save > 0 ? (
          <>
            De <s className="tabular-nums text-muted">{formatBRL(fullCents)}</s> por{" "}
            <b className="text-2xl tabular-nums text-primary-text">{formatBRL(priced)}</b>
          </>
        ) : (
          <b className="text-2xl tabular-nums text-primary-text">{formatBRL(priced)}</b>
        )}
      </p>
      <p className="flex flex-wrap gap-1.5">
        {save > 0 ? (
          <span className={`${pill} bg-ok-bg text-ok`}>
            −{offPct(fullCents, priced)}% · economiza {formatBRL(save)}
          </span>
        ) : null}
        <span className={`${pill} bg-surface`}>vale {validDays} dias</span>
        {promo ? <span className={`${pill} bg-surface text-primary-text`}>{promo}</span> : null}
      </p>
    </div>
  ) : null;

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={setOpen} repositionInputs={false}>
      {control ? null : (
        <Botao
          como={Drawer.Trigger}
          disabled={!services.length}
          className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
        >
          Criar pacote
        </Botao>
      )}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content className={sheet(side)}>
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="text-xl font-bold">{created ? "Pacote criado!" : "Novo pacote"}</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
              {created
                ? `${created.name} já está à venda. Agora é divulgar.`
                : `Passo ${step + 1} de ${steps.length} · ${STEP_TITLE[current]}`}
            </Drawer.Description>
            {created ? (
              <div className="grid gap-3">
                <ShareTextPanel facts={created.facts} salon={salon} />
                <Botao
                  type="button"
                  onClick={() => setOpen(false)}
                  className="btn-glass min-h-13 rounded-full px-5 font-bold"
                >
                  Pronto
                </Botao>
              </div>
            ) : (
              <>
                <Etapas nomes={steps.map((s) => STEP_SHORT[s])} atual={step} className="mb-4">
                <div className="mb-4 flex gap-1.5 *:flex-1" aria-hidden="true">
                  {steps.map((s, i) => (
                    <span key={s} className={`h-1.5 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`} />
                  ))}
                </div>
                </Etapas>

                {current === "kind" ? (
                  <div className="grid gap-2" role="radiogroup" aria-label="Tipo de pacote">
                    {(
                      [
                        ["pay_x", "Pague X, leve Y", "Ex.: paga 3, leva 4"],
                        ["sessions", "Pacote de sessões", "Ex.: 5 sessões por R$ 200"],
                      ] as const
                    ).map(([k, title, ex]) => (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={kind === k}
                        onClick={() => setKind(k)}
                        className="flex items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-4 text-left aria-checked:border-primary aria-checked:bg-soft"
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-soft text-primary-text">
                          <Icon name={k === "pay_x" ? "sparkles" : "ticket"} size={20} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">{title}</span>
                          <span className="block text-sm font-semibold text-muted">{ex}</span>
                        </span>
                        {kind === k ? <Icon name="checkCircle" size={22} className="text-primary-text" /> : null}
                      </button>
                    ))}
                  </div>
                ) : null}

                {current === "scope" ? (
                  <ScopeStep professionals={professionals} value={scope} onChange={setScope} />
                ) : null}

                {current === "services" ? (
                  <div className="grid gap-4">
                    {own ? <ScopeBadge label="Só com você" /> : null}
                    <div className="grid gap-1.5">
                      <p className="text-sm font-bold">Serviços</p>
                      <div
                        className={`flex flex-wrap gap-2 rounded-2xl ${bad === "serviceIds" ? "ring-2 ring-fail" : ""}`}
                        role="group"
                        aria-label="Serviços do pacote"
                      >
                        {services.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            aria-pressed={serviceIds.includes(s.id)}
                            onClick={() => toggle(s.id)}
                            className={`${chip} flex-none`}
                          >
                            {s.name} · {formatBRL(s.priceCents)}
                          </button>
                        ))}
                      </div>
                      {picked.length > 1 ? (
                        <p className="text-xs font-semibold text-muted">A sessão vale em qualquer um.</p>
                      ) : null}
                    </div>
                    {kind === "sessions" ? (
                      <div className="grid gap-1.5">
                        <p className="text-sm font-bold">Como quer dar o desconto?</p>
                        <div className="flex gap-2" role="radiogroup" aria-label="Forma do desconto">
                          {PRICE_MODES.map(([m, label]) => (
                            <button
                              key={m}
                              type="button"
                              role="radio"
                              aria-checked={priceMode === m}
                              onClick={() => {
                                setPriceMode(m);
                                setPrice("");
                              }}
                              className={`${chip} aria-checked:border-primary aria-checked:bg-primary aria-checked:text-on-primary`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    <div className="grid grid-cols-2 gap-2">
                      {kind === "pay_x" ? (
                        <label className="grid gap-1.5">
                          <span className="text-sm font-bold">Paga</span>
                          <input
                            inputMode="numeric"
                            aria-label="Sessões pagas"
                            value={paid}
                            onChange={(e) => setPaid(e.target.value.replace(/\D/g, ""))}
                            aria-invalid={bad === "sessionsPaid"}
                            className={field}
                          />
                        </label>
                      ) : (
                        <label className="grid gap-1.5">
                          <span className="text-sm font-bold">
                            {priceMode === "pct"
                              ? "Desconto (%)"
                              : priceMode === "brl"
                                ? "Desconto (R$)"
                                : "Preço final"}
                          </span>
                          <input
                            inputMode={priceMode === "pct" ? "numeric" : "decimal"}
                            aria-label={
                              priceMode === "pct"
                                ? "Desconto em porcentagem"
                                : priceMode === "brl"
                                  ? "Desconto em reais"
                                  : "Preço do pacote"
                            }
                            placeholder={
                              priceMode === "pct"
                                ? "Ex.: 20"
                                : priceMode === "brl"
                                  ? "Ex.: 50,00"
                                  : ref
                                    ? ((ref.priceCents * (Number(total) || 0) * 0.9) / 100).toFixed(2).replace(".", ",")
                                    : ""
                            }
                            value={price}
                            onChange={(e) => setPrice(e.target.value)}
                            aria-invalid={bad === "priceCents"}
                            className={field}
                          />
                        </label>
                      )}
                      <label className="grid gap-1.5">
                        <span className="text-sm font-bold">{kind === "pay_x" ? "Leva" : "Sessões"}</span>
                        <input
                          inputMode="numeric"
                          aria-label="Sessões no pacote"
                          value={total}
                          onChange={(e) => setTotal(e.target.value.replace(/\D/g, ""))}
                          aria-invalid={bad === "sessionsTotal"}
                          className={field}
                        />
                      </label>
                    </div>
                    {stepOk ? summary : null}
                  </div>
                ) : null}

                {current === "promo" ? (
                  <div className="grid gap-4">
                    <p className="text-sm font-semibold text-muted">
                      Tudo opcional. Fora das datas ou sem vagas, sai da venda sozinho.
                    </p>
                    <NameField value={name} onChange={setName} placeholder={autoName} invalid={bad === "name"} />
                    <DateRangeField
                      startLabel="Começa"
                      endLabel="Termina"
                      startsOn={startsOn}
                      endsOn={endsOn}
                      onStartsOn={setStartsOn}
                      onEndsOn={setEndsOn}
                      invalid={bad}
                    />
                    <label className="grid gap-1.5">
                      <span className="text-sm font-bold">Só para os primeiros clientes?</span>
                      <input
                        inputMode="numeric"
                        aria-label="Limite de clientes"
                        placeholder="Sem limite (ex.: 30)"
                        value={cap}
                        onChange={(e) => setCap(e.target.value.replace(/\D/g, "").slice(0, 5))}
                        aria-invalid={bad === "maxClients"}
                        className={field}
                      />
                      <span className="text-xs font-semibold text-muted">
                        {Number(cap) > 0
                          ? `As ${cap} primeiras que comprarem levam; depois sai da venda. 1 por cliente.`
                          : "Vazio = sem limite de clientes."}
                      </span>
                    </label>
                    {summary}
                  </div>
                ) : null}

                {bad && BAD_TEXT[bad] && STEP_OF[bad] === current ? (
                  <p role="alert" className="mt-3 text-sm font-semibold text-fail">
                    {BAD_TEXT[bad]}
                  </p>
                ) : null}
                {error ? (
                  <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                    {messageFor(error)}
                  </p>
                ) : null}

                <div className="mt-5 flex gap-2">
                  {step > 0 ? (
                    <Botao
                      type="button"
                      onClick={() => setStep(step - 1)}
                      className="btn-glass min-h-13 rounded-full px-5 font-bold"
                    >
                      Voltar
                    </Botao>
                  ) : null}
                  {current !== "promo" ? (
                    <Botao
                      type="button"
                      onClick={() => setStep(step + 1)}
                      disabled={(current === "services" && !stepOk) || (current === "scope" && !scopeReady(scope))}
                      className="btn-tint flex min-h-13 flex-1 items-center justify-center rounded-full px-5 font-bold disabled:opacity-60"
                    >
                      Continuar
                    </Botao>
                  ) : (
                    <Botao
                      type="button"
                      onClick={save_}
                      disabled={pending}
                      className="btn-tint flex min-h-13 flex-1 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
                    >
                      {pending ? <span className="spin" aria-hidden="true" /> : null}
                      {pending ? "Criando…" : "Criar pacote"}
                    </Botao>
                  )}
                </div>
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/**
 * Vender pacote (pago na hora): escolher o pacote e a forma. Na ficha a cliente já vem; na página Planos vem a
 * lista `clients` e a folha pergunta primeiro "Para quem?" (busca + lista, sem abrir outra folha).
 */
export function SellPackageSheet({
  clientId: fixedId,
  clientName: fixedName,
  clients,
  nested,
  onSold,
  linkEnabled = false,
  phone: fixedPhone = "",
  templateId,
  triggerClassName = "btn-glass min-h-11 shrink-0 rounded-full px-4 text-sm font-bold",
  label = "Vender pacote",
  askSessions = true,
  defaultOpen = false,
}: {
  clientId?: string;
  clientName?: string;
  /** Na página Planos: cada cliente traz o telefone já formatado (vazio = sem telefone) */
  clients?: { id: string; label: string; phone?: string }[];
  /** Mercado Pago ligado no salão: libera a forma "Link" (junto com o telefone da cliente) */
  linkEnabled?: boolean;
  /** Telefone da cliente (quando vem fixa) já formatado; vazio = sem telefone, sem "Link" */
  phone?: string;
  /** Pacote já marcado ao abrir (a lista continua à mostra para trocar); some se não estiver à venda */
  templateId?: string;
  nested: boolean;
  onSold: () => void;
  triggerClassName?: string;
  label?: React.ReactNode;
  /** Depois de vender, perguntar "Como ficam as sessões?" (no agendar não: o horário já está sendo marcado) */
  askSessions?: boolean;
  /** Já abre a folha (aviso "Renovar pacote") */
  defaultOpen?: boolean;
}) {
  const [chosen, setChosen] = useState<{ id: string; label: string; phone?: string } | null>(null);
  const [query, setQuery] = useState("");
  const clientId = fixedId ?? chosen?.id ?? "";
  const clientName = fixedName ?? chosen?.label ?? "";
  const phone = fixedId ? fixedPhone : (chosen?.phone ?? "");
  const amountId = useId();
  const asking = !fixedId && !chosen;
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [open, setOpen] = useState(defaultOpen);
  const [list, setList] = useState<TemplateView[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod | "link" | null>("pix");
  const [amount, setAmount] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState<LinkWhen | null>(null);
  const [picking, setPicking] = useState(false);
  const [shortcuts, setShortcuts] = useState<LinkShortcut[]>([]);
  const [unsent, setUnsent] = useState<{ id: string; code: ErrorCode } | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  /** Venda feita com 2 sessões ou mais: a folha passa a perguntar como marcar */
  const [sold, setSold] = useState<SoldPackage | null>(null);
  const [pending, start] = useTransition();
  const first = clientName.split(/\s+/)[0];
  const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const found = asking ? (clients ?? []).filter((c) => norm(c.label).includes(norm(query.trim()))).slice(0, 50) : [];

  useEffect(() => {
    if (!open) return;
    let alive = true;
    loadPackageTemplates()
      .catch(() => null)
      .then((r) => {
        if (!alive) return;
        if (r?.ok) {
          const running = r.data.templates.filter((t) => t.status === "running" && t.editable !== false);
          setList(running);
          setPick((p) => p ?? running.find((t) => t.id === templateId)?.id ?? running[0]?.id ?? null);
        } else setError("NETWORK");
      });
    return () => {
      alive = false;
    };
  }, [open, templateId]);

  const showLink = linkEnabled && phone !== "";
  const isLink = showLink && method === "link";
  const price = list?.find((t) => t.id === pick)?.pricedCents ?? 0;
  const amountText = amount ?? (price ? maskMoney(String(price)) : "");
  const chargeCents = parseMoney(amountText);
  const linkReady = chargeCents !== null && chargeCents > 0 && (!later || when !== null);

  useEffect(() => {
    if (!open || !isLink || !clientId) return;
    let alive = true;
    packageLinkShortcutsAction(clientId)
      .catch(() => null)
      .then((r) => {
        if (alive && r?.ok) setShortcuts(r.data);
      });
    return () => {
      alive = false;
    };
  }, [open, isLink, clientId]);

  /** Volta o Link ao começo: forma, horário e atalhos (que são da cliente anterior) */
  function resetLink() {
    setAmount(null);
    setLater(false);
    setWhen(null);
    setPicking(false);
    setShortcuts([]);
    setUnsent(null);
    setMethod("pix");
  }

  function reset() {
    setChosen(null);
    setSold(null);
    setQuery("");
    resetLink();
    // Aberta pelo selo do agendamento: sempre volta ao pacote do selo
    if (templateId) setPick(templateId);
  }

  function chooseLater(on: boolean) {
    setLater(on);
    setPicking(false);
    const tomorrow = shortcuts.find((s) => s.key === "tomorrow");
    if (on && !when && tomorrow) setWhen({ date: tomorrow.date, time: tomorrow.time });
  }

  /** Venda concluída: pergunta como marcar as sessões, ou fecha como sempre. */
  async function finish(clientPackageId: string, sessions: number, expiresOn?: string) {
    const t = list?.find((x) => x.id === pick);
    if (askSessions && sessions >= 2 && t?.services?.length) {
      // Renovação: o horário fixo já passou para o pacote novo na própria venda, não há o que perguntar
      const slot = await loadClientFixedSlot(clientId).catch(() => null);
      if (!(slot?.ok && slot.data?.clientPackageId === clientPackageId)) {
        setSold({
          id: clientPackageId,
          name: t.name,
          sessions,
          priceCents: t.pricedCents,
          services: t.services,
          expiresOn,
        });
        return;
      }
    }
    setOpen(false);
    reset();
  }

  function sell() {
    if (!pick) return;
    setError(null);
    start(async () => {
      const r = await sellPackageAction(
        isLink && chargeCents
          ? {
              clientId,
              templateId: pick,
              method: "link",
              chargeCents,
              ...(later && when ? { linkDate: when.date, linkTime: when.time } : {}),
            }
          : { clientId, templateId: pick, method: method === "link" ? null : method },
      ).catch(() => null);
      if (!r?.ok) {
        setError(r && !r.ok ? r.code : "NETWORK");
        return;
      }
      onSold();
      const link = r.data.link;
      if (link && link !== "scheduled" && link !== "sent") {
        // A venda ficou na carteira: o link não saiu, a dona reenvia daqui mesmo
        setUnsent({ id: r.data.clientPackageId, code: UNSENT_CODE[link] });
        return;
      }
      await finish(r.data.clientPackageId, r.data.sessions, r.data.expiresOn);
      if (link === "scheduled" && when) notify.success(`Link agendado para ${first}`, `Sai ${whenSummary(when)}.`);
      else if (link === "sent") notify.success(`Venda feita. Link enviado para ${first}`);
      else notify.success(`Pacote vendido para ${first}: ${r.data.sessions} sessões até ${r.data.expiresOn}`);
    });
  }

  function resend() {
    if (!unsent) return;
    const id = unsent.id;
    setError(null);
    start(async () => {
      const r = await resendPackageLinkAction(id).catch(() => null);
      if (!r?.ok) {
        setUnsent({ id, code: r && !r.ok ? r.code : "NETWORK" });
        return;
      }
      notify.success(`Link enviado para ${first}`);
      onSold();
      await finish(id, list?.find((x) => x.id === pick)?.sessionsTotal ?? 0);
      setUnsent(null);
    });
  }

  return (
    <Root
      direction={side}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        // Fechou: na próxima vez pergunta a cliente de novo
        if (!o) reset();
      }}
      repositionInputs={false}
    >
      <Gatilho className={triggerClassName}>{label}</Gatilho>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content className={sheet(side)}>
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            {sold ? (
              <SessionsChoice
                client={{ id: clientId, name: clientName }}
                pkg={sold}
                onClose={() => {
                  setOpen(false);
                  reset();
                }}
              />
            ) : (
              <>
                <Drawer.Title className="pb-1 text-xl font-bold">
                  {asking ? "Vender pacote" : `Vender pacote para ${first}`}
                </Drawer.Title>
                <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
                  {asking
                    ? "Para quem?"
                    : isLink
                      ? later
                        ? "O link sai sozinho no horário escolhido."
                        : "Ela paga pelo link. As sessões liberam quando cair."
                      : "Pago agora. As sessões são usadas sozinhas ao agendar."}
                </Drawer.Description>
                {asking ? (
                  <div className="grid gap-2">
                    <CampoBusca
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Buscar cliente"
                      aria-label="Buscar cliente"
                      autoComplete="off"
                      className={field}
                    />
                    <ul className="grid gap-1" aria-label="Clientes">
                      {found.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setChosen(c);
                              resetLink();
                            }}
                            className="flex min-h-12 w-full items-center rounded-2xl bg-surface px-4 text-left font-bold hover:bg-soft"
                          >
                            {c.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {found.length === 0 ? (
                      <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                        Nenhum cliente com esse nome.
                      </p>
                    ) : null}
                  </div>
                ) : unsent ? (
                  <div className="grid gap-3">
                    <p role="alert" className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait">
                      A venda está na carteira, mas o link não saiu. {messageFor(unsent.code)}
                    </p>
                    <Botao
                      type="button"
                      onClick={resend}
                      disabled={pending}
                      className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
                    >
                      {pending ? <span className="spin" aria-hidden="true" /> : null}
                      {pending ? "Enviando…" : "Reenviar link"}
                    </Botao>
                    <Botao
                      type="button"
                      onClick={() => setOpen(false)}
                      className="btn-glass min-h-11 rounded-full px-5 font-bold"
                    >
                      Fechar
                    </Botao>
                  </div>
                ) : list === null && !error ? (
                  <div className="grid gap-2" aria-busy="true" aria-label="Carregando pacotes">
                    <div className="skel h-16 rounded-2xl" />
                    <div className="skel h-16 rounded-2xl" />
                  </div>
                ) : list && list.length === 0 ? (
                  <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                    Nenhum pacote à venda hoje.{" "}
                    <Link href="/planos?aba=pacotes" className="font-bold text-primary-text underline">
                      Criar em Planos
                    </Link>
                  </p>
                ) : list ? (
                  <div className="grid gap-3">
                    <div className="grid gap-2" role="radiogroup" aria-label="Pacote">
                      {list.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          role="radio"
                          aria-checked={pick === t.id}
                          onClick={() => {
                            setPick(t.id);
                            setAmount(null);
                          }}
                          className="grid gap-2 rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left aria-checked:border-primary aria-checked:bg-soft"
                        >
                          <span className="flex items-start gap-3">
                            <span className="min-w-0 flex-1 font-bold">{t.name}</span>
                            <span className="shrink-0 text-lg font-bold tabular-nums text-primary-text">
                              {formatBRL(t.pricedCents)}
                            </span>
                          </span>
                          <PackageChips t={t} />
                        </button>
                      ))}
                    </div>
                    <div className="grid gap-1">
                      <p className="text-xs font-bold text-muted">Forma</p>
                      <div className="flex gap-2" role="group" aria-label="Forma de pagamento do pacote">
                        {PAYMENT_METHODS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            aria-pressed={method === m}
                            onClick={() => setMethod(method === m ? null : m)}
                            className={chip}
                          >
                            {METHOD_LABEL[m]}
                          </button>
                        ))}
                        {showLink ? (
                          <button
                            type="button"
                            aria-pressed={method === "link"}
                            onClick={() => setMethod(method === "link" ? null : "link")}
                            className={chip}
                          >
                            Link
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {isLink ? (
                      <div className="grid gap-3 rounded-2xl bg-soft px-4 py-3">
                        <PayoutChip onSoft />
                        <div className="grid gap-1">
                          <div className="flex items-baseline justify-between gap-2 text-xs font-bold text-muted">
                            <label htmlFor={amountId}>Total a cobrar no link</label>
                            <span className="font-semibold">pode mudar</span>
                          </div>
                          <input
                            id={amountId}
                            inputMode="numeric"
                            value={amountText}
                            onChange={(e) => setAmount(maskMoney(e.target.value))}
                            placeholder="0,00"
                            className={`${field} font-bold tabular-nums`}
                          />
                        </div>
                        <div className="grid gap-1">
                          <p className="text-xs font-bold text-muted">Quando enviar</p>
                          <div className="flex gap-2" role="group" aria-label="Quando enviar o link">
                            <button
                              type="button"
                              aria-pressed={!later}
                              onClick={() => chooseLater(false)}
                              className={chip}
                            >
                              Agora
                            </button>
                            <button
                              type="button"
                              aria-pressed={later}
                              onClick={() => chooseLater(true)}
                              className={chip}
                            >
                              Agendar
                            </button>
                          </div>
                        </div>
                        {later ? (
                          <div className="grid gap-2">
                            <div className="flex flex-wrap gap-2" role="group" aria-label="Atalhos de horário">
                              {shortcuts.map((s) => (
                                <button
                                  key={s.key}
                                  type="button"
                                  aria-pressed={!picking && when?.date === s.date && when.time === s.time}
                                  onClick={() => {
                                    setPicking(false);
                                    setWhen({ date: s.date, time: s.time });
                                  }}
                                  className={`${chip} flex-none`}
                                >
                                  {s.label}
                                </button>
                              ))}
                              <button
                                type="button"
                                aria-pressed={picking}
                                onClick={() => setPicking(!picking)}
                                className={`${chip} flex-none`}
                              >
                                Outra data
                              </button>
                            </div>
                            {picking ? <LinkWhenPicker value={when} onChange={setWhen} /> : null}
                            {when ? (
                              <button
                                type="button"
                                onClick={() => setPicking(true)}
                                className="flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-surface px-4 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
                              >
                                <b className="tabular-nums">{whenSummary(when)}</b>
                                <span className="text-xs font-semibold text-muted">toque para mudar</span>
                              </button>
                            ) : null}
                            <p className="text-xs font-semibold text-muted">
                              Até lá, a venda fica na carteira como &quot;Link agendado&quot;. Dá para enviar antes ou
                              cancelar.
                            </p>
                          </div>
                        ) : null}
                        <p className="text-xs font-semibold text-muted">
                          Vai pelo WhatsApp para {phone}. Pix ou cartão, pelo Mercado Pago.
                        </p>
                      </div>
                    ) : null}
                    <Botao
                      type="button"
                      onClick={sell}
                      disabled={pending || !pick || (isLink && !linkReady)}
                      className="btn-tint mt-1 flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
                    >
                      {pending ? <span className="spin" aria-hidden="true" /> : null}
                      {pending
                        ? "Vendendo…"
                        : isLink
                          ? later
                            ? "Vender e agendar link"
                            : "Vender e enviar link"
                          : "Vender"}
                    </Botao>
                  </div>
                ) : null}
                {error ? (
                  <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                    {messageFor(error)}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
