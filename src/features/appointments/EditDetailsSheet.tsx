"use client";

import { useState, useTransition } from "react";
import { CampoDia } from "@/components/ui/CampoDia";
import { CampoHora } from "@/components/ui/CampoHora";
import { Botao } from "@/components/ui/Botao";
import { Drawer } from "@/components/ui/Gaveta";
import { Gatilho } from "@/components/ui/Gatilho";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { Duracao, Quantidade } from "@/components/ui/Quantidade";
import { useGlass } from "@/features/glass/useGlass";
import { LetterPicker } from "@/components/ui/LetterPicker";
import { formatBRL, formatShortDate, toInstant } from "@/lib/dates";
import { timeOptions } from "@/lib/time-grid";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { editAppointmentDetailsAction, loadAppointmentDetails, loadBookingOptions } from "./actions";
import { notifyLinkCleared } from "@/features/payments/link-cleared";
import { formatDuration } from "@/features/services/catalog";
import { DURATION_MAX, DURATION_MIN, endTime, stepDuration } from "./duration";
import { lowerCredit, priceAfterEdit, raiseEffect, sameServices } from "./edit-details";
import { maskMoney } from "@/lib/money";
import type { ClientOption, ServiceOption } from "./options";
import { NotifyAsk } from "./NotifyAsk";
import { ReservedAsk } from "./ReservedAsk";
import { showRescheduleNotice } from "./reschedule-notice";
import { ExtraFields } from "./ExtraFields";
import { parseDiscount, parseExtraCents, type DiscountKind } from "./pricing";
import { warnSync } from "./sync-warning";
import { Aba, Abas } from "@/components/ui/Abas";

type Details = Extract<Awaited<ReturnType<typeof loadAppointmentDetails>>, { ok: true }>["data"];

/** 5000 → "50,00" (o formato que os campos de valor aceitam). */
const field = "w-full rounded-2xl border border-line bg-surface px-4 text-base font-semibold";
/** O horário ainda vai acontecer (só então há o que avisar à cliente). */
const isFuture = (date: string, time: string) => toInstant(date, time).getTime() > Date.now();

/**
 * Folha "Editar" do card (30/11): cliente, serviços, dia e horário (01/12), duração, desconto, valor adicional e
 * observação, sem sair da agenda. Ao salvar uma mudança que a cliente vê, pergunta se avisa (nada marcado).
 * Lista agrupada (prancha 01/12). Nada trava por pagamento: baixar abaixo do pago (ou trocar a cliente) vira
 * crédito da cliente, com "Deixar como crédito"/"Devolver agora". Pacote trava cliente, serviço e desconto.
 */
export function EditDetailsSheet({
  id,
  clientName,
  date,
  start,
  nested,
  triggerClassName,
  onSaved,
  onOpenChange: tellOpen,
}: {
  id: string;
  clientName: string;
  /** Dia (AAAA-MM-DD) e início (HH:MM) atuais, para começar preenchido e mostrar o término. */
  date: string;
  start: string;
  nested: boolean;
  triggerClassName: string;
  /** Chamado quando salva */
  onSaved?: () => void;
  /** Chamado em toda abertura e fechamento, salvar incluso */
  onOpenChange?: (open: boolean) => void;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const first = clientName.split(/\s+/)[0];
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    tellOpen?.(next);
  };
  const glass = useGlass();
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
  /** Linha de Desconto ou Valor adicional aberta (uma por vez, como lista do iOS) */
  const [openRow, setOpenRow] = useState<"discount" | "extra" | null>(null);
  /** Baixou o valor de um pago: "Devolver agora" em vez de deixar como crédito */
  const [refundNow, setRefundNow] = useState(false);
  const [pending, startTransition] = useTransition();
  /** Reserva que prende o horário pedido; `notifyClient` = a escolha de avisar sobre a edição, repetida ao salvar de novo. */
  const [reserved, setReserved] = useState<{ id: string; notifyClient: boolean } | null>(null);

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
    setOpenRow(null);
    setRefundNow(false);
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
  // Baixou abaixo do que ela pagou (ou trocou a cliente de um pago): a sobra vira crédito, nada trava (01/12)
  const creditCents =
    data && next ? (clientChanged ? data.paidCents : lowerCredit({ paidCents: data.paidCents, newPriceCents: next.priceCents })) : 0;
  const effect =
    data && next
      ? raiseEffect({
          status: data.status,
          paidAt: data.paid ? new Date(0) : null,
          oldPriceCents: data.priceCents,
          newPriceCents: next.priceCents,
        })
      : null;
  const diffCents = data && next && !clientChanged ? Math.max(next.priceCents - Math.max(data.paidCents, data.priceCents), 0) : 0;
  const subtotalNow = newSubtotal ?? data?.subtotalCents ?? 0;
  const changedTotal = !!data && !!next && next.priceCents !== data.priceCents;
  const moved = day !== date || time !== start;
  const chosenClient = clientOptions.find((c) => c.id === clientId) as ClientOption | undefined;
  const who = (chosenClient?.label ?? clientName).trim().split(/\s+/)[0] || "o cliente";
  // Pergunta só quando há o que avisar: mudou o que a cliente vê, ela tem WhatsApp e o horário ainda vai acontecer
  const visibleChange =
    !!data && (moved || clientChanged || servicesChanged || changedTotal || duration !== data.durationMin);
  const canTell = visibleChange && !chosenClient?.noPhone && isFuture(day, time);
  const sendsReschedule = moved && !clientChanged;
  /** Dona do crédito: a cliente antiga, se trocou */
  const creditOwner = clientChanged && data ? data.clientName.trim().split(/\s+/)[0] || "o cliente" : who;

  function submit(notifyClient = false, replace?: { reservedId: string; notifyClient: boolean }) {
    if (!data) return;
    setError(null);
    setAskNotify(false);
    setReserved(null);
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
        refundNow: creditCents > 0 && refundNow,
        replace,
      }).catch(() => null);
      if (!res?.ok) {
        // Horário (ou duração maior) preso só por uma reserva: pergunta e repete com `replace`
        if (res && res.code === "SLOT_RESERVED" && res.reservedId) {
          setReserved({ id: res.reservedId, notifyClient });
          return;
        }
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      if (res.data.sync) warnSync(res.data.sync);
      if (res.data.linkCleared) notifyLinkCleared();
      // Subiu o valor de um atendimento acertado: diz para onde foi a diferença no mesmo aviso
      const raised = res.data.raised;
      const money =
        raised && raised.cents > 0
          ? raised.effect === "receive"
            ? `+ ${formatBRL(raised.cents)} entrou no caixa.`
            : `Saiu de Pago: falta receber ${formatBRL(raised.cents)}.`
          : "";
      // Baixou o valor de um pago (ou trocou a cliente): a sobra virou crédito ou já foi devolvida
      const credited = res.data.credited;
      const credit = credited
        ? credited.refunded
          ? `${formatBRL(credited.cents)} devolvidos a ${creditOwner}.`
          : `${formatBRL(credited.cents)} viraram crédito de ${creditOwner}.`
        : "";
      const lead = [money, credit].filter(Boolean).join(" ");
      const plus = (text: string) => (lead ? `${lead} ${text}` : text);
      if (res.data.notice) {
        notify.success("Agendamento atualizado", lead || undefined);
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
      onSaved?.();
    });
  }

  const discountSummary =
    data?.packaged
      ? "Pelo pacote"
      : badDiscount
        ? "Confira o valor"
        : next?.discountCents
          ? `${kind === "pct" ? `${discountRaw}% · ` : ""}− ${formatBRL(next.discountCents)}`
          : "Sem desconto";
  const extraSummary = extraCents > 0 ? `${extraLabel.trim() ? `${extraLabel.trim()} · ` : ""}+ ${formatBRL(extraCents)}` : "Nenhum";
  const payment = !data
    ? null
    : clientChanged && data.paidCents > 0
      ? { tone: "muted", text: `A receber do novo cliente` }
      : data.paid
        ? { tone: "ok", text: `Pago · ${formatBRL(Math.min(data.paidCents, next?.priceCents ?? data.paidCents))}` }
        : data.paidCents > 0
          ? { tone: "fg", text: `Sinal ${formatBRL(data.paidCents)}` }
          : { tone: "muted", text: data.status === "done" ? "Recebido ao concluir" : "A receber" };

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Gatilho className={triggerClassName}>
        <Icon name="pencil" size={18} />
        Editar
      </Gatilho>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <ReservedAsk
            nested
            reservedId={reserved?.id ?? ""}
            open={!!reserved}
            onKeep={() => setReserved(null)}
            onReplace={(replaceNotify) =>
              reserved && submit(reserved.notifyClient, { reservedId: reserved.id, notifyClient: replaceNotify })
            }
          />
          <header className="px-5 pb-3 md:px-0">
            <Drawer.Title className="text-xl font-bold">Editar {first}</Drawer.Title>
            <Drawer.Description className="text-[15px] font-semibold text-muted">
              {data
                ? `${data.currentServices.map((x) => x.name).join(" + ")} · ${formatShortDate(date)} · ${start}–${endTime(start, data.durationMin)}`
                : "Carregando o agendamento…"}
            </Drawer.Description>
          </header>

          {loadError ? (
            <div className={SHEET_SCROLL}>
              <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-sm font-semibold text-fail">
                {messageFor(loadError)}
                <Botao type="button" onClick={load} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                  Tentar de novo
                </Botao>
              </div>
            </div>
          ) : !data || !next ? (
            <div className={SHEET_SCROLL}>
              <div className="grid gap-4" aria-busy="true" aria-label="Carregando o agendamento">
                <div className="skel h-28 rounded-2xl" />
                <div className="skel h-28 rounded-2xl" />
                <div className="skel h-40 rounded-2xl" />
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (canTell) return setAskNotify(true);
                submit();
              }}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className={`${SHEET_SCROLL} grid content-start gap-5 !pb-4`}>
                <Group title="Quem e o quê">
                  {data.clientLocked ? (
                    <Locked
                      label="Cliente"
                      value={data.clientName}
                      why={data.packaged ? "Agendado pelo pacote: o cliente fica." : "Atendimento concluído: o cliente fica."}
                    />
                  ) : (
                    <LetterPicker
                      row
                      name={`edit-cliente-${id}`}
                      label="Cliente"
                      placeholder="Escolher cliente"
                      options={clientOptions}
                      defaultId={data.clientId}
                      onChange={setClientId}
                    />
                  )}
                  {data.servicesLocked ? (
                    <Locked
                      label="Serviços"
                      value={data.currentServices.map((x) => x.name).join(" + ")}
                      why="Agendado pelo pacote: o serviço fica."
                    />
                  ) : (
                    <>
                      {rows.map((r, i) => (
                        <LetterPicker
                          row
                          key={r.key}
                          name={`edit-servico-${id}-${r.key}`}
                          label={rows.length > 1 ? `Serviço ${i + 1}` : "Serviço"}
                          placeholder="Escolher"
                          options={serviceOptions}
                          defaultId={r.id}
                          onChange={(sid) => setServiceRows(rows.map((x) => (x.key === r.key ? { ...x, id: sid } : x)))}
                          aside={
                            rows.length > 1 ? (
                              <button
                                type="button"
                                aria-label={`Tirar serviço ${i + 1}`}
                                onClick={() => setServiceRows(rows.filter((x) => x.key !== r.key))}
                                className="mr-2 grid size-11 shrink-0 place-items-center rounded-full text-xl font-bold text-fail"
                              >
                                −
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
                          className="flex min-h-14 w-full items-center px-4 text-left text-base font-bold text-primary-text"
                        >
                          + Adicionar serviço
                        </button>
                      ) : null}
                    </>
                  )}
                </Group>
                {clientChanged || servicesChanged ? (
                  <p className="-mt-3 px-2 text-sm font-semibold text-muted">
                    {clientChanged
                      ? "Volta a aguardar confirmação; o lembrete do novo cliente sai no horário normal."
                      : "Vale o preço de hoje do cadastro; o desconto é refeito sobre os serviços novos."}
                  </p>
                ) : null}

                <Group title="Quando">
                  {data.status !== "done" ? (
                    <div className={`flex min-h-14 items-center gap-3 px-4 ${glass ? "flex-wrap gap-y-0 py-1.5" : ""}`}>
                      <span className={`${glass ? "" : "w-24 "}shrink-0 text-base font-semibold text-muted`}>Dia</span>
                      <CampoDia
                        ariaLabel="Dia"
                        required
                        value={day}
                        onChange={(d) => d && setDay(d)}
                        invalid={error === "SLOT_TAKEN"}
                        className={`min-w-0 flex-1 bg-transparent text-base font-bold ${glass ? "min-h-11" : ""}`}
                      />
                      <CampoHora
                        ariaLabel="Horário"
                        required
                        value={time}
                        onChange={setTime}
                        opcoes={timeOptions({ include: start })}
                        aria-invalid={error === "SLOT_TAKEN" || undefined}
                        className="h-11 shrink-0 rounded-xl bg-soft px-2 text-base font-bold text-primary-text"
                      />
                    </div>
                  ) : null}
                  <div className="flex min-h-14 items-center gap-3 px-4" role="group" aria-label="Duração">
                    <span className={`${glass ? "" : "w-24 "}shrink-0 text-base font-semibold text-muted`}>Duração</span>
                    {glass ? (
                      <>
                        <span className="min-w-0 flex-1 whitespace-nowrap text-right text-sm font-semibold text-muted">até {endTime(time, duration)}</span>
                        <Quantidade
                          className="is-curta"
                          texto={formatDuration(duration)}
                          menos={{ label: "Diminuir 15 minutos", disabled: duration <= DURATION_MIN, onClick: () => setDuration(stepDuration(duration, -1)) }}
                          mais={{ label: "Aumentar 15 minutos", disabled: duration >= DURATION_MAX, onClick: () => setDuration(stepDuration(duration, 1)) }}
                        >
                          <Duracao minutes={duration} />
                        </Quantidade>
                      </>
                    ) : (
                      <>
                    <span className="min-w-0 flex-1 text-base font-bold tabular-nums">
                      {formatDuration(duration)}
                      <span className="text-sm font-semibold text-muted"> · até {endTime(time, duration)}</span>
                    </span>
                    <button
                      type="button"
                      aria-label="Diminuir 15 minutos"
                      disabled={duration <= DURATION_MIN}
                      onClick={() => setDuration(stepDuration(duration, -1))}
                      className="grid size-11 place-items-center rounded-full bg-soft text-xl font-bold text-primary-text disabled:opacity-40"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label="Aumentar 15 minutos"
                      disabled={duration >= DURATION_MAX}
                      onClick={() => setDuration(stepDuration(duration, 1))}
                      className="grid size-11 place-items-center rounded-full bg-soft text-xl font-bold text-primary-text disabled:opacity-40"
                    >
                      +
                    </button>
                      </>
                    )}
                  </div>
                  {catalogMin != null && duration !== catalogMin ? (
                    <button
                      type="button"
                      onClick={() => setDuration(catalogMin)}
                      className="flex min-h-12 w-full items-center px-4 text-left text-sm font-bold text-primary-text"
                    >
                      Voltar à duração do cadastro ({formatDuration(catalogMin)})
                    </button>
                  ) : null}
                </Group>

                <Group title="Valores">
                  <RowButton
                    label="Desconto"
                    value={discountSummary}
                    empty={!next.discountCents && !badDiscount}
                    open={openRow === "discount"}
                    disabled={data.packaged}
                    onClick={() => setOpenRow(openRow === "discount" ? null : "discount")}
                  />
                  {openRow === "discount" && !data.packaged ? (
                    <div className="grid gap-2 px-4 pb-4">
                      <Abas
                        papel="group"
                        label="Tipo de desconto"
                        value={kind}
                        antes="grid grid-cols-3 gap-1 rounded-2xl bg-soft p-1"
                        className="grid grid-cols-3"
                      >
                        {(
                          [
                            ["", "Sem"],
                            ["pct", "Em %"],
                            ["brl", "Em R$"],
                          ] as const
                        ).map(([k, label]) => (
                          <Aba
                            key={label}
                            on={kind === k}
                            aria-pressed={kind === k}
                            onClick={() => {
                              setKind(k);
                              setDiscountRaw("");
                            }}
                            antes="min-h-11 rounded-xl text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
                            className="text-sm"
                          >
                            {label}
                          </Aba>
                        ))}
                      </Abas>
                      {kind ? (
                        <input
                          inputMode="numeric"
                          autoComplete="off"
                          value={discountRaw}
                          onChange={(e) => setDiscountRaw(kind === "brl" ? maskMoney(e.target.value) : e.target.value)}
                          placeholder={kind === "pct" ? "10" : "15,00"}
                          aria-label={kind === "pct" ? "Desconto em porcentagem" : "Desconto em reais"}
                          aria-invalid={badDiscount || undefined}
                          className={`${field} min-h-13 text-center text-xl font-bold tabular-nums`}
                        />
                      ) : null}
                      {badDiscount ? (
                        <p role="alert" className="text-sm font-semibold text-fail">
                          {kind === "pct" ? "Use um número de 1 a 100." : "Use um valor em reais, como 15,50."}
                        </p>
                      ) : next.discountCents ? (
                        <p className="text-sm font-semibold text-muted">
                          Serviços {formatBRL(subtotalNow)} − {formatBRL(next.discountCents)}
                        </p>
                      ) : null}
                      {data.promotion ? (
                        <p className="text-sm font-semibold text-muted">
                          Veio de uma promoção. Mudar o desconto tira a promoção e devolve a vaga dela.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <RowButton
                    label="Adicional"
                    value={extraSummary}
                    empty={extraCents === 0}
                    open={openRow === "extra"}
                    onClick={() => setOpenRow(openRow === "extra" ? null : "extra")}
                  />
                  {openRow === "extra" ? (
                    <div className="grid gap-2 px-4 pb-4">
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
                  ) : null}
                  {payment ? (
                    <div className="flex min-h-14 items-center gap-3 px-4">
                      <span className="w-24 shrink-0 text-base font-semibold text-muted">Pagamento</span>
                      <span
                        className={`flex-1 text-base font-bold ${
                          payment.tone === "ok" ? "text-ok" : payment.tone === "muted" ? "text-muted" : ""
                        }`}
                      >
                        {payment.text}
                      </span>
                    </div>
                  ) : null}
                </Group>

                {creditCents > 0 ? (
                  <section
                    aria-label="Crédito do cliente"
                    className="grid gap-3 rounded-[20px] border border-ok/25 bg-ok-bg p-4 text-ok"
                  >
                    <p className="grid gap-1">
                      <b className="text-lg">
                        {formatBRL(creditCents)} {refundNow ? `voltam para ${creditOwner}` : `viram crédito de ${creditOwner}`}
                      </b>
                      <span className="text-sm font-semibold text-fg">
                        {clientChanged
                          ? `É o que ${creditOwner} já pagou por este horário. O novo cliente começa sem pagamento.`
                          : `Ela pagou ${formatBRL(data.paidCents)} e o atendimento ficou ${formatBRL(next.priceCents)}.`}{" "}
                        {refundNow
                          ? "Fica no histórico dele como devolvido."
                          : "Fica na ficha dele para usar no próximo agendamento ou devolver depois."}
                      </span>
                    </p>
                    <Abas
                      papel="group"
                      label="O que fazer com a diferença"
                      value={String(refundNow)}
                      antes="grid grid-cols-2 gap-1 rounded-2xl bg-surface/70 p-1"
                      className="grid grid-cols-2"
                    >
                      {(
                        [
                          [false, "Deixar como crédito"],
                          [true, "Devolver agora"],
                        ] as const
                      ).map(([v, label]) => (
                        <Aba
                          key={label}
                          on={refundNow === v}
                          aria-pressed={refundNow === v}
                          onClick={() => setRefundNow(v)}
                          antes="min-h-11 rounded-xl text-sm font-bold text-fg aria-pressed:bg-surface aria-pressed:text-ok aria-pressed:shadow-sm"
                          className="px-1 text-sm"
                        >
                          {label}
                        </Aba>
                      ))}
                    </Abas>
                  </section>
                ) : null}
                {effect && diffCents > 0 ? (
                  <p className="-mt-2 px-2 text-sm font-semibold text-muted">
                    {effect === "receive"
                      ? `Concluído: + ${formatBRL(diffCents)} entram no caixa como recebido.`
                      : `Sai de Pago: ${formatBRL(diffCents)} ficam a receber.`}
                  </p>
                ) : null}

                <Group title="Observação">
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value.slice(0, 300))}
                    maxLength={300}
                    rows={2}
                    aria-label="Observação"
                    placeholder="Ex.: trouxe o próprio produto"
                    className="min-h-14 w-full resize-none bg-transparent px-4 py-4 text-base font-semibold"
                  />
                </Group>

                {error ? (
                  <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                    {messageFor(error)}
                  </p>
                ) : null}
              </div>

              <footer className="border-t border-line bg-surface/90 px-5 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] backdrop-blur md:px-0 md:pb-0">
                {askNotify && canTell ? (
                  <NotifyAsk
                    title={sendsReschedule ? `Avisar ${who} do novo horário?` : `Avisar ${who} do que mudou?`}
                    text={
                      sendsReschedule
                        ? "Ele recebe a mensagem no WhatsApp e confirma o horário novo."
                        : "Ele recebe no WhatsApp o resumo do agendamento atualizado."
                    }
                    confirmLabel="Salvar"
                    busy={pending}
                    onConfirm={submit}
                    onBack={() => setAskNotify(false)}
                  />
                ) : (
                  <div className="flex items-center gap-4">
                    <div className="grid min-w-0 flex-1" aria-live="polite">
                      <span className="text-sm font-semibold text-muted">
                        Total
                        {changedTotal ? <s className="ml-2">{formatBRL(data.priceCents)}</s> : null}
                      </span>
                      <b className="text-[28px] leading-tight tabular-nums text-primary-text">{formatBRL(next.priceCents)}</b>
                    </div>
                    <Botao
                      type="submit"
                      disabled={pending || badDiscount || (!!kind && !discountRaw) || rows.some((r) => !r.id)}
                      className="btn-tint flex min-h-13 shrink-0 items-center justify-center gap-2 rounded-full px-8 text-[17px] font-bold disabled:opacity-60"
                    >
                      {pending ? <span className="spin" aria-hidden="true" /> : null}
                      {pending ? "Salvando…" : "Salvar"}
                    </Botao>
                  </div>
                )}
              </footer>
            </form>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}

/** Seção de lista agrupada (iOS): título pequeno em caixa alta e um cartão com linhas separadas. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h3 className="px-2 text-xs font-bold uppercase tracking-wide text-muted">{title}</h3>
      <div className="divide-y divide-line/70 overflow-hidden rounded-[18px] border border-line bg-surface">{children}</div>
    </section>
  );
}

/** Linha que abre/fecha o ajuste logo abaixo (Desconto, Adicional). */
function RowButton({
  label,
  value,
  empty,
  open,
  disabled,
  onClick,
}: {
  label: string;
  value: string;
  empty: boolean;
  open: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={disabled ? undefined : open}
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-base disabled:cursor-default"
    >
      <span className="w-24 shrink-0 font-semibold text-muted">{label}</span>
      <span className={`min-w-0 flex-1 truncate ${empty ? "font-semibold text-muted" : "font-bold"}`}>{value}</span>
      {disabled ? (
        <Icon name="lock" size={18} />
      ) : (
        <svg
          viewBox="0 0 24 24"
          className={`size-5 shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      )}
    </button>
  );
}

/** Linha travada (pacote, concluído): mostra o valor e o porquê, sem ação. */
function Locked({ label, value, why }: { label: string; value: string; why: string }) {
  return (
    <div className="flex min-h-14 items-center gap-3 px-4 py-2">
      <span className="w-24 shrink-0 text-base font-semibold text-muted">{label}</span>
      <span className="grid min-w-0 flex-1">
        <b className="truncate text-base">{value}</b>
        <span className="text-sm font-semibold text-muted">{why}</span>
      </span>
      <Icon name="lock" size={18} />
    </div>
  );
}
