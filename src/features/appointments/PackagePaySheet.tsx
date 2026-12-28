"use client";

import { useMemo, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { addDays, formatBRL } from "@/lib/dates";
import { maskMoney } from "@/lib/money";
import { linkDayLabel, LINK_HOURS, packageLinkDays } from "@/features/payments/link-schedule";
import type { Payout } from "@/features/payments/payout";
import { PayoutChip, PayoutStatusLine, usePayoutState, type PayoutState } from "@/features/payments/ui/PayoutChip";
import type { PackageSalePlan } from "@/features/wallet/package-sale";
import { suggestedDeposit } from "@/features/wallet/rules";
import { chip, OptionSheet } from "./booking-ui";
import { planUsesLink } from "./package-pay";
import { METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "./payment";
import { centsToField, fieldToCents } from "./PaymentFields";

const PCTS = [20, 30, 50] as const;
const MODES = [
  ["full", "Tudo agora"],
  ["later", "Agendar um dia"],
  ["split", "Sinal + restante"],
] as const;
const seg =
  "min-h-11 rounded-xl px-1 text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm";

type Draft = {
  mode: PackageSalePlan["mode"];
  via: PackageSalePlan["via"];
  method: PaymentMethod;
  amount: string;
  linkDate: string;
  linkTime: string;
  restDate: string;
  restTime: string;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Preço do pacote (o que o cliente paga por ele) */
  totalCents: number;
  depositPct: number;
  /** Mercado Pago ativo e cliente com WhatsApp: sem isso não dá para mandar link */
  canLink: boolean;
  /** Cliente sem telefone (só para explicar por que não há link) */
  noPhone?: boolean;
  /** Respondeu SAIR (idem) */
  optedOut?: boolean;
  /** Por onde o dinheiro entra; sem isso a folha busca sozinha quando abre */
  payout?: Payout | null;
  /** Com `payout` vindo de fora e ainda null: carregando ou falhou (para o chip mostrar o estado certo) */
  payoutStatus?: PayoutState["status"];
  today: string;
  apptDate: string;
  value: PackageSalePlan;
  onSave: (p: PackageSalePlan) => void;
};

function Seg<T extends string>({
  label,
  options,
  value,
  onPick,
  cols,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onPick: (v: T) => void;
  cols: string;
}) {
  return (
    <div className={`grid ${cols} gap-1 rounded-2xl bg-soft p-1`} role="group" aria-label={label}>
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={seg}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Dia (atalhos + "Escolher") e hora em que o link sai. */
function WhenPicker({
  label,
  days,
  shortcuts,
  date,
  time,
  onChange,
  allowNone = false,
}: {
  label: string;
  days: { day: string; hours: readonly string[] }[];
  shortcuts: { label: string; date: string }[];
  date: string;
  time: string;
  onChange: (date: string, time: string) => void;
  allowNone?: boolean;
}) {
  const [more, setMore] = useState(false);
  const avail = shortcuts.filter((s) => days.some((d) => d.day === s.date));
  const hit = avail.find((s) => s.date === date);
  const pickDay = (day: string) => {
    const hours = days.find((d) => d.day === day)?.hours ?? [];
    onChange(day, hours.some((h) => h === time) ? time : (hours[0] ?? ""));
  };
  const hours = days.find((d) => d.day === date)?.hours ?? [];
  const showDays = more || (!!date && !hit);
  return (
    <div className="grid gap-2 pt-4" role="group" aria-label={label}>
      <p className="text-sm font-bold">{label}</p>
      <div className="flex flex-wrap gap-2">
        {avail.map((s) => (
          <button
            key={s.label}
            type="button"
            aria-pressed={hit?.label === s.label && !more}
            onClick={() => {
              setMore(false);
              pickDay(s.date);
            }}
            className={chip}
          >
            {s.label}
          </button>
        ))}
        <button type="button" aria-pressed={showDays} onClick={() => setMore(true)} className={chip}>
          Escolher
        </button>
        {allowNone ? (
          <button
            type="button"
            aria-pressed={!date}
            onClick={() => {
              setMore(false);
              onChange("", "");
            }}
            className={chip}
          >
            Sem link
          </button>
        ) : null}
      </div>
      {showDays ? (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Dia do link">
          {days.map(({ day }) => (
            <button
              key={day}
              type="button"
              aria-pressed={date === day}
              onClick={() => pickDay(day)}
              className={`${chip} shrink-0`}
            >
              {linkDayLabel(day)}
            </button>
          ))}
        </div>
      ) : null}
      {date ? (
        <div className="flex gap-2" role="group" aria-label="Hora do link">
          {LINK_HOURS.map((h) => (
            <button
              key={h}
              type="button"
              disabled={!hours.some((x) => x === h)}
              aria-pressed={time === h}
              onClick={() => onChange(date, h)}
              className={`${chip} flex-1 tabular-nums`}
            >
              {h}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * "Pagamento do pacote" do Conferir: tudo agora (link ou já recebi), agendar o link para um dia, ou sinal + restante.
 * Devolve o `PackageSalePlan` que o servidor lê em `packageSale`. Sem `canLink` só existe "já recebi".
 */
export function PackagePaySheet(p: Props) {
  const { open, totalCents } = p;
  const [nowMs] = useState(() => Date.now());
  const lateDays = useMemo(() => packageLinkDays(p.today, p.apptDate, nowMs), [p.today, p.apptDate, nowMs]);
  const restDays = useMemo(
    () => packageLinkDays(p.today, addDays(p.apptDate, 14), nowMs),
    [p.today, p.apptDate, nowMs],
  );
  const apptHours = lateDays.find((d) => d.day === p.apptDate)?.hours[0] ?? "";
  const fetched = usePayoutState(!open || p.payout !== undefined);
  const payout = p.payout === undefined ? fetched.payout : p.payout;
  const payoutStatus = payout ? "ready" : p.payout === undefined ? fetched.status : (p.payoutStatus ?? "ready");
  const payoutPending = payoutStatus === "loading" || payoutStatus === "failed";

  const fromValue = (v: PackageSalePlan): Draft => ({
    mode: v.mode,
    via: v.via,
    method: v.method ?? "pix",
    amount: centsToField(v.depositCents ?? suggestedDeposit(totalCents, p.depositPct)),
    linkDate: v.linkDate ?? "",
    linkTime: v.linkTime ?? "",
    restDate: v.mode === "split" ? (v.restDate ?? "") : apptHours ? p.apptDate : "",
    restTime: v.mode === "split" ? (v.restTime ?? "") : apptHours,
  });
  const [draft, setDraft] = useState<Draft>(() => fromValue(p.value));
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(fromValue(p.value));
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const cents = fieldToCents(draft.amount);
  const split = draft.mode === "split";
  const later = draft.mode === "later";
  const bad = split
    ? cents === null || cents <= 0 || cents >= totalCents
    : later
      ? !draft.linkDate || !draft.linkTime
      : false;
  const rest = split && cents !== null ? Math.max(0, totalCents - cents) : null;
  // "Já recebi" só existe em tudo agora e no sinal; agendar um dia é sempre link
  const paid = !later && (draft.via === "paid" || !p.canLink);

  function pickMode(mode: Draft["mode"]) {
    const next: Partial<Draft> = { mode };
    if (mode === "later") {
      const day = lateDays.find((d) => d.day === p.apptDate) ?? lateDays[0];
      if (!draft.linkDate || !lateDays.some((d) => d.day === draft.linkDate))
        Object.assign(next, { linkDate: day?.day ?? "", linkTime: day?.hours[0] ?? "" });
    }
    set(next);
  }

  function save() {
    const via: PackageSalePlan["via"] = later ? "link" : paid ? "paid" : "link";
    const rest = split && p.canLink && draft.restDate && draft.restTime;
    p.onSave({
      templateId: p.value.templateId,
      mode: draft.mode,
      via,
      method: via === "paid" ? draft.method : null,
      priceCents: totalCents,
      depositCents: split ? cents : null,
      linkDate: later ? draft.linkDate : null,
      linkTime: later ? draft.linkTime : null,
      restDate: rest ? draft.restDate : null,
      restTime: rest ? draft.restTime : null,
    });
    p.onOpenChange(false);
  }

  const preview = {
    ...p.value,
    mode: draft.mode,
    via: later ? ("link" as const) : paid ? ("paid" as const) : ("link" as const),
    restDate: split && p.canLink && draft.restDate ? draft.restDate : null,
  };
  const modes = p.canLink ? MODES : MODES.filter(([m]) => m !== "later");

  return (
    <OptionSheet
      open={open}
      onOpenChange={p.onOpenChange}
      title="Pagamento do pacote"
      description={`Total ${formatBRL(totalCents)}${split ? ` · sugestão ${p.depositPct}%` : ""}`}
      footer={
        <Botao
          type="button"
          disabled={bad}
          onClick={save}
          className="btn-tint min-h-13 w-full rounded-full font-bold disabled:opacity-50"
        >
          Pronto
        </Botao>
      }
    >
      <Seg
        label="Quando cobrar"
        options={modes}
        value={draft.mode}
        onPick={pickMode}
        cols={modes.length === 3 ? "grid-cols-3" : "grid-cols-2"}
      />

      {!p.canLink && !payoutPending ? (
        <p className="pt-3 text-sm font-semibold text-muted">
          {p.noPhone
            ? "O cliente não tem WhatsApp."
            : p.optedOut
              ? "Pediu para não receber mensagens. Nada vai no WhatsApp: combine o pagamento por onde vocês conversam."
              : "Para mandar link, conecte o Mercado Pago em Pagamentos."}
        </p>
      ) : null}

      {!later && p.canLink ? (
        <div className="pt-3">
          <Seg
            label={split ? "Como entra o sinal" : "Como entra o pagamento"}
            options={[
              ["link", "Mandar link"],
              ["paid", "Já recebi"],
            ]}
            value={draft.via}
            onPick={(via) => set({ via })}
            cols="grid-cols-2"
          />
        </div>
      ) : null}

      {split ? (
        <>
          <label className="relative mx-auto mt-4 block w-52">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted">
              R$
            </span>
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label="Valor do sinal"
              aria-invalid={bad || undefined}
              value={draft.amount}
              placeholder="0,00"
              onChange={(e) => set({ amount: maskMoney(e.target.value) })}
              className="min-h-15 w-full rounded-2xl border border-line bg-surface pl-12 pr-4 text-center text-3xl font-bold tabular-nums text-primary-text"
            />
          </label>
          {bad ? (
            <p role="alert" className="pt-1 text-center text-sm font-semibold text-fail">
              O sinal precisa ser menor que o total do pacote.
            </p>
          ) : null}
          <div className="flex justify-center gap-2 pt-3" role="group" aria-label="Atalhos do sinal">
            {[...new Set([...PCTS, p.depositPct])]
              .sort((a, b) => a - b)
              .map((pct) => ({ pct, v: centsToField(suggestedDeposit(totalCents, pct)) }))
              .map(({ pct, v }) => (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={draft.amount === v}
                  onClick={() => set({ amount: v })}
                  className={chip}
                >
                  {pct}%
                </button>
              ))}
          </div>
          {!bad && rest !== null && cents !== null ? (
            <div className="grid grid-cols-2 gap-2 pt-4">
              <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
                Sinal
                <b className="block text-lg tabular-nums text-fg">{formatBRL(cents)}</b>
                {paid ? "recebido agora" : "link agora"}
              </p>
              <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
                Restante
                <b className="block text-lg tabular-nums text-fg">{formatBRL(rest)}</b>
                {p.canLink && draft.restDate ? "link agendado" : "a receber"}
              </p>
            </div>
          ) : null}
          {p.canLink ? (
            <WhenPicker
              label="Quando mandar o link do restante?"
              days={restDays}
              shortcuts={[
                { label: "Dia do atendimento", date: p.apptDate },
                { label: "Em 7 dias", date: addDays(p.today, 7) },
              ]}
              date={draft.restDate}
              time={draft.restTime}
              onChange={(restDate, restTime) => set({ restDate, restTime })}
              allowNone
            />
          ) : null}
        </>
      ) : (
        <p className="mx-auto mt-4 w-fit rounded-2xl border border-line bg-surface px-6 py-3 text-3xl font-bold tabular-nums text-primary-text">
          {formatBRL(totalCents)}
        </p>
      )}

      {later ? (
        <WhenPicker
          label={`Quando mandar o link de ${formatBRL(totalCents)}?`}
          days={lateDays}
          shortcuts={[
            { label: "Amanhã", date: addDays(p.today, 1) },
            { label: "Dia do atendimento", date: p.apptDate },
          ]}
          date={draft.linkDate}
          time={draft.linkTime}
          onChange={(linkDate, linkTime) => set({ linkDate, linkTime })}
        />
      ) : null}

      {paid ? (
        <div className="grid gap-1 pt-4">
          <p className="text-xs font-bold text-muted">Forma</p>
          <div className="flex gap-2" role="group" aria-label="Forma de pagamento">
            {PAYMENT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={draft.method === m}
                onClick={() => set({ method: m })}
                className={`${chip} flex-1`}
              >
                {METHOD_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {payoutPending ? (
        <div className="grid justify-items-center gap-2 pt-4">
          <PayoutStatusLine status={payoutStatus} />
        </div>
      ) : planUsesLink(preview) && payout ? (
        <div className="grid justify-items-center gap-2 pt-4">
          <PayoutChip payout={payout} />
        </div>
      ) : null}

      <p className="mt-4 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
        {later ? (
          "Hoje o cliente recebe só a confirmação do horário e o aviso de que o link chega nesse dia. A sessão fica reservada."
        ) : paid && !split ? (
          "Pago na hora: o pacote já libera as sessões."
        ) : split ? (
          <>
            Caiu o sinal, o pacote <b className="text-fg">já libera as sessões</b>. O restante fica a receber no pacote.
          </>
        ) : (
          <>
            Fica <b className="text-fg">aguardando pagamento</b>. Pago, o pacote e o horário confirmam sozinhos.
          </>
        )}
      </p>
    </OptionSheet>
  );
}
