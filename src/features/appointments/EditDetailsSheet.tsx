"use client";

import { useState, useTransition } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { editAppointmentDetailsAction, loadAppointmentDetails } from "./actions";
import { DurationStepper } from "./DurationStepper";
import { endTime } from "./duration";
import { moneyLock, priceAfterEdit } from "./edit-details";
import { ExtraFields } from "./ExtraFields";
import { parseDiscount, parseExtraCents, type DiscountKind } from "./pricing";
import { warnSync } from "./sync-warning";

type Details = Extract<Awaited<ReturnType<typeof loadAppointmentDetails>>, { ok: true }>["data"];

/** 5000 → "50,00" (o formato que os campos de valor aceitam). */
const centsRaw = (c: number) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;
const field = "w-full rounded-2xl border border-line bg-surface px-4 text-base font-semibold";
const section = "grid gap-2 rounded-2xl border border-line bg-surface p-3";
const heading = "text-xs font-bold uppercase tracking-wide text-muted";

/**
 * Folha "Editar" do card (30/11): duração, desconto, valor adicional e observação, sem sair da agenda.
 * Não mexe no início nem no status e não manda mensagem para a cliente (isso é do Remarcar).
 * Valores travam quando já entraram no caixa (concluído, pago) e o desconto trava com pacote.
 */
export function EditDetailsSheet({
  id,
  clientName,
  start,
  nested,
  triggerClassName,
}: {
  id: string;
  clientName: string;
  /** Início (HH:MM), para mostrar o novo término. */
  start: string;
  nested: boolean;
  triggerClassName: string;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const first = clientName.split(/\s+/)[0];
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Details | null>(null);
  const [loadError, setLoadError] = useState<ErrorCode | null>(null);
  const [duration, setDuration] = useState(60);
  const [kind, setKind] = useState<DiscountKind | "">("");
  const [discountRaw, setDiscountRaw] = useState("");
  const [extraLabel, setExtraLabel] = useState("");
  const [extraRaw, setExtraRaw] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  function fill(d: Details) {
    setData(d);
    setDuration(d.durationMin);
    setKind(d.discount?.kind ?? "");
    setDiscountRaw(d.discount ? (d.discount.kind === "pct" ? String(d.discount.value) : centsRaw(d.discount.value)) : "");
    setExtraLabel(d.extraLabel ?? "");
    setExtraRaw(d.extraCents ? centsRaw(d.extraCents) : "");
    setNotes(d.notes ?? "");
  }

  function load() {
    setLoadError(null);
    void loadAppointmentDetails(id)
      .catch(() => null)
      .then((r) => {
        if (r?.ok) fill(r.data);
        else setLoadError(r && !r.ok ? r.code : "NETWORK");
      });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    setError(null);
    // Sempre do banco: o valor pode ter mudado por outra folha (pagamento, remarcar)
    if (next) {
      setData(null);
      load();
    }
  }

  const discount = kind ? parseDiscount(kind, discountRaw) : null;
  const badDiscount = discount === "invalid";
  const extraCents = parseExtraCents(extraRaw) ?? 0;
  const next = data
    ? priceAfterEdit(
        { priceCents: data.priceCents, discountCents: data.discountCents, extraCents: data.extraCents },
        { discount: badDiscount ? null : discount, extraCents },
        data.packaged,
      )
    : null;
  const lock =
    data && next
      ? moneyLock({
          status: data.status,
          oldPriceCents: data.priceCents,
          newPriceCents: next.priceCents,
          paidAt: data.paid ? new Date(0) : null,
          paidCents: data.paidCents,
        })
      : null;
  // Concluído ou pago: os campos de valor nem abrem (o aviso explica o porquê)
  const moneyFrozen = !!data && (data.status === "done" || data.paid);
  const changedTotal = !!data && !!next && next.priceCents !== data.priceCents;

  function submit() {
    if (!data) return;
    setError(null);
    startTransition(async () => {
      const res = await editAppointmentDetailsAction({
        id,
        durationMin: duration,
        discountKind: kind || null,
        discountRaw: kind ? discountRaw : "",
        extraRaw,
        extraLabel,
        notes,
      }).catch(() => null);
      if (!res?.ok) {
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      if (res.data.sync) warnSync(res.data.sync);
      notify.success("Agendamento atualizado", `${first} não recebe mensagem por isso.`);
      setOpen(false);
    });
  }

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Trigger className={triggerClassName}>
        <Icon name="pencil" size={18} />
        Editar
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">Editar {first}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              Duração, valores e observação. {first} não recebe mensagem; para mudar dia ou horário, use Remarcar.
            </Drawer.Description>

            {loadError ? (
              <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-sm font-semibold text-fail">
                {messageFor(loadError)}
                <button type="button" onClick={load} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  Tentar de novo
                </button>
              </div>
            ) : !data || !next ? (
              <div className="grid gap-3" aria-busy="true" aria-label="Carregando o agendamento">
                <div className="skel h-24 rounded-2xl" />
                <div className="skel h-28 rounded-2xl" />
                <div className="skel h-28 rounded-2xl" />
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
                className="grid gap-3"
              >
                <div className={section}>
                  <DurationStepper
                    minutes={duration}
                    changed={data.catalogMin != null && duration !== data.catalogMin}
                    onChange={(m) => setDuration(m ?? data.catalogMin ?? data.durationMin)}
                  />
                  <p className="text-sm font-semibold text-muted">
                    {start} às <b className="text-fg">{endTime(start, duration)}</b>
                    {duration !== data.durationMin ? " · só o término muda" : ""}
                  </p>
                </div>

                {moneyFrozen ? (
                  <p className="flex items-start gap-2 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                    <Icon name="lock" size={18} />
                    <span>
                      {data.status === "done"
                        ? "Concluído: o valor já entrou no caixa e fica como está."
                        : "Marcado como pago: para mudar o valor, desmarque o pagamento no selo verde antes."}
                    </span>
                  </p>
                ) : (
                  <>
                    <fieldset className={section}>
                      <legend className={`${heading} float-left w-full pb-1`}>Desconto</legend>
                      {data.packaged ? (
                        <p className="text-sm font-semibold text-muted">
                          Agendado pelo pacote: o desconto não muda aqui.
                        </p>
                      ) : (
                        <>
                          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-soft p-1" role="group" aria-label="Tipo de desconto">
                            {(
                              [
                                ["", "Sem"],
                                ["pct", "Em %"],
                                ["brl", "Em R$"],
                              ] as const
                            ).map(([k, label]) => (
                              <button
                                key={label}
                                type="button"
                                aria-pressed={kind === k}
                                onClick={() => {
                                  setKind(k);
                                  setDiscountRaw("");
                                }}
                                className="min-h-11 rounded-xl text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          {kind ? (
                            <>
                              <input
                                inputMode={kind === "pct" ? "numeric" : "decimal"}
                                autoComplete="off"
                                value={discountRaw}
                                onChange={(e) => setDiscountRaw(e.target.value)}
                                placeholder={kind === "pct" ? "10" : "15,00"}
                                aria-label={kind === "pct" ? "Desconto em porcentagem" : "Desconto em reais"}
                                aria-invalid={badDiscount || undefined}
                                className={`${field} min-h-13 text-center text-xl font-bold tabular-nums`}
                              />
                              {badDiscount ? (
                                <p role="alert" className="text-sm font-semibold text-fail">
                                  {kind === "pct" ? "Use um número de 1 a 100." : "Use um valor em reais, como 15 ou 15,50."}
                                </p>
                              ) : next.discountCents ? (
                                <p className="text-sm font-semibold text-muted">
                                  Serviços {formatBRL(data.subtotalCents)} − {formatBRL(next.discountCents)}
                                </p>
                              ) : null}
                            </>
                          ) : null}
                          {data.promotion ? (
                            <p className="text-xs font-semibold text-muted">
                              Veio de uma promoção. Mudar o desconto tira a promoção e devolve a vaga dela.
                            </p>
                          ) : null}
                        </>
                      )}
                    </fieldset>

                    <div className={section}>
                      <span className={heading}>Valor adicional</span>
                      <ExtraFields label={extraLabel} raw={extraRaw} onLabel={setExtraLabel} onRaw={setExtraRaw} />
                      {extraRaw ? (
                        <button
                          type="button"
                          onClick={() => {
                            setExtraRaw("");
                            setExtraLabel("");
                          }}
                          className="min-h-11 justify-self-start text-sm font-bold text-primary-text"
                        >
                          Tirar valor adicional
                        </button>
                      ) : null}
                    </div>
                  </>
                )}

                <label className={`${section} text-sm font-bold`}>
                  <span className={heading}>Observação</span>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value.slice(0, 300))}
                    maxLength={300}
                    rows={2}
                    placeholder="Ex.: desconto de aniversário"
                    className={`${field} min-h-13 resize-none py-3`}
                  />
                </label>

                <div className="flex items-end justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3" aria-live="polite">
                  <span className="grid text-sm font-semibold text-muted">
                    Total
                    {changedTotal ? <s className="text-xs">{formatBRL(data.priceCents)}</s> : null}
                    {data.paidCents > 0 ? <span className="text-xs">Já recebido {formatBRL(data.paidCents)}</span> : null}
                  </span>
                  <b className="text-2xl tabular-nums text-primary-text">{formatBRL(next.priceCents)}</b>
                </div>

                {error || lock ? (
                  <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                    {messageFor(error ?? lock ?? undefined)}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={pending || badDiscount || !!lock || (!!kind && !discountRaw)}
                  className="btn-tint mt-1 flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
                >
                  {pending ? <span className="spin" aria-hidden="true" /> : null}
                  {pending ? "Salvando…" : "Salvar"}
                </button>
              </form>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
