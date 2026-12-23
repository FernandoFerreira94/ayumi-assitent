"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import type { NextAppointment } from "@/features/public-booking/home";
import { formatBRL, formatTime, toInstant } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { loadChangeSlotsAction, loadSwapOptionsAction, requestCancelAction, rescheduleAction, swapServiceAction } from "./actions";
import { dayMonth, shortWhen, weekdayShort, whatsappLink } from "./dates";
import type { ChangeKind } from "./NextAppointment";

export const chip =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const primaryButton = `btn-tint min-h-13 w-full rounded-2xl px-5 py-2 font-bold leading-snug wrap-anywhere disabled:opacity-60 ${focusRing}`;
const secondaryButton = `btn-glass min-h-11 w-full rounded-2xl px-4 text-sm font-bold disabled:opacity-60 ${focusRing}`;
const summaryBox = "grid gap-0.5 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold wrap-anywhere";

export type DoneTone = "ok" | "fail";

type Fail = Extract<ActionResult, { ok: false }>;
type Shown = { kind: ChangeKind; next: NextAppointment };
type Days = { date: string; times: string[] }[];
type Options = { id: string; name: string; priceCents: number; durationMin: number; fits: boolean }[];

/** O que todas as folhas precisam: o horário que a pessoa está vendo, o envio travado e como sair. */
type SheetProps = {
  slug: string;
  next: NextAppointment;
  contactPhone: string | null;
  saving: boolean;
  save: (run: () => Promise<void>) => void;
  onClose: () => void;
  onDone: (message: string, tone?: DoneTone) => void;
};

/** Falha de rede vira a mensagem de sem conexão. */
async function call<T>(run: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await run();
  } catch {
    return { ok: false, code: "NETWORK" };
  }
}

/** A página está velha (o horário mudou ou o celular deixou de ser lembrado): a folha não tem mais o que fazer. */
const isStale = (r: Fail) => r.code === "APPOINTMENT_CLOSED" || r.code === "TICKET_INVALID";

const seenOf = ({ date, time }: NextAppointment) => ({ date, time });

/** Traz para a parte visível do miolo o que acabou de aparecer (resumo ou erro). */
const reveal = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: "nearest" });

/** Lê os horários ou serviços ao abrir a folha; `reload` busca de novo depois de uma recusa. */
function useSheetData<T>(load: () => Promise<ActionResult<T>>, onDone: SheetProps["onDone"]) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState<Fail | null>(null);
  // `load` e `onDone` mudam a cada render; a leitura é só a da abertura e a pedida por `reload`
  const [reader] = useState(() => ({ load, onDone }));
  const reload = useCallback(async () => {
    setFailed(null);
    const r = await call(reader.load);
    if (r.ok) setData(r.data);
    else if (isStale(r)) reader.onDone(messageFor(r.code), "fail");
    else setFailed(r);
  }, [reader]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o estado só muda quando a resposta do servidor chega
    void reload();
  }, [reload]);
  return { data, failed, reload };
}

/** Título fixo, miolo que rola e botões sempre à vista embaixo. */
function Sheet({ title, description, footer, children }: { title: string; description: string; footer: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <div className="px-5 pb-3 md:px-0">
        <Drawer.Title className="pr-12 text-xl font-bold">{title}</Drawer.Title>
        <Drawer.Description className="text-sm font-semibold text-muted wrap-anywhere">{description}</Drawer.Description>
      </div>
      {/* O grid fica dentro do miolo que rola: direto nele, as linhas encolhem e se sobrepõem em tela baixa */}
      <div className={SHEET_SCROLL}>
        <div className="grid gap-3 pb-1">{children}</div>
      </div>
      <div className="grid gap-2 px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-2 md:px-0 md:pb-0">{footer}</div>
    </>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2 font-semibold text-muted">
      <span className="spin" aria-hidden="true" /> {label}
    </p>
  );
}

function WhatsApp({ phone, text }: { phone: string | null; text: string }) {
  const href = whatsappLink(phone, text);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`grid place-items-center ${secondaryButton}`}>
      Chamar no WhatsApp
    </a>
  ) : null;
}

/** Erro com saída: tentar de novo (leitura) ou chamar o salão. */
function Problem({ message, retry, children }: { message: string; retry?: () => void; children?: React.ReactNode }) {
  return (
    <div ref={reveal} className="grid gap-2">
      <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-bold text-fail wrap-anywhere">
        {message}
      </p>
      {retry ? (
        <button type="button" onClick={retry} className={secondaryButton}>
          Tentar de novo
        </button>
      ) : null}
      {children}
    </div>
  );
}

function RescheduleSheet({ slug, next, contactPhone, saving, save, onClose, onDone }: SheetProps) {
  const asks = next.actions.reschedule === "request";
  const current = shortWhen(next.date, next.time);
  const { data: days, failed, reload } = useSheetData<Days>(() => loadChangeSlotsAction(slug, seenOf(next)), onDone);
  const [picked, setPicked] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState<Fail | null>(null);
  const day = days?.find((d) => d.date === picked) ?? days?.[0];
  const chosen = day && day.times.includes(time) ? shortWhen(day.date, time) : null;
  const talk = `Oi! Quero remarcar meu horário de ${current}.`;

  function submit() {
    if (!day || !chosen) return;
    setError(null);
    save(async () => {
      const r = await call(() => rescheduleAction({ slug, seen: seenOf(next), date: day.date, time }));
      // A mensagem segue o que o servidor fez: o prazo pode ter vencido com a folha aberta
      if (r.ok)
        return onDone(
          r.data.outcome === "moved"
            ? "Pronto, seu horário foi remarcado."
            : "Pedido enviado. Seu horário atual continua reservado até o salão responder.",
        );
      if (isStale(r)) return onDone(messageFor(r.code), "fail");
      setError(r);
      if (r.code === "SLOT_TAKEN") {
        setTime("");
        await reload();
      }
    });
  }

  const empty = days?.length === 0;
  return (
    <Sheet
      title={asks ? "Pedir para remarcar" : "Remarcar"}
      description={asks ? "O salão vai responder. Até lá, seu horário atual continua reservado." : `${next.service} · ${next.durationMin} min`}
      footer={
        <>
          {empty || failed ? null : (
            <button type="button" onClick={submit} disabled={!chosen || saving} aria-busy={saving} className={primaryButton}>
              {saving ? "Enviando…" : !chosen ? "Escolha um horário" : asks ? "Pedir para remarcar" : `Remarcar para ${chosen}`}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={saving} className={secondaryButton}>
            Manter como está
          </button>
        </>
      }
    >
      {error ? (
        <Problem
          message={
            error.code === "SLOT_TAKEN"
              ? `Esse horário acabou de ser ocupado. Seu horário de ${current} continua valendo.`
              : messageFor(error.code)
          }
        >
          {error.code === "SLOT_TAKEN" || error.code === "NETWORK" ? null : <WhatsApp phone={contactPhone} text={talk} />}
        </Problem>
      ) : null}
      {failed ? (
        <Problem message={messageFor(failed.code)} retry={reload}>
          <WhatsApp phone={contactPhone} text={talk} />
        </Problem>
      ) : null}
      {days === null ? (
        failed ? null : <Loading label="Buscando horários…" />
      ) : empty ? (
        <>
          <p className="font-semibold text-muted">Nenhum horário livre nos próximos dias.</p>
          <WhatsApp phone={contactPhone} text={talk} />
        </>
      ) : day ? (
        <>
          {/* data-vaul-no-drag: arrastar para o lado aqui não puxa a folha */}
          <div role="group" aria-label="Dia" data-vaul-no-drag="" className="-mx-1 flex gap-2 overflow-x-auto p-1">
            {days.map((d) => (
              <button
                key={d.date}
                type="button"
                aria-pressed={d.date === day.date}
                disabled={saving}
                onClick={() => {
                  setPicked(d.date);
                  setTime("");
                  setError(null);
                }}
                className={`${chip} flex-none flex-col gap-0 py-1 leading-tight`}
              >
                <span className="text-xs font-semibold">{weekdayShort(d.date)}</span>
                <span>{dayMonth(d.date)}</span>
              </button>
            ))}
          </div>
          <div role="group" aria-label="Horários livres" className="flex flex-wrap gap-2">
            {day.times.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === time}
                disabled={saving}
                onClick={() => {
                  setPicked(day.date);
                  setTime(t);
                  setError(null);
                }}
                className={chip}
              >
                {t}
              </button>
            ))}
          </div>
          {chosen ? (
            <div key={chosen} ref={reveal} className={summaryBox}>
              <s className="text-muted">{current}</s>
              <b className="text-base">{chosen}</b>
              <span className="text-muted">
                {next.service} · {formatBRL(next.priceCents)}
              </span>
            </div>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

function SwapSheet({ slug, next, contactPhone, saving, save, onClose, onDone }: SheetProps) {
  const current = shortWhen(next.date, next.time);
  const { data: options, failed, reload } = useSheetData<Options>(() => loadSwapOptionsAction(slug, seenOf(next)), onDone);
  const [picked, setPicked] = useState("");
  const [error, setError] = useState<Fail | null>(null);
  const chosen = options?.find((o) => o.id === picked && o.fits);
  const noneFits = !!options && !options.some((o) => o.fits);
  const talk = `Oi! Quero trocar o serviço do meu horário de ${current}.`;
  const messageOf = (r: Fail) =>
    r.code === "SLOT_TAKEN"
      ? "Esse serviço não cabe mais neste horário."
      : r.code === "NOT_FOUND" && r.field === "serviceId"
        ? "Esse serviço não está mais disponível."
        : messageFor(r.code);

  function submit() {
    if (!chosen) return;
    setError(null);
    save(async () => {
      const r = await call(() => swapServiceAction({ slug, seen: seenOf(next), serviceId: chosen.id }));
      if (r.ok) return onDone("Pronto, seu serviço foi trocado.");
      if (isStale(r)) return onDone(messageFor(r.code), "fail");
      setError(r);
      if (r.code === "SLOT_TAKEN" || r.code === "NOT_FOUND") {
        setPicked("");
        await reload();
      }
    });
  }

  const endsAt = chosen ? formatTime(new Date(toInstant(next.date, next.time).getTime() + chosen.durationMin * 60_000)) : "";
  const row = "grid min-h-14 w-full gap-0.5 rounded-2xl border border-line bg-surface px-4 py-3 text-left wrap-anywhere";
  return (
    <Sheet
      title="Trocar serviço"
      description={current}
      footer={
        <>
          {noneFits || failed ? null : (
            <button type="button" onClick={submit} disabled={!chosen || saving} aria-busy={saving} className={primaryButton}>
              {saving ? "Enviando…" : chosen ? `Trocar para ${chosen.name}` : "Escolha um serviço"}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={saving} className={secondaryButton}>
            Manter como está
          </button>
        </>
      }
    >
      {error ? (
        <Problem message={messageOf(error)}>{error.code === "NETWORK" ? null : <WhatsApp phone={contactPhone} text={talk} />}</Problem>
      ) : null}
      {failed ? (
        // Troca que deixou de valer na hora não adianta tentar de novo: o caminho é o WhatsApp
        <Problem message={messageOf(failed)} retry={failed.code === "CHANGE_WHATSAPP" ? undefined : reload}>
          <WhatsApp phone={contactPhone} text={talk} />
        </Problem>
      ) : null}
      <div className={row}>
        <span className="font-bold">{next.service}</span>
        <span className="text-sm font-semibold text-muted">
          {next.durationMin} min · {formatBRL(next.priceCents)} · atual
        </span>
      </div>
      {options === null ? (
        failed ? null : <Loading label="Buscando serviços…" />
      ) : (
        <>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.id === chosen?.id}
              disabled={!o.fits || saving}
              onClick={() => {
                setPicked(o.id);
                setError(null);
              }}
              className={`${row} disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-soft aria-pressed:ring-1 aria-pressed:ring-primary ${focusRing}`}
            >
              <span className="font-bold">{o.name}</span>
              <span className="text-sm font-semibold text-muted">
                {o.durationMin} min · {o.fits ? formatBRL(o.priceCents) : "não cabe neste horário"}
              </span>
            </button>
          ))}
          {noneFits ? (
            <>
              <p className="font-semibold text-muted">
                {options.length > 0 ? "Nenhum outro serviço cabe neste horário." : "Não há outro serviço para trocar."}
              </p>
              <WhatsApp phone={contactPhone} text={talk} />
            </>
          ) : null}
          {chosen ? (
            <div key={chosen.id} ref={reveal} className={summaryBox}>
              <span>
                De {formatBRL(next.priceCents)} para <b>{formatBRL(chosen.priceCents)}</b>
              </span>
              <span className="text-muted">Termina às {endsAt}</span>
            </div>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

function CancelSheet({ slug, next, contactPhone, saving, save, onClose, onDone, onReschedule }: SheetProps & { onReschedule: () => void }) {
  const current = shortWhen(next.date, next.time);
  const [error, setError] = useState<Fail | null>(null);

  function submit() {
    setError(null);
    save(async () => {
      const r = await call(() => requestCancelAction({ slug, seen: seenOf(next) }));
      if (r.ok) return onDone("Pedido enviado. O salão vai responder no seu WhatsApp.");
      if (isStale(r)) return onDone(messageFor(r.code), "fail");
      setError(r);
    });
  }

  return (
    <Sheet
      title="Pedir para cancelar?"
      description={`${next.service}, ${current}`}
      footer={
        <>
          {next.actions.reschedule ? (
            <button type="button" onClick={onReschedule} disabled={saving} className={primaryButton}>
              Remarcar em vez de cancelar
            </button>
          ) : null}
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            aria-busy={saving}
            className={`min-h-13 w-full rounded-2xl bg-fail-bg px-5 font-bold text-fail disabled:opacity-60 ${focusRing}`}
          >
            {saving ? "Enviando…" : "Pedir cancelamento"}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className={`min-h-11 text-sm font-bold text-primary-text disabled:opacity-60 ${focusRing}`}>
            Voltar
          </button>
        </>
      }
    >
      {error ? (
        <Problem message={messageFor(error.code)}>
          {error.code === "NETWORK" ? null : <WhatsApp phone={contactPhone} text={`Oi! Preciso cancelar meu horário de ${current}.`} />}
        </Problem>
      ) : null}
      {next.depositAtRisk > 0 ? (
        <p className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold text-wait">
          Você já pagou {formatBRL(next.depositAtRisk)}. Pela regra do salão, esse valor pode não ser devolvido.
        </p>
      ) : null}
    </Sheet>
  );
}

/** Uma folha por ação do próximo horário. `kind` null = fechada. */
export function ChangeSheets({
  slug,
  kind,
  next,
  contactPhone,
  onSwitch,
  onClose,
  onDone,
  onCloseFocus,
}: {
  slug: string;
  kind: ChangeKind | null;
  next: NextAppointment | null;
  contactPhone: string | null;
  /** "Remarcar em vez de cancelar": troca a folha aberta. */
  onSwitch: (kind: ChangeKind) => void;
  onClose: () => void;
  /** Encerra com a faixa na página: sucesso, ou "fail" quando a página estava velha. */
  onDone: (message: string, tone?: DoneTone) => void;
  /** Para onde o foco volta ao fechar (a folha abre sem gatilho do vaul). */
  onCloseFocus: () => void;
}) {
  const side = useSheetSide();
  const [saving, startSave] = useTransition();
  // Guarda o que foi aberto: a folha não esvazia na animação de saída nem troca de horário se a página se atualizar
  const [state, setState] = useState<{ kind: ChangeKind | null; shown: Shown | null }>({ kind: null, shown: null });
  if (kind !== state.kind) setState({ kind, shown: kind && next ? { kind, next } : state.shown });
  const { shown } = state;
  const props = shown ? { slug, next: shown.next, contactPhone, saving, save: (run: () => Promise<void>) => startSave(run), onClose, onDone } : null;

  return (
    <Drawer.Root
      open={kind !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      direction={side === "right" ? "right" : "bottom"}
      repositionInputs={false}
      dismissible={!saving}
      autoFocus
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/30" />
        <Drawer.Content
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            onCloseFocus();
          }}
          className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[88dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet sheet-solid z-[70] flex flex-col")}
        >
          <SidePanelClose />
          {props && shown?.kind === "reschedule" ? <RescheduleSheet {...props} /> : null}
          {props && shown?.kind === "swap" ? <SwapSheet {...props} /> : null}
          {props && shown?.kind === "cancel" ? <CancelSheet {...props} onReschedule={() => onSwitch("reschedule")} /> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
