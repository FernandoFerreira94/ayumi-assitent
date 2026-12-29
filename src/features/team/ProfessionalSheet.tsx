"use client";

import { INVITE_TTL_HOURS } from "./invite";
import Link from "next/link";
import { lazy, useEffect, useId, useRef, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { CampoVidro } from "@/components/ui/CampoVidro";
import { ChipVidro } from "@/components/ui/ChipVidro";
import { notify } from "@/components/feedback/toast";
import { Girar } from "@/components/ui/Girar";
import { Icon } from "@/components/ui/Icon";
import { SelectCurto } from "@/components/ui/SelectCurto";
import { Switch } from "@/components/ui/Switch";
import { HoursForm } from "@/features/hours/HoursForm";
import type { Day } from "@/features/hours/slots";
import { fieldToCents } from "@/features/appointments/PaymentFields";
import { useGlass } from "@/features/glass/useGlass";
import { isServiceColor, SERVICE_COLORS, type ServiceColor } from "@/features/services/catalog";
import { canOwnOffers } from "@/features/wallet/offer-scope";
import { formatBRL } from "@/lib/dates";
import { PAYROLL_PERIODS, type PayrollPeriodKind } from "@/features/payroll/period";
import { ERROR_MESSAGES, type ErrorCode } from "@/lib/errors";
import { confirmIdentity } from "@/features/native/lock";
import { SeatUpgradeSheet } from "./SeatUpgradeSheet";
import { maskMoney } from "@/lib/money";
import {
  cancelInvite,
  inviteMember,
  reactivateProfessional,
  removeProfessional,
  renameProfessional,
  savePayout,
  saveTerms,
  setMemberRole,
  setProfessionalPeriod,
  type InviteLink,
} from "./actions";
import type { Role } from "./permissions";
import { ProInvite } from "./InviteResult";
import { field, primary, quiet } from "./styles";
import type { MonthSummary } from "./commission";
import type { ProOverview } from "./overview";
import {
  ownPixKey,
  PAYOUT_DETAILS_MAX,
  PAYOUT_LABEL,
  PAYOUT_METHODS,
  PIX_KEY_MAX,
  type Payout,
  type PayoutMethod,
} from "./payout";
import type { ProClients } from "./ProClientsBlock";
import { DEFAULT_TERMS, type Bond, type RentPeriod, type Terms } from "./terms";
import { orOffline } from "@/lib/or-offline";
import { Reserva } from "@/components/ui/Reserva";

export { Dot } from "./Dot";

const GlassColors = lazy(() => import("./ProfileGlass").then((m) => ({ default: m.GlassColors })));

export type TeamRole = Role;

/** O assunto que a folha mostra: um por "Editar" (ou "Desativar") do perfil. */
export type EditSection = "name" | "hours" | "role" | "terms" | "payout" | "active";

export type { MonthSummary };

export type TeamMember = {
  id: string;
  name: string;
  color: string | null;
  active: boolean;
  /** owner = a dona; login = já entra no app; null = ainda sem acesso */
  access: "owner" | "login" | null;
  /** Papel do login ligado a ela; sem login, null (entra como profissional quando aceitar o convite) */
  role: TeamRole | null;
  /** Login ligado a ela, para trocar o papel (só chega para a dona) */
  userId: string | null;
  invitedUntil: string | null;
  /** Convite com 5 códigos errados: a pessoa não entra até a dona reenviar (ou cancelar). */
  inviteLocked?: boolean;
  inviteId: string | null;
  hours: Day[];
  /** Vínculo salvo (só chega para a dona) */
  terms: Terms | null;
  /** Como a dona paga (só chega para a dona; nunca para a gerente) */
  payout?: Payout | null;
  /** "Pagar a cada" dela (null = padrão do salão) e o padrão; só para a dona, com a comissão ligada */
  payroll?: { own: PayrollPeriodKind | null; salon: PayrollPeriodKind } | null;
  /** Mês de quem atende (só para a dona): o recebido e, com a comissão ligada, o acerto */
  month: MonthSummary | null;
  /** WhatsApp em E.164 (0143); sem ele o convite continua manual */
  phone?: string | null;
  photoUrl?: string | null;
  /** "Clientes dela": só para a dona, em profissional com login e salão com equipe */
  clients?: ProClients | null;
  /** Resumo sem dinheiro (agora, atendimentos, ocupação, posição) */
  overview?: ProOverview;
};

export { field, primary, quiet };
const sectionLabel = "text-xs font-bold uppercase tracking-wide text-muted";

export const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

const BADGE: Record<TeamRole | "pending" | "locked", { label: string; cls: string }> = {
  owner: { label: "Responsável", cls: "bg-soft text-primary-text" },
  professional: { label: "Profissional", cls: "bg-ok-bg text-ok" },
  admin: { label: "Gerente", cls: "bg-wait-bg text-wait" },
  reception: { label: "Recepção", cls: "bg-[#e0f4f4] text-[#0b6b6d]" },
  pending: { label: "Pendente", cls: "bg-surface text-muted ring-1 ring-line" },
  locked: { label: "Convite travado", cls: "bg-wait-bg text-wait" },
};

/** Selo do papel: Dona roxo, Profissional verde, Gerente âmbar, Recepção teal (pranchas). */
export function RoleBadge({ role }: { role: TeamRole | "pending" | "locked" }) {
  const b = BADGE[role];
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${b.cls}`}>{b.label}</span>;
}

const pctText = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
const pctOf = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const PERIOD: Record<RentPeriod, { label: string; short: string }> = {
  day: { label: "por dia", short: "dia" },
  week: { label: "por semana", short: "semana" },
  month: { label: "por mês", short: "mês" },
};

/** "R$ 800" quando é inteiro; "R$ 800,50" senão. */
export const brlShort = (cents: number) =>
  cents % 100 === 0
    ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(
        cents / 100,
      )
    : formatBRL(cents);

/** O vínculo em uma linha; `short` (lista da equipe) deixa de fora o que o perfil já mostra. */
export function bondLine(t: Terms, short = false): string {
  if (t.bond === "partner") return `Parceria · ${short ? "" : "estabelecimento "}${pctText(t.salonPct ?? 0)}%`;
  if (t.bond === "rent")
    return !short && t.rentCents && t.rentPeriod
      ? `Aluguel · ${brlShort(t.rentCents)}/${PERIOD[t.rentPeriod].short}`
      : "Aluguel";
  return t.commissionPct ? `CLT · ${pctText(t.commissionPct)}%` : "CLT";
}

const BONDS_UI: { bond: Bond; title: string; sub: string }[] = [
  { bond: "employee", title: "Funcionária", sub: "Salário informativo e comissão opcional" },
  { bond: "partner", title: "Parceira", sub: "Lei do Salão-Parceiro" },
  { bond: "rent", title: "Aluguel do espaço", sub: "Recebe direto dos clientes e paga o aluguel" },
];

const PERIOD_CHIP: Record<PayrollPeriodKind, string> = {
  weekly: "Semana",
  biweekly: "2 semanas",
  semimonthly: "Quinzena",
  monthly: "Mês",
};
const PERIOD_NAME: Record<PayrollPeriodKind, string> = {
  weekly: "semanal",
  biweekly: "a cada 2 semanas",
  semimonthly: "quinzenal",
  monthly: "mensal",
};

/** A linha de baixo do vínculo escolhido leva o número que a dona digitou. */
function bondSub(b: (typeof BONDS_UI)[number], d: TermsDraft): string {
  if (b.bond !== d.bond) return b.sub;
  if (d.bond === "employee" && d.commissionPct) return `Comissão ${d.commissionPct}% · salário informativo`;
  const cents = d.bond === "rent" ? fieldToCents(d.rent) : null;
  return cents ? `${brlShort(cents)} ${PERIOD[d.rentPeriod].label}` : b.sub;
}

type TermsDraft = {
  bond: Bond;
  commissionPct: string;
  salary: string;
  salonPct: string;
  rent: string;
  rentPeriod: RentPeriod;
  canOwnOffers: boolean | null;
};

const draftOf = (t: Terms): TermsDraft => ({
  bond: t.bond,
  commissionPct: pctText(t.commissionPct),
  salary: t.salaryCents ? maskMoney(String(t.salaryCents)) : "",
  salonPct: pctText(t.salonPct),
  rent: t.rentCents ? maskMoney(String(t.rentCents)) : "",
  rentPeriod: t.rentPeriod ?? "month",
  canOwnOffers: t.canOwnOffers ?? null,
});

/** Rascunho → Terms (só os campos do vínculo escolhido). NaN numa % vira erro na validação do servidor. */
function termsOf(d: TermsDraft): Terms {
  const base: Terms = { ...DEFAULT_TERMS, bond: d.bond, payoutTo: "salon", canOwnOffers: d.canOwnOffers };
  if (d.bond === "employee")
    return { ...base, commissionPct: pctOf(d.commissionPct), salaryCents: fieldToCents(d.salary) };
  if (d.bond === "partner") return { ...base, salonPct: pctOf(d.salonPct) };
  return { ...base, rentCents: fieldToCents(d.rent), rentPeriod: d.rentPeriod };
}

const sameTerms = (a: Terms, b: Terms) => JSON.stringify(a) === JSON.stringify(b);

/** Erro local antes de ir ao servidor: o campo e a mensagem. */
function termsError(t: Terms): { field: string; message: string } | null {
  const badPct = (v: number | null) => v != null && (Number.isNaN(v) || v < 0 || v > 100);
  if (t.bond === "partner" && (t.salonPct == null || badPct(t.salonPct)))
    return { field: "salonPct", message: "Informe a parte do estabelecimento, de 0 a 100%." };
  if (t.bond === "employee" && badPct(t.commissionPct))
    return { field: "commissionPct", message: "A comissão vai de 0 a 100%." };
  if (t.bond === "rent" && !t.rentCents) return { field: "rentCents", message: "Informe o valor do aluguel." };
  return null;
}

export function Radio({
  name,
  checked,
  onChange,
  title,
  sub,
  disabled,
}: {
  name: string;
  checked: boolean;
  onChange?: () => void;
  title: string;
  sub?: string;
  disabled?: boolean;
}) {
  const glass = useGlass();
  return (
    <label
      className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3 transition-colors ${
        checked ? "border-primary bg-soft/60" : glass ? "glass border-line" : "border-line bg-surface"
      } ${disabled ? "cursor-not-allowed opacity-55" : ""}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
      />
      <span className="min-w-0">
        <b className="block">{title}</b>
        {sub ? <span className="block text-sm font-semibold text-muted">{sub}</span> : null}
      </span>
    </label>
  );
}

export function hoursSummary(week: Day[]): string {
  const open = week.map((d, i) => (d ? { ...d, i } : null)).filter((d) => d != null);
  if (!open.length) return "Sem expediente";
  const first = open[0]!;
  const same = open.every((d) => d.opens === first.opens && d.closes === first.closes);
  const days = open.length === 1 ? "1 dia" : `${open.length} dias`;
  return same ? `${days} · ${first.opens} às ${first.closes}` : `${days} na semana`;
}

/**
 * Folha da profissional: desenha só o assunto de `focus`. A dona vê Papel, Vínculo, Como recebe e "Este mês"; a
 * gerente, só nome, cor e horários (o servidor nem manda vínculo e valores para ela). O Salvar grava o que mudou:
 * nome e cor, papel (`setMemberRole`) e vínculo (`saveTerms`, que recalcula o mês todo). Cancelar descarta.
 */
export function ProfessionalSheet({
  pro,
  viewer,
  commissionEnabled,
  monthLabel,
  others,
  focus,
  billingOn = false,
  onDone,
  onChanged,
}: {
  pro: TeamMember;
  viewer: "owner" | "admin";
  commissionEnabled: boolean;
  /** "novembro": nome do mês corrente */
  monthLabel: string;
  others: TeamMember[];
  focus: EditSection;
  /** Cobrança valendo para a conta: reativar sem vaga leva ao pagamento da faixa maior. */
  billingOn?: boolean;
  onDone: () => void;
  onChanged: () => void;
}) {
  const isOwnerRow = pro.role === "owner";
  const showTerms = viewer === "owner" && !isOwnerRow && pro.terms != null;
  const showRole = viewer === "owner" && !isOwnerRow && pro.userId != null && pro.role != null;
  const initialTerms = pro.terms ?? DEFAULT_TERMS;

  const [name, setName] = useState(pro.name);
  const [color, setColor] = useState<ServiceColor | null>(isServiceColor(pro.color) ? pro.color : null);
  const [role, setRole] = useState<Exclude<Role, "owner">>(
    pro.role && pro.role !== "owner" ? pro.role : "professional",
  );
  const [draft, setDraft] = useState<TermsDraft>(() => draftOf(initialTerms));
  const [error, setError] = useState<{ field: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const glass = useGlass();

  const [payMethod, setPayMethod] = useState<PayoutMethod>(pro.payout?.method ?? "pix");
  const [payDetails, setPayDetails] = useState(pro.payout?.details ?? "");
  const savedPeriod = pro.payroll ? (pro.payroll.own ?? pro.payroll.salon) : null;
  const [period, setPeriod] = useState(savedPeriod);

  const terms = termsOf(draft);
  // Só o assunto aberto grava: o vínculo recém-salvo pode chegar depois de outra folha abrir, e o campo dela ainda é o antigo
  const termsDirty = focus === "terms" && showTerms && !sameTerms(terms, termsOf(draftOf(initialTerms)));
  const roleDirty = focus === "role" && showRole && role !== pro.role;
  const payoutDirty =
    focus === "payout" &&
    showTerms &&
    (payMethod !== (pro.payout?.method ?? "pix") ||
      (payMethod !== "cash" && payDetails.trim() !== (pro.payout?.details ?? "")));
  const periodDirty = focus === "payout" && showTerms && period !== savedPeriod;
  // Quem recebe o sinal e o link (R2), com o que está escolhido na folha
  const ownKey = ownPixKey(draft.bond, { method: payMethod, details: payDetails });
  const nameDirty = focus === "name" && (name.trim() !== pro.name || color !== (isServiceColor(pro.color) ? pro.color : null));
  const set = <K extends keyof TermsDraft>(k: K, v: TermsDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setError(null);
  };
  const first = pro.name.split(" ")[0];

  async function save() {
    if (name.trim().length < 2) return setError({ field: "name", message: "Informe o nome." });
    if (termsDirty) {
      const e = termsError(terms);
      if (e) return setError(e);
    }
    if (payoutDirty && payMethod !== "cash") {
      const d = payDetails.trim();
      if (!d) return setError({ field: "details", message: "Informe os dados para pagar." });
      if (d.length > (payMethod === "pix" ? PIX_KEY_MAX : PAYOUT_DETAILS_MAX))
        return setError({
          field: "details",
          message: `Use até ${payMethod === "pix" ? PIX_KEY_MAX : PAYOUT_DETAILS_MAX} caracteres.`,
        });
    }
    setBusy(true);
    const fail = (code: ErrorCode, field?: string) => {
      setBusy(false);
      if (code === "VALIDATION" || code === "NAME_TAKEN")
        return setError({
          field: field ?? "name",
          message: code === "NAME_TAKEN" ? ERROR_MESSAGES.NAME_TAKEN : "Confira este campo.",
        });
      notify.error(code);
    };
    if (nameDirty) {
      const res = await orOffline(renameProfessional(pro.id, { name: name.trim(), color }));
      if (!res.ok) return fail(res.code, res.field);
    }
    if (roleDirty && pro.userId) {
      const res = await orOffline(setMemberRole(pro.userId, role, pro.id));
      if (!res.ok) return fail(res.code, "role");
    }
    if (termsDirty) {
      const res = await orOffline(saveTerms(pro.id, terms));
      if (!res.ok) return fail(res.code, res.field);
    }
    if (payoutDirty) {
      const res = await orOffline(savePayout(pro.id, { method: payMethod, details: payMethod === "cash" ? null : payDetails }));
      if (!res.ok) return fail(res.code, res.field);
    }
    if (periodDirty && period) {
      // Escolher o padrão volta a seguir o salão (null)
      const res = await orOffline(setProfessionalPeriod(pro.id, period === pro.payroll?.salon ? null : period));
      if (!res.ok) return fail(res.code, res.field);
    }
    setBusy(false);
    if (termsDirty) notify.success("Vínculo salvo", "O mês todo será recalculado com o novo vínculo");
    else if (nameDirty || roleDirty || payoutDirty || periodDirty) notify.success("Salvo");
    onDone();
  }

  const partnerShare = (() => {
    const v = pctOf(draft.salonPct);
    return v != null && !Number.isNaN(v) && v >= 0 && v <= 100 ? pctText(Math.round((100 - v) * 100) / 100) : null;
  })();

  // Horários salva no próprio formulário; Desativar e o acesso agem na hora
  const hasSave = focus === "name" || focus === "terms" || focus === "payout" || (focus === "role" && showRole);
  const footer = hasSave ? (
    <div className="grid grid-cols-2 gap-2">
      <Botao type="button" onClick={onDone} className={`btn-glass ${quiet}`}>
        Cancelar
      </Botao>
      <Botao acao type="button" disabled={busy} onClick={save} className={primary}>
        {busy ? "Salvando…" : "Salvar"}
      </Botao>
    </div>
  ) : null;

  return (
    <div className="grid gap-5 pb-2">
      {focus === "name" ? (
        <section id="sec-name" className="grid gap-3" aria-label="Nome e cor">
          <label className={`grid gap-1.5 ${sectionLabel}`}>
            Nome
            <CampoVidro>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                maxLength={60}
                autoComplete="off"
                aria-invalid={error?.field === "name" ? true : undefined}
                className={`${field} normal-case tracking-normal`}
              />
            </CampoVidro>
          </label>
          <div className="grid gap-1.5">
            <span id={`cor-${pro.id}`} className={sectionLabel}>
              Cor
            </span>
            {glass ? (
              <Reserva fallback={null}>
                <GlassColors value={color} onChange={setColor} />
              </Reserva>
            ) : (
              <div role="group" aria-labelledby={`cor-${pro.id}`} className="flex flex-wrap gap-2">
                {(Object.entries(SERVICE_COLORS) as [ServiceColor, string][]).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={color === k}
                    aria-label={label}
                    onClick={() => setColor(k)}
                    style={{
                      background: `var(--svc-${k})`,
                      boxShadow: color === k ? `0 0 0 2.5px var(--svc-${k})` : "0 0 0 1px var(--line)",
                    }}
                    className="size-11 rounded-full border-[3px] border-surface"
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {focus === "hours" ? (
        <section id="sec-hours" className="grid gap-2" aria-label="Horários">
          <p className={sectionLabel}>Horários</p>
          <HoursForm
            week={pro.hours}
            professionalId={pro.id}
            onSaved={() => {
              onChanged();
              onDone();
            }}
          />
        </section>
      ) : null}

      {focus === "role" ? (
        <>
          {showRole ? (
            <section id="sec-role" className="grid gap-2">
              <p className={sectionLabel} id={`papel-${pro.id}`}>
                Papel
              </p>
              <div role="radiogroup" aria-label="Papel" className="grid gap-2">
                <Radio
                  name={`papel-${pro.id}`}
                  checked={role === "professional"}
                  onChange={() => setRole("professional")}
                  title="Profissional"
                  sub="Só a própria agenda"
                />
                <Radio
                  name={`papel-${pro.id}`}
                  checked={role === "reception"}
                  onChange={() => setRole("reception")}
                  title="Recepção"
                  sub="Agenda para todas e recebe no balcão"
                />
                <Radio
                  name={`papel-${pro.id}`}
                  checked={role === "admin"}
                  onChange={() => setRole("admin")}
                  title="Gerente"
                  sub="Agenda de todos"
                />
              </div>
            </section>
          ) : null}
          {footer}
          <AccessSection pro={pro} onDone={onDone} onChanged={onChanged} />
        </>
      ) : null}

      {focus === "terms" && showTerms ? (
        <>
          <section id="sec-terms" className="grid gap-2">
            <p className={sectionLabel}>Como trabalha</p>
            <div role="radiogroup" aria-label="Como trabalha" className="grid gap-2">
              {BONDS_UI.map((b) => (
                <div key={b.bond} className="grid gap-2">
                  <Radio
                    name={`vinculo-${pro.id}`}
                    checked={draft.bond === b.bond}
                    onChange={() => set("bond", b.bond)}
                    title={b.title}
                    sub={bondSub(b, draft)}
                  />
                  {draft.bond === b.bond ? (
                    <BondFields draft={draft} set={set} error={error} share={partnerShare} first={first ?? pro.name} />
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-2" aria-label="Planos">
            <p className={sectionLabel}>Planos</p>
            <div className="flex min-h-14 items-center gap-3 rounded-2xl border-[1.5px] border-line bg-surface px-4 py-3">
              <span className="min-w-0 flex-1">
                <b className="block">Pode criar os próprios pacotes e promoções</b>
                <span className="block text-sm font-semibold text-muted">Só para ela. Você vê e pode pausar.</span>
              </span>
              <Switch
                checked={canOwnOffers(draft.bond, draft.canOwnOffers)}
                label="Pode criar os próprios pacotes e promoções"
                onChange={(v) => set("canOwnOffers", v)}
              />
            </div>
          </section>

          {draft.bond === "rent" ? (
            <p className="flex items-start gap-2 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
              <Icon name="lock" size={16} className="mt-0.5 shrink-0" />
              <span>O que {first} recebe dos clientes é só dela. Você vê a agenda e o aluguel.</span>
            </p>
          ) : null}

          <MonthCard
            name={first ?? pro.name}
            label={monthLabel}
            enabled={commissionEnabled}
            month={pro.month}
            terms={initialTerms}
          />

          {termsDirty ? (
            <p
              role="note"
              className="flex items-start gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait"
            >
              <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
              Trocar o vínculo recalcula o mês inteiro com o novo vínculo.
            </p>
          ) : null}
        </>
      ) : null}

      {focus === "payout" && showTerms ? (
        <>
          {pro.payroll ? (
            <section className="grid gap-2">
              <p className={sectionLabel} id={`periodo-${pro.id}`}>
                Pagar a cada
              </p>
              <div role="radiogroup" aria-labelledby={`periodo-${pro.id}`} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PAYROLL_PERIODS.map((k) =>
                  glass ? (
                    <ChipVidro key={k} radio motor={false} on={period === k} onClick={() => setPeriod(k)} className="min-h-12 justify-center">
                      {PERIOD_CHIP[k]}
                    </ChipVidro>
                  ) : (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={period === k}
                      onClick={() => setPeriod(k)}
                      className={`min-h-12 rounded-2xl border-[1.5px] px-3 font-bold transition-colors ${
                        period === k ? "border-primary bg-soft/60 text-primary-text" : "border-line bg-surface"
                      }`}
                    >
                      {PERIOD_CHIP[k]}
                    </button>
                  ),
                )}
              </div>
              <p className="text-sm font-semibold text-muted">Padrão do salão: {PERIOD_NAME[pro.payroll.salon]}</p>
            </section>
          ) : null}

          <section id="sec-payout" className="grid gap-2" aria-label="Como recebe">
            <p className={sectionLabel} id={`recebe-${pro.id}`}>
              Como recebe
            </p>
            <div
              role="radiogroup"
              aria-labelledby={`recebe-${pro.id}`}
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {PAYOUT_METHODS.map((m) =>
                glass ? (
                  <ChipVidro key={m} radio motor={false} on={payMethod === m} onClick={() => {
                    setPayMethod(m);
                    setError(null);
                  }} className="min-h-12 justify-center">
                    {m === "transfer" ? "Transf." : PAYOUT_LABEL[m]}
                  </ChipVidro>
                ) : (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={payMethod === m}
                    onClick={() => {
                      setPayMethod(m);
                      setError(null);
                    }}
                    className={`min-h-12 rounded-2xl border-[1.5px] px-3 font-bold transition-colors ${
                      payMethod === m ? "border-primary bg-soft/60 text-primary-text" : "border-line bg-surface"
                    }`}
                  >
                    {m === "transfer" ? "Transf." : PAYOUT_LABEL[m]}
                  </button>
                ),
              )}
            </div>
            {payMethod !== "cash" ? (
              <label className={`grid gap-1.5 ${sectionLabel}`}>
                {payMethod === "pix" ? "Chave Pix" : payMethod === "transfer" ? "Dados da conta" : "Como combinaram"}
                <CampoVidro>
                  <input
                    value={payDetails}
                    onChange={(e) => {
                      setPayDetails(e.target.value);
                      setError(null);
                    }}
                    maxLength={payMethod === "pix" ? PIX_KEY_MAX : PAYOUT_DETAILS_MAX}
                    autoComplete="off"
                    aria-invalid={error?.field === "details" ? true : undefined}
                    className={`${field} normal-case tracking-normal`}
                  />
                </CampoVidro>
              </label>
            ) : null}
            {error?.field === "details" ? (
              <p role="alert" className="text-sm font-semibold text-fail">
                {error.message === "Confira este campo." ? "Informe os dados para pagar." : error.message}
              </p>
            ) : null}
            <p className="text-sm font-semibold text-muted">Só você e {first} veem esse dado.</p>
          </section>

          <section role="region" aria-label="Cliente paga em" className="glass grid gap-0.5 rounded-2xl px-4 py-3">
            <b>Cliente paga em</b>
            <p className="text-sm font-semibold text-muted">
              {ownKey
                ? `Pix da ${first}`
                : draft.bond === "rent"
                  ? `Conta do salão, até ${first} cadastrar o Pix`
                  : "Conta do salão"}
            </p>
          </section>
        </>
      ) : null}

      {error && error.field === "name" ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {error.message}
        </p>
      ) : null}

      {focus === "role" ? null : footer}

      {focus === "active" ? (
        <div id="sec-active" className="grid">
          <ActiveSection pro={pro} others={others} seats={{ billingOn, canManage: viewer === "owner" }} onDone={onDone} />
        </div>
      ) : null}
    </div>
  );
}

function BondFields({
  draft,
  set,
  error,
  share,
  first,
}: {
  draft: TermsDraft;
  set: <K extends keyof TermsDraft>(k: K, v: TermsDraft[K]) => void;
  error: { field: string; message: string } | null;
  share: string | null;
  first: string;
}) {
  const uid = useId();
  const glass = useGlass();
  const err = (f: string) =>
    error?.field === f ? (
      <p role="alert" className="text-sm font-semibold text-fail">
        {error.message}
      </p>
    ) : null;
  const pctInput = (k: "salonPct" | "commissionPct", label: string, invalid: boolean) => (
    <div className={glass ? "flex items-center gap-4" : "contents"}>
      <Girar label={`Girar: ${label}`} value={draft[k]} onChange={(v) => set(k, v)} />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <label htmlFor={`${uid}-${k}`} className={sectionLabel}>
          {label}
        </label>
        <span className="relative block">
          <CampoVidro>
            <input
              id={`${uid}-${k}`}
              value={draft[k]}
              onChange={(e) => set(k, e.target.value.replace(/[^\d,.]/g, "").slice(0, 6))}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              aria-invalid={invalid ? true : undefined}
              className={`${field} pr-10`}
            />
          </CampoVidro>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-bold text-muted"
          >
            %
          </span>
        </span>
      </div>
    </div>
  );
  const moneyInput = (k: "salary" | "rent", label: string, invalid: boolean) => (
    <div className="grid gap-1.5">
      <label htmlFor={`${uid}-${k}`} className={sectionLabel}>
        {label}
      </label>
      <span className="relative block">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold text-muted"
        >
          R$
        </span>
        <CampoVidro>
          <input
            id={`${uid}-${k}`}
            value={draft[k]}
            onChange={(e) => set(k, maskMoney(e.target.value))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0,00"
            aria-invalid={invalid ? true : undefined}
            className={`${field} pl-11`}
          />
        </CampoVidro>
      </span>
    </div>
  );

  if (draft.bond === "partner")
    return (
      <div className="grid gap-1.5 pl-2">
        {pctInput("salonPct", "Parte do estabelecimento", error?.field === "salonPct")}
        {err("salonPct")}
        {share != null ? (
          <p className="text-sm font-semibold text-muted">
            {first} fica com {share}% do valor recebido de cada atendimento.
          </p>
        ) : null}
      </div>
    );
  if (draft.bond === "rent")
    return (
      <div className="grid gap-1.5 pl-2">
        <div className="grid grid-cols-2 gap-2">
          {moneyInput("rent", "Valor do aluguel", error?.field === "rentCents")}
          <Lista
            label="Período"
            value={draft.rentPeriod}
            options={(Object.keys(PERIOD) as RentPeriod[]).map((p) => ({ value: p, label: PERIOD[p].label }))}
            onChange={(p) => set("rentPeriod", p)}
          />
        </div>
        {err("rentCents")}
        <p className="text-sm font-semibold text-muted">Por dia ou semana: conta só os dias com atendimento.</p>
      </div>
    );
  return (
    <div className="grid gap-1.5 pl-2">
      <div className={glass ? "grid gap-3" : "grid grid-cols-2 gap-2"}>
        {moneyInput("salary", "Salário", false)}
        {pctInput("commissionPct", "Comissão", error?.field === "commissionPct")}
      </div>
      {err("commissionPct")}
      <p className="text-sm font-semibold text-muted">
        O salário é só para sua conta; a comissão (opcional) sai do valor recebido.
      </p>
    </div>
  );
}

/** Poucas opções: seletor do aparelho; em vidro, a lista curta que nasce do campo (prancha 14). */
function Lista<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  if (useGlass())
    return (
      <div className={`grid gap-1.5 ${sectionLabel}`}>
        <span aria-hidden="true">{label}</span>
        <SelectCurto label={label} value={value} options={options} onChange={onChange} className="is-campo" />
      </div>
    );
  return (
    <label className={`grid gap-1.5 ${sectionLabel}`}>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className={`${field} normal-case tracking-normal`}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line py-2 text-sm font-semibold first:border-t-0">
      <span className="text-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

/** "Este mês": o número principal grande (roxo a pagar, verde a receber); desligada, o convite para as Regras da equipe. */
function MonthCard({
  name,
  label,
  enabled,
  month,
  terms,
}: {
  name: string;
  label: string;
  enabled: boolean;
  month: MonthSummary | null;
  terms: Terms;
}) {
  const title = `Este mês (${label})`;
  const id = useId();
  return (
    <section role="region" aria-labelledby={id} className="grid gap-2">
      <p id={id} className={sectionLabel}>
        {title}
      </p>
      {!enabled ? (
        <div className="grid gap-2 rounded-2xl bg-soft px-4 py-4">
          <p className="text-sm font-semibold">
            Ligue a comissão automática para ver aqui quanto pagar ou receber de {name} no mês.
          </p>
          {/* Carga inteira: a ficha aberta não pode ficar por baixo da folha das regras */}
          <a href="/equipe?regras=1" className="flex min-h-11 items-center gap-1 font-bold text-primary-text">
            Ligar em Regras da equipe <Icon name="arrowRight" size={16} />
          </a>
        </div>
      ) : !month ? (
        <p className="rounded-2xl bg-soft px-4 py-4 text-sm font-semibold">
          Nenhum atendimento de {name} neste mês ainda.
        </p>
      ) : (
        <div className="glass grid gap-1 rounded-2xl p-4">
          <p className="text-sm font-semibold text-muted">
            {month.direction === "pay_professional" ? `A pagar a ${name}` : `A receber de ${name}`}
          </p>
          <p
            className={`text-3xl font-bold tabular-nums ${
              month.direction === "pay_professional" ? "text-primary-text" : "text-ok"
            }`}
          >
            {formatBRL(Math.abs(month.balanceCents))}
          </p>
          <div className="mt-2 grid">
            {/* No aluguel o faturamento é dela (o servidor manda null) */}
            {terms.bond !== "rent" && month.receivedCents != null ? <Row label="Recebido" value={formatBRL(month.receivedCents)} /> : null}
            {terms.bond === "partner" && month.salonCents != null ? (
              <Row label={`Parte do estabelecimento (${pctText(terms.salonPct ?? 0)}%)`} value={formatBRL(month.salonCents)} />
            ) : null}
            {terms.bond === "employee" && terms.commissionPct && month.professionalCents != null ? (
              <Row label={`Comissão (${pctText(terms.commissionPct)}%)`} value={formatBRL(month.professionalCents)} />
            ) : null}
            {terms.bond === "employee" && month.salaryCents ? (
              <Row label="Salário (só informativo)" value={formatBRL(month.salaryCents)} />
            ) : null}
            {terms.bond === "rent" ? <Row label="Aluguel do mês" value={formatBRL(month.rentCents)} /> : null}
            {terms.bond === "rent" ? (
              <Row label="Dias trabalhados" value={String(month.workedDays)} />
            ) : (
              <Row label="Atendimentos" value={String(month.services)} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function AccessSection({ pro, onDone, onChanged }: { pro: TeamMember; onDone: () => void; onChanged: () => void }) {
  if (pro.active && pro.access === null)
    return (
      <section id="sec-role" className="grid gap-2" aria-label="Acesso ao app">
        <p className="font-bold">Acesso ao app</p>
        <p className="text-sm font-semibold text-muted">
          Entra com o Google e vê só a própria agenda. Sem acesso, essa agenda fica com você.
        </p>
        {pro.invitedUntil ? (
          <p className="text-sm font-semibold text-muted">
            {pro.inviteLocked ? "Convite travado por 5 códigos errados. " : `Convite pendente até ${day(pro.invitedUntil)}. `}Gerar outro troca o link.
          </p>
        ) : null}
        {pro.phone ? (
          <ProInvite professionalId={pro.id} name={pro.name} phone={pro.phone} onChanged={onChanged} />
        ) : (
          <InvitePanel
            target={{ role: "professional", professionalId: pro.id }}
            name={pro.name}
            onChanged={onChanged}
          />
        )}
        {pro.inviteId ? (
          <button
            type="button"
            className="min-h-11 rounded-full font-bold text-fail"
            onClick={async () => {
              const res = await orOffline(cancelInvite(pro.inviteId!));
              if (!res.ok) return notify.error(res.code);
              notify.success("Convite cancelado");
              onDone();
            }}
          >
            Cancelar convite
          </button>
        ) : null}
      </section>
    );
  if (!pro.access) return null;
  return (
    <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
      {pro.access === "owner"
        ? "É o responsável pelo estabelecimento e entra no app."
        : "Já entra no app com o próprio login."}
    </p>
  );
}

type Plan = { kind: "none" } | { kind: "cancel" } | { kind: "reassign"; toProfessionalId: string };

function ActiveSection({
  pro,
  others,
  seats,
  onDone,
}: {
  pro: TeamMember;
  others: TeamMember[];
  seats: { billingOn: boolean; canManage: boolean };
  onDone: () => void;
}) {
  const [seatLimit, setSeatLimit] = useState<number | null>(null);
  const [needsPlan, setNeedsPlan] = useState(false);
  const [target, setTarget] = useState(others[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  async function deactivate(plan: Plan) {
    if (!(await confirmIdentity("Desativar o profissional"))) return;
    setBusy(true);
    const res = await orOffline(removeProfessional(pro.id, plan));
    setBusy(false);
    if (!res.ok) {
      if (res.code === "HAS_FUTURE_APPOINTMENTS") return setNeedsPlan(true);
      return notify.error(res.code);
    }
    notify.success(`Profissional desativado: ${pro.name}`, "O histórico continua na agenda");
    onDone();
  }

  async function reactivate() {
    setBusy(true);
    const res = await orOffline(reactivateProfessional(pro.id));
    setBusy(false);
    if (!res.ok && res.code === "BILLING_SEATS_FULL") return setSeatLimit(Number(res.field) || 1);
    if (!res.ok) return notify.error(res.code);
    notify.success(`Profissional reativado: ${pro.name}`);
    onDone();
  }

  if (pro.role === "owner") return null;
  if (!pro.active)
    return (
      <>
        <button type="button" disabled={busy} className={quiet} onClick={reactivate}>
          Reativar profissional
        </button>
        <SeatUpgradeSheet
          open={seatLimit !== null}
          onOpenChange={(v) => !v && setSeatLimit(null)}
          limit={seatLimit ?? 1}
          billingOn={seats.billingOn}
          canManage={seats.canManage}
        />
      </>
    );
  if (!needsPlan)
    return (
      <button
        type="button"
        disabled={busy}
        className="min-h-11 rounded-full font-bold text-fail"
        onClick={() => deactivate({ kind: "none" })}
      >
        Desativar profissional
      </button>
    );
  return (
    <section className="grid gap-3 rounded-2xl border border-line p-4" aria-label="Atendimentos futuros">
      <p className="font-bold">{ERROR_MESSAGES.HAS_FUTURE_APPOINTMENTS}</p>
      {others.length > 0 ? (
        <>
          <Lista
            label="Passar para"
            value={target}
            options={others.map((o) => ({ value: o.id, label: o.name }))}
            onChange={setTarget}
          />
          <Botao
            acao
            type="button"
            disabled={busy || !target}
            className={primary}
            onClick={() => deactivate({ kind: "reassign", toProfessionalId: target })}
          >
            Passar e desativar
          </Botao>
        </>
      ) : null}
      <button
        type="button"
        disabled={busy}
        className="min-h-11 rounded-full font-bold text-fail"
        onClick={() => deactivate({ kind: "cancel" })}
      >
        Cancelar os atendimentos e desativar
      </button>
    </section>
  );
}

export type InviteTargetInput = Parameters<typeof inviteMember>[0];

/** Gera o link (aparece uma vez) e oferece copiar ou mandar pelo WhatsApp. */
export function InvitePanel({
  target,
  name,
  onChanged,
}: {
  target: InviteTargetInput | (() => Promise<InviteTargetInput | null>);
  name?: string;
  onChanged: () => void;
}) {
  const [link, setLink] = useState<InviteLink | null>(null);
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    // Função: o alvo só existe depois de um passo anterior (criar a agenda); null = esse passo já avisou o erro
    const resolved = typeof target === "function" ? await target() : target;
    if (!resolved) return setBusy(false);
    const res = await orOffline(inviteMember(resolved, name));
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    setLink(res.data);
    onChanged();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link!.url);
      notify.success("Link copiado");
    } catch {
      notify.error("CLIPBOARD");
    }
  }

  if (!link) {
    return (
      <button type="button" disabled={busy} onClick={generate} className={quiet}>
        {busy
          ? "Gerando…"
          : typeof target === "function"
            ? "Gerar link de convite"
            : target.role === "admin"
              ? "Gerar link de convite"
              : "Convidar para o app"}
      </button>
    );
  }
  return (
    <div className="grid gap-2">
      <p className="break-all rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">{link.url}</p>
      <p className="text-xs font-semibold text-muted">
        Vale {INVITE_TTL_HOURS} horas e só funciona uma vez. Mande só para a pessoa convidada.
      </p>
      <Botao como="a" acao href={link.whatsappUrl} target="_blank" rel="noopener noreferrer" className={primary}>
        Mandar pelo WhatsApp
      </Botao>
      <button type="button" onClick={copy} className={quiet}>
        Copiar link
      </button>
    </div>
  );
}
