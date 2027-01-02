"use client";

import { useFormat } from "@/i18n/useFormat";
import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { useGlass } from "@/features/glass/useGlass";
import { CampoHora } from "@/components/ui/CampoHora";
import { Botao } from "@/components/ui/Botao";
import { DateField } from "@/components/ui/DateField";
import { DayRangePicker, type PickedRange } from "@/components/ui/DayRangePicker";
import { SaveButton } from "@/components/feedback/SaveButton";
import { useSalvo } from "@/components/feedback/useSalvo";
import type { ProfessionalOption } from "@/features/team/agenda-scope";
import { Dot } from "@/features/team/Dot";
import type { Day } from "@/features/hours/slots";
import { notify } from "@/components/feedback/toast";
import { messageFor, type ActionResult } from "@/lib/errors";
import { timeOptions } from "@/lib/time-grid";
import { blockClashes, createBlock } from "./actions";
import { BlockClashes } from "./BlockClashes";
import type { BlockClash } from "./core";
import { daysBetween, daysLabel, MAX_BLOCK_DAYS, rangeText } from "./days";
import { chip } from "@/features/appointments/booking-ui";

const input = "min-h-13 w-full rounded-2xl border px-4 text-base font-semibold";
const radioChip = `${chip} has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-on-primary has-[:focus-visible]:outline-2`;
/** De 15 em 15, como a agenda: dá para bloquear 12:15–12:45. */
const TIMES = timeOptions();
const MODES = [
  { id: "hours", chave: "bloqueio.modoHorario" },
  { id: "day", chave: "bloqueio.modoDia" },
  { id: "days", chave: "bloqueio.modoDias" },
] as const;
type Mode = (typeof MODES)[number]["id"];

export function NewBlockSheet({
  date,
  today,
  choices,
  defaultId,
  week,
  open: controlado,
  onOpenChange,
  trigger = true,
}: {
  /** Aberta de fora (o + da barra), sem o botão: `trigger={false}`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: boolean;
  date: string;
  today: string;
  /** Empresa (2+ ativas, dona/gerente): escolhe entre o estabelecimento todo e uma profissional. */
  choices?: ProfessionalOption[];
  /** A do filtro da agenda; sem = estabelecimento todo. */
  defaultId?: string;
  /** Expediente, para a data da volta pular os dias fechados. */
  week?: Day[];
}) {
  const t = useTranslations("painel");
  const fmt = useFormat();
  const side = useSheetSide();
  const Rotulo = useGlass() ? "div" : "label";
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlado ?? ownOpen;
  const setOpen = (v: boolean) => {
    setOwnOpen(v);
    onOpenChange?.(v);
  };
  const [mode, setMode] = useState<Mode>("hours");
  const [range, setRange] = useState<PickedRange | null>(null);
  const [error, setError] = useState<Extract<ActionResult, { ok: false }> | null>(null);
  /** Aviso de clientes marcados. `sent` é exatamente o envio recusado: forçar repete o mesmo período e pessoa. */
  const [clash, setClash] = useState<{ total: number; items: BlockClash[]; sent: FormData } | null>(null);
  const [pending, start] = useTransition();
  const picked = range?.to ? { from: range.from, to: range.to, days: daysBetween(range.from, range.to) } : null;

  function reset() {
    setError(null);
    setClash(null);
  }

  function changeOpen(next: boolean) {
    // Cada abertura começa em Horário, sem sobra da vez anterior
    if (next) {
      setMode("hours");
      setRange(null);
      reset();
    }
    setOpen(next);
  }

  const { salvar, salvo } = useSalvo();
  function send(fd: FormData) {
    start(async () => {
      setError(null);
      try {
        const res = await createBlock(null, fd);
        if (res.ok) {
          const from = String(fd.get("date"));
          const days = daysBetween(from, String(fd.get("endDate") ?? from));
          await salvo(
            fd.get("mode") !== "days" ? t("bloqueio.horarioBloqueado") : days === 1 ? t("bloqueio.diaBloqueado") : t("bloqueio.diasBloqueados", { n: days }),
          );
          setOpen(false);
          return;
        }
        if (res.code === "HAS_APPOINTMENTS" && fd.get("mode") === "days") {
          const who = await blockClashes(
            String(fd.get("date")),
            String(fd.get("endDate") ?? fd.get("date")),
            String(fd.get("professionalId") ?? ""),
          );
          if (!who.ok) return void notify.error(who.code);
          // Se quem estava marcado saiu nesse meio tempo, a recusa fica na tela e o próximo toque passa
          if (who.data.total) return setClash({ ...who.data, sent: fd });
        } else if (res.code !== "VALIDATION" && res.code !== "HAS_APPOINTMENTS") notify.error(res.code);
        setClash(null);
        setError(res);
      } catch {
        notify.error("NETWORK");
      }
    });
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    // Sem `action` no form: o React limparia os campos depois do envio e o "Voltar" perderia o que foi digitado
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("kind");
    if (mode !== "hours") {
      fd.set("mode", "days");
      if (mode === "days") {
        if (!picked) return;
        fd.set("date", picked.from);
        fd.set("endDate", picked.to);
      }
    }
    send(fd);
  }

  function force() {
    if (!clash) return;
    const fd = new FormData();
    for (const [k, v] of clash.sent) fd.set(k, v);
    fd.set("force", "1");
    send(fd);
  }

  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={changeOpen}>
      {trigger ? (
      <Botao como={Drawer.Trigger} className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold">
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <rect x="5" y="10.5" width="14" height="10" rx="3" />
          <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
        </svg>
        {t("bloqueio.bloquear")}
      </Botao>
      ) : null}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(92dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">{t("bloqueio.bloquearAgenda")}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {t("bloqueio.some")}
            </Drawer.Description>
            <form onSubmit={submit} className="grid gap-3">
              {choices?.length ? (
                <fieldset className="grid gap-1" disabled={pending} onChange={reset}>
                  <legend className="pb-1 text-sm font-bold">{t("bloqueio.bloquearPara")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {[{ id: "", label: t("bloqueio.todoEstabelecimento"), color: null }, ...choices].map((c) => (
                      <label key={c.id} className={radioChip}>
                        <input
                          type="radio"
                          name="professionalId"
                          value={c.id}
                          defaultChecked={c.id === (defaultId ?? "")}
                          className="sr-only"
                        />
                        {c.color ? <Dot name={c.label} color={c.color} size="sm" /> : null}
                        {c.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              <fieldset disabled={pending}>
                <div role="radiogroup" aria-label={t("bloqueio.oQue")} className="flex flex-wrap gap-2">
                  {MODES.map((m) => (
                    <label key={m.id} className={radioChip}>
                      <input
                        type="radio"
                        name="kind"
                        value={m.id}
                        checked={mode === m.id}
                        onChange={() => {
                          setMode(m.id);
                          reset();
                        }}
                        className="sr-only"
                      />
                      {t(m.chave)}
                    </label>
                  ))}
                </div>
              </fieldset>
              {clash ? (
                <BlockClashes
                  total={clash.total}
                  items={clash.items}
                  pending={pending}
                  onForce={force}
                  onBack={() => setClash(null)}
                />
              ) : null}
              {/* Fica montado por baixo do aviso: o Voltar acha período, horas e motivo como estavam */}
              <div hidden={!!clash}>
                <fieldset className="grid gap-3" disabled={pending}>
                  {mode === "days" ? (
                    <>
                      <DayRangePicker value={range} onChange={setRange} min={today} today={today} maxDays={MAX_BLOCK_DAYS} />
                      <div aria-live="polite" className={picked ? "rounded-2xl bg-soft px-4 py-3" : undefined}>
                        {picked ? (
                          <>
                            <p className="text-base font-bold">
                              {daysLabel(picked.days, t)} {picked.days === 1 ? t("bloqueio.bloqueado") : t("bloqueio.bloqueados")}
                            </p>
                            <p className="text-sm font-semibold text-muted">{rangeText(picked.from, picked.to, week, t, fmt.locale)}</p>
                          </>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <DateField name="date" label={t("dia")} today={today} defaultValue={date} ahead />
                  )}
                  {mode === "hours" ? (
                    <div className="grid grid-cols-2 gap-3">
                      <Rotulo className="grid gap-1 text-sm font-bold">
                        {t("bloqueio.inicio")}
                        <CampoHora ariaLabel={t("bloqueio.campoInicio")} name="start" defaultValue="12:00" opcoes={TIMES} className={input} />
                      </Rotulo>
                      <Rotulo className="grid gap-1 text-sm font-bold">
                        {t("bloqueio.fim")}
                        <CampoHora ariaLabel={t("bloqueio.campoFim")} name="end" defaultValue="13:00" opcoes={TIMES} aria-invalid={error?.field === "end"} className={input} />
                      </Rotulo>
                    </div>
                  ) : null}
                  <label className="grid gap-1 text-sm font-bold">
                    {t("bloqueio.motivo")}
                    <input
                      name="reason"
                      maxLength={80}
                      placeholder={mode === "hours" ? t("bloqueio.exemploHora") : t("bloqueio.exemploDias")}
                      className={input}
                      autoComplete="off"
                    />
                  </label>
                  {error ? (
                    <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                      {error.code === "VALIDATION" && error.field === "end"
                        ? t("bloqueio.fimDepois")
                        : messageFor(error.code)}
                    </p>
                  ) : null}
                  <SaveButton
                    pending={pending}
                    disabled={mode === "days" && !picked}
                    pendingLabel={t("bloqueio.bloqueando")}
                    savedLabel="Bloqueado"
                    salvar={salvar}
                  >
                    {mode === "hours"
                      ? t("bloqueio.bloquear")
                      : mode === "day"
                        ? t("bloqueio.diaTodo")
                        : picked
                          ? t("bloqueio.bloquearDias", { dias: daysLabel(picked.days, t) })
                          : t("bloqueio.escolhaDias")}
                  </SaveButton>
                </fieldset>
              </div>
            </form>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
