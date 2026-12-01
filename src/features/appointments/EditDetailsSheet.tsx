"use client";

import { useState, useTransition } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { LetterPicker } from "@/components/ui/LetterPicker";
import { formatBRL, toInstant } from "@/lib/dates";
import { timeOptions } from "@/lib/time-grid";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { editAppointmentDetailsAction, loadAppointmentDetails, loadBookingOptions } from "./actions";
import { DurationStepper } from "./DurationStepper";
import { endTime } from "./duration";
import { moneyLock, priceAfterEdit, raiseEffect, sameServices } from "./edit-details";
import { maskMoney } from "@/lib/money";
import type { ClientOption, ServiceOption } from "./options";
import { NotifyAsk } from "./NotifyAsk";
import { showRescheduleNotice } from "./reschedule-notice";
import { ExtraFields } from "./ExtraFields";
import { parseDiscount, parseExtraCents, type DiscountKind } from "./pricing";
import { warnSync } from "./sync-warning";

type Details = Extract<Awaited<ReturnType<typeof loadAppointmentDetails>>, { ok: true }>["data"];

/** 5000 → "50,00" (o formato que os campos de valor aceitam). */
const field = "w-full rounded-2xl border border-line bg-surface px-4 text-base font-semibold";
const section = "grid gap-2 rounded-2xl border border-line bg-surface p-3";
const heading = "text-xs font-bold uppercase tracking-wide text-muted";
/** Dia e horário na mesma linha: altura fixa (o select do iOS ignora min-height). */
const pair = "h-13 w-full min-w-0 rounded-2xl border border-line bg-surface px-3 py-3 text-base font-semibold";
/** O horário ainda vai acontecer (só então há o que avisar à cliente). */
const isFuture = (date: string, time: string) => toInstant(date, time).getTime() > Date.now();

/**
 * Folha "Editar" do card (30/11): cliente, serviços, dia e horário (01/12), duração, desconto, valor adicional e
 * observação, sem sair da agenda. Ao salvar uma mudança que a cliente vê, pergunta se avisa (nada marcado).
 * Valores travam quando já entraram no caixa (concluído, pago) e o desconto trava com pacote.
 */
export function EditDetailsSheet({
  id,
  clientName,
  date,
  start,
  nested,
  triggerClassName,
}: {
  id: string;
  clientName: string;
  /** Dia (AAAA-MM-DD) e início (HH:MM) atuais, para começar preenchido e mostrar o término. */
  date: string;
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
  const [clientId, setClientId] = useState("");
  const [day, setDay] = useState(date);
  const [time, setTime] = useState(start);
  /** Mudou algo que a cliente vê: antes de salvar, pergunta se avisa no WhatsApp (nada marcado) */
  const [askNotify, setAskNotify] = useState(false);
  /** Serviços escolhidos; `key` mantém cada seletor no lugar ao tirar um do meio. */
  const [rows, setRows] = useState<{ key: number; id: string }[]>([]);
  const [opts, setOpts] = useState<{ clients: ClientOption[]; services: ServiceOption[] } | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  function fill(d: Details) {
    setData(d);
    setDuration(d.durationMin);
    setKind(d.discount?.kind ?? "");
    setDiscountRaw(
      d.discount ? (d.discount.kind === "pct" ? String(d.discount.value) : maskMoney(String(d.discount.value))) : "",
    );
    setExtraLabel(d.extraLabel ?? "");
    setExtraRaw(d.extraCents ? maskMoney(String(d.extraCents)) : "");
    setNotes(d.notes ?? "");
    setClientId(d.clientId);
    setRows(d.currentServices.map((x, i) => ({ key: i, id: x.id })));
  }

  function load() {
    setLoadError(null);
    void Promise.all([loadAppointmentDetails(id), loadBookingOptions()])
      .catch(() => null)
      .then((both) => {
        const [r, o] = both ?? [null, null];
        if (r?.ok && o?.ok) {
          setOpts({ clients: o.data.clients, services: o.data.services });
          fill(r.data);
        } else {
          const bad = r && !r.ok ? r : o && !o.ok ? o : null;
          setLoadError(bad ? bad.code : "NETWORK");
        }
      });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    setError(null);
    // Sempre do banco: o valor pode ter mudado por outra folha (pagamento, remarcar)
    setAskNotify(false);
    if (next) {
      setData(null);
      setDay(date);
      setTime(start);
      load();
    }
  }

  // Seletores: cliente e serviços do cadastro (+ o que já está no agendamento, mesmo pausado ou excluído da lista)
  const clientOptions =
    opts && data && !opts.clients.some((c) => c.id === data.clientId)
      ? [...opts.clients, { id: data.clientId, label: data.clientName }]
      : (opts?.clients ?? []);
  const serviceOptions: ServiceOption[] =
    opts && data
      ? [
          ...opts.services,
          ...data.currentServices
            .filter((x) => !opts.services.some((o) => o.id === x.id))
            .map((x) => ({
              id: x.id,
              label: x.name,
              hint: formatBRL(x.priceCents),
              priceCents: x.priceCents,
              durationMin: x.durationMin,
            })),
        ]
      : [];
  const chosenIds = [...new Set(rows.map((r) => r.id).filter(Boolean))];
  const currentIds = data ? data.currentServices.map((x) => x.id) : [];
  const servicesChanged = !!data && chosenIds.length > 0 && !sameServices(chosenIds, currentIds);
  const clientChanged = !!data && !!clientId && clientId !== data.clientId;
  const picked = chosenIds.map((cid) => serviceOptions.find((o) => o.id === cid));
  const newSubtotal = servicesChanged && picked.every(Boolean) ? picked.reduce((c, x) => c + x!.priceCents, 0) : null;
  const newCatalogMin = newSubtotal !== null ? picked.reduce((c, x) => c + x!.durationMin, 0) : null;
  const catalogMin = newCatalogMin ?? data?.catalogMin ?? null;
  /** Trocou os serviços: a duração segue a soma do catálogo dos novos (dá para ajustar de novo depois). */
  function setServiceRows(next: { key: number; id: string }[]) {
    setRows(next);
    const ids = [...new Set(next.map((r) => r.id).filter(Boolean))];
    const opt = ids.map((x) => serviceOptions.find((o) => o.id === x));
    if (ids.length && opt.every(Boolean) && !sameServices(ids, currentIds))
      setDuration(opt.reduce((c, x) => c + x!.durationMin, 0));
    else if (data && sameServices(ids, currentIds)) setDuration(data.durationMin);
  }
  const discount = kind ? parseDiscount(kind, discountRaw) : null;
  const badDiscount = discount === "invalid";
  const extraCents = parseExtraCents(extraRaw) ?? 0;
  const next = data
    ? priceAfterEdit(
        { priceCents: data.priceCents, discountCents: data.discountCents, extraCents: data.extraCents },
        { discount: badDiscount ? null : discount, extraCents },
        data.packaged,
        newSubtotal,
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
  // Concluído ou pago: o valor só sobe (01/12); o aviso diz para onde vai a diferença
  const settled = !!data && (data.status === "done" || data.paid);
  const effect =
    data && next
      ? raiseEffect({
          status: data.status,
          paidAt: data.paid ? new Date(0) : null,
          oldPriceCents: data.priceCents,
          newPriceCents: next.priceCents,
        })
      : null;
  const diffCents = data && next ? Math.max(next.priceCents - Math.max(data.paidCents, data.priceCents), 0) : 0;
  const subtotalNow = newSubtotal ?? data?.subtotalCents ?? 0;
  const changedTotal = !!data && !!next && next.priceCents !== data.priceCents;
  const moved = day !== date || time !== start;
  const chosenClient = clientOptions.find((c) => c.id === clientId) as ClientOption | undefined;
  const who = (chosenClient?.label ?? clientName).trim().split(/\s+/)[0] || "a cliente";
  // Pergunta só quando há o que avisar: mudou o que a cliente vê, ela tem WhatsApp e o horário ainda vai acontecer
  const visibleChange =
    !!data && (moved || clientChanged || servicesChanged || changedTotal || duration !== data.durationMin);
  const canTell = visibleChange && !chosenClient?.noPhone && isFuture(day, time);
  const sendsReschedule = moved && !clientChanged;

  function submit(notifyClient = false) {
    if (!data) return;
    setError(null);
    setAskNotify(false);
    startTransition(async () => {
      const res = await editAppointmentDetailsAction({
        id,
        durationMin: duration,
        discountKind: kind || null,
        discountRaw: kind ? discountRaw : "",
        extraRaw,
        extraLabel,
        notes,
        ...(clientChanged ? { clientId } : {}),
        ...(servicesChanged ? { serviceIds: chosenIds } : {}),
        ...(moved ? { date: day, time } : {}),
        notify: notifyClient && canTell,
      }).catch(() => null);
      if (!res?.ok) {
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      if (res.data.sync) warnSync(res.data.sync);
      // Subiu o valor de um atendimento acertado: diz para onde foi a diferença no mesmo aviso
      const raised = res.data.raised;
      const money =
        raised && raised.cents > 0
          ? raised.effect === "receive"
            ? `+ ${formatBRL(raised.cents)} entrou no caixa.`
            : `Saiu de Pago: falta receber ${formatBRL(raised.cents)}.`
          : "";
      const plus = (text: string) => (money ? `${money} ${text}` : text);
      if (res.data.notice) {
        notify.success("Agendamento atualizado", money || undefined);
        showRescheduleNotice(res.data.notice, who);
      } else if (!notifyClient || !canTell) notify.success("Agendamento atualizado", plus(`${who} não recebe mensagem por isso.`));
      else if (res.data.message === "sent")
        notify.success("Agendamento atualizado", plus(`${who} recebeu o resumo no WhatsApp.`));
      else if (res.data.message === "failed")
        notify.warning(
          "Atualizado, mas a mensagem não saiu",
          plus(`Avise ${who} pelo WhatsApp. Confira a conexão em Ajustes.`),
        );
      else
        notify.success(
          "Agendamento atualizado",
          plus(`Mensagem não enviada: ${who} não pode receber agora (sem WhatsApp, SAIR ou horário que já passou).`),
        );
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
              Cliente, serviços, dia e horário, duração, valores e observação. Ao salvar, você escolhe se avisa a cliente.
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
                  if (canTell) return setAskNotify(true);
                  submit();
                }}
                className="grid gap-3"
              >
                <div className={section}>
                  {data.clientLocked ? <span className={heading}>Cliente</span> : null}
                  {data.clientLocked ? (
                    <p className="flex items-start gap-2 text-sm font-semibold">
                      <Icon name="lock" size={18} />
                      <span>
                        <b>{data.clientName}</b>
                        <span className="block text-muted">
                          {data.packaged
                            ? "Agendado pelo pacote: a cliente fica como está."
                            : "Já tem pagamento registrado. Desfaça o pagamento antes de trocar a cliente."}
                        </span>
                      </span>
                    </p>
                  ) : (
                    <LetterPicker
                      name={`edit-cliente-${id}`}
                      label="Cliente"
                      placeholder="Escolher cliente"
                      options={clientOptions}
                      defaultId={data.clientId}
                      onChange={setClientId}
                    />
                  )}
                  {clientChanged ? (
                    <p className="text-xs font-semibold text-muted">
                      O agendamento volta a aguardar confirmação e o lembrete da nova cliente sai no horário normal.
                      Ao salvar, você escolhe se avisa a nova cliente.
                    </p>
                  ) : null}
                </div>

                <div className={section}>
                  {data.servicesLocked ? <span className={heading}>Serviços</span> : null}
                  {data.servicesLocked ? (
                    <p className="flex items-start gap-2 text-sm font-semibold">
                      <Icon name="lock" size={18} />
                      <span>
                        <b>{data.currentServices.map((x) => x.name).join(" + ")}</b>
                        <span className="block text-muted">Agendado pelo pacote: o serviço fica como está.</span>
                      </span>
                    </p>
                  ) : (
                    <>
                      {rows.map((r, i) => (
                        <LetterPicker
                          key={r.key}
                          name={`edit-servico-${id}-${r.key}`}
                          label={rows.length > 1 ? `Serviço ${i + 1}` : "Serviço"}
                          placeholder="Escolher serviço"
                          options={serviceOptions}
                          defaultId={r.id}
                          onChange={(sid) => setServiceRows(rows.map((x) => (x.key === r.key ? { ...x, id: sid } : x)))}
                          aside={
                            rows.length > 1 ? (
                              <button
                                type="button"
                                onClick={() => setServiceRows(rows.filter((x) => x.key !== r.key))}
                                className="min-h-11 px-2 text-sm font-bold text-primary-text"
                              >
                                Tirar
                              </button>
                            ) : undefined
                          }
                        />
                      ))}
                      {rows.length < 5 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setServiceRows([...rows, { key: Math.max(-1, ...rows.map((r) => r.key)) + 1, id: "" }])
                          }
                          className="btn-glass min-h-11 justify-self-start rounded-full px-4 text-sm font-bold"
                        >
                          <span aria-hidden="true">+ </span>Adicionar serviço
                        </button>
                      ) : null}
                      {servicesChanged ? (
                        <p className="text-xs font-semibold text-muted">
                          Vale o preço de hoje do cadastro. O desconto é refeito sobre os serviços novos.
                        </p>
                      ) : null}
                    </>
                  )}
                </div>

                {data.status !== "done" ? (
                  <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3">
                    <label className="grid min-w-0 gap-1 text-sm font-bold">
                      Dia
                      <input
                        type="date"
                        required
                        value={day}
                        onChange={(e) => e.target.value && setDay(e.target.value)}
                        aria-invalid={error === "SLOT_TAKEN" || undefined}
                        className={pair}
                      />
                    </label>
                    <label className="grid min-w-0 gap-1 text-sm font-bold">
                      Horário
                      <select
                        required
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        aria-invalid={error === "SLOT_TAKEN" || undefined}
                        className={pair}
                      >
                        {timeOptions({ include: start }).map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}

                <div className={section}>
                  <DurationStepper
                    minutes={duration}
                    changed={catalogMin != null && duration !== catalogMin}
                    onChange={(m) => setDuration(m ?? catalogMin ?? data.durationMin)}
                  />
                  <p className="text-sm font-semibold text-muted">
                    {time} às <b className="text-fg">{endTime(time, duration)}</b>
                    {duration !== data.durationMin ? " · só o término muda" : ""}
                  </p>
                </div>

                {settled ? (
                  <p className="flex items-start gap-2 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                    <Icon name="lock" size={18} />
                    <span>
                      {data.status === "done"
                        ? "Concluído: o valor não fica abaixo do que já entrou no caixa. O que você somar entra no caixa como recebido."
                        : "Marcado como pago: o valor não fica abaixo do que ela pagou. O que você somar fica a receber."}
                    </span>
                  </p>
                ) : null}
                <>
                  <fieldset className={section}>
                    <legend className={`${heading} float-left w-full pb-1`}>Desconto</legend>
                    {data.packaged ? (
                      <p className="text-sm font-semibold text-muted">
                        Agendado pelo pacote: o desconto não muda aqui.
                      </p>
                    ) : (
                      <>
                        <div
                          className="grid grid-cols-3 gap-1 rounded-2xl bg-soft p-1"
                          role="group"
                          aria-label="Tipo de desconto"
                        >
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
                              inputMode="numeric"
                              autoComplete="off"
                              value={discountRaw}
                              onChange={(e) =>
                                setDiscountRaw(kind === "brl" ? maskMoney(e.target.value) : e.target.value)
                              }
                              placeholder={kind === "pct" ? "10" : "15,00"}
                              aria-label={kind === "pct" ? "Desconto em porcentagem" : "Desconto em reais"}
                              aria-invalid={badDiscount || undefined}
                              className={`${field} min-h-13 text-center text-xl font-bold tabular-nums`}
                            />
                            {badDiscount ? (
                              <p role="alert" className="text-sm font-semibold text-fail">
                                {kind === "pct" ? "Use um número de 1 a 100." : "Use um valor em reais, como 15,50."}
                              </p>
                            ) : next.discountCents ? (
                              <p className="text-sm font-semibold text-muted">
                                Serviços {formatBRL(subtotalNow)} − {formatBRL(next.discountCents)}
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

                <div
                  className="flex items-end justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
                  aria-live="polite"
                >
                  <span className="grid text-sm font-semibold text-muted">
                    Total
                    {changedTotal ? <s className="text-xs">{formatBRL(data.priceCents)}</s> : null}
                    {data.paidCents > 0 ? (
                      <span className="text-xs">Já recebido {formatBRL(data.paidCents)}</span>
                    ) : null}
                    {effect && diffCents > 0 ? (
                      <span className="text-xs font-bold text-primary-text">
                        {effect === "receive"
                          ? `+ ${formatBRL(diffCents)} entra no caixa`
                          : `${formatBRL(diffCents)} a receber`}
                      </span>
                    ) : null}
                  </span>
                  <b className="text-2xl tabular-nums text-primary-text">{formatBRL(next.priceCents)}</b>
                </div>

                {error || lock ? (
                  <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                    {messageFor(error ?? lock ?? undefined)}
                  </p>
                ) : null}

                {askNotify && canTell ? (
                  <NotifyAsk
                    title={sendsReschedule ? `Avisar ${who} do novo horário?` : `Avisar ${who} do que mudou?`}
                    text={
                      sendsReschedule
                        ? "Ela recebe a mensagem no WhatsApp e confirma o horário novo."
                        : "Ela recebe no WhatsApp o resumo do agendamento atualizado."
                    }
                    yesLabel="Salvar e avisar"
                    noLabel="Salvar sem avisar"
                    busy={pending}
                    onYes={() => submit(true)}
                    onNo={() => submit(false)}
                    onBack={() => setAskNotify(false)}
                  />
                ) : (
                <button
                  type="submit"
                  disabled={pending || badDiscount || !!lock || (!!kind && !discountRaw) || rows.some((r) => !r.id)}
                  className="btn-tint mt-1 flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60"
                >
                  {pending ? <span className="spin" aria-hidden="true" /> : null}
                  {pending ? "Salvando…" : "Salvar"}
                </button>
                )}
              </form>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
