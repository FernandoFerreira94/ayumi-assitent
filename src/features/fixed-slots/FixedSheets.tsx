"use client";

import { useEffect, useState, useTransition } from "react";
import { Drawer } from "vaul";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { messageFor, type ErrorCode } from "@/lib/errors";
import {
  createFixedSlotAction,
  endFixedSlotAction,
  loadClientFixedSlot,
  updateFixedSlotAction,
  type ClientFixedSlot,
} from "./actions";
import { choiceChip, dayMonth, FixedSlotForm } from "./FixedSlotForm";
import type { FixedRule } from "./rules";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** por cima de outra folha */
  nested: boolean;
};

/** Folha padrão do app, com o miolo rolando. */
function Sheet({ open, onOpenChange, nested, children }: SheetProps & { children: React.ReactNode }) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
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
          <div className={SHEET_SCROLL}>{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}

/** Pacote já vendido que vai ganhar um horário fixo. */
export type FixablePackage = {
  id: string;
  services: { id: string; name: string }[];
  used: number;
  total: number;
};

function warnMissed(missed: { date: string }[]) {
  if (missed.length)
    notify.warning(
      `Não marquei ${missed.map((m) => dayMonth(m.date)).join(", ")}`,
      "Escolha outro na ficha do cliente.",
    );
}

/** Criar (`pkg`) ou mudar (`slot`) o horário fixo. */
export function FixedSlotSheet({
  clientId,
  slot,
  pkg,
  onDone,
  ...sheet
}: SheetProps & {
  clientId: string;
  slot?: ClientFixedSlot | null;
  pkg?: FixablePackage;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const serviceId = picked ?? pkg?.services[0]?.id;
  const serviceIds = slot?.serviceIds ?? (serviceId ? [serviceId] : []);

  function save(rule: FixedRule) {
    start(async () => {
      const r = await (
        slot
          ? updateFixedSlotAction({ id: slot.id, rule })
          : createFixedSlotAction({ clientId, clientPackageId: pkg!.id, serviceIds, rule })
      ).catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK");
        return;
      }
      sheet.onOpenChange(false);
      notify.success(slot ? "Horário fixo atualizado" : "Horário fixo criado");
      warnMissed(r.data.missed);
      onDone();
    });
  }

  return (
    <Sheet {...sheet}>
      <Drawer.Title className="text-xl font-bold">{slot ? "Mudar o horário fixo" : "Horário fixo"}</Drawer.Title>
      <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
        {slot ? `Hoje: ${slot.label}` : "Mesmo dia e hora sempre."}
      </Drawer.Description>
      {!slot && pkg && pkg.services.length > 1 ? (
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Serviço">
          {pkg.services.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={serviceId === s.id}
              onClick={() => setPicked(s.id)}
              className={choiceChip}
            >
              {s.name}
            </button>
          ))}
        </div>
      ) : null}
      {serviceIds.length ? (
        <FixedSlotForm
          clientId={clientId}
          serviceIds={serviceIds}
          used={slot?.used ?? pkg?.used ?? 0}
          total={slot?.total ?? pkg?.total ?? 0}
          initial={slot?.rule}
          slotId={slot?.id}
          pending={pending}
          onSubmit={save}
        />
      ) : null}
    </Sheet>
  );
}

/** "Cancelar também os já marcados (N)?", com sim por padrão. */
export function EndFixedSheet({
  slot,
  onDone,
  ...sheet
}: SheetProps & { slot: { id: string; upcoming: number }; onDone: () => void }) {
  const [cancel, setCancel] = useState(true);
  const [pending, start] = useTransition();

  function end() {
    start(async () => {
      const r = await endFixedSlotAction({ id: slot.id, cancelFuture: cancel && slot.upcoming > 0 }).catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK");
        return;
      }
      sheet.onOpenChange(false);
      const n = r.data.cancelled;
      notify.success(
        "Horário fixo encerrado",
        n ? `${n} ${n === 1 ? "horário cancelado" : "horários cancelados"}.` : undefined,
      );
      onDone();
    });
  }

  return (
    <Sheet {...sheet}>
      <Drawer.Title className="pb-1 text-xl font-bold">Encerrar horário fixo</Drawer.Title>
      <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
        O Bubbly para de marcar. O cliente não recebe aviso.
      </Drawer.Description>
      <div className="grid gap-3">
        {slot.upcoming > 0 ? (
          <label className="flex min-h-13 items-center gap-3 rounded-2xl bg-soft px-4 py-2 text-base font-bold">
            <input
              type="checkbox"
              checked={cancel}
              onChange={(e) => setCancel(e.target.checked)}
              className="size-5 shrink-0 accent-primary"
            />
            Cancelar também os já marcados ({slot.upcoming})?
          </label>
        ) : null}
        <button
          type="button"
          onClick={end}
          disabled={pending}
          className="flex min-h-13 items-center justify-center gap-2 rounded-full bg-fail px-5 font-bold text-white disabled:opacity-70"
        >
          {pending ? <span className="spin" aria-hidden="true" /> : null}
          {pending ? "Encerrando…" : "Encerrar"}
        </button>
        <button
          type="button"
          onClick={() => sheet.onOpenChange(false)}
          disabled={pending}
          className="btn-glass min-h-12 rounded-full px-5 font-bold"
        >
          Voltar
        </button>
      </div>
    </Sheet>
  );
}

/** Selo "↻ fixo" e as ações da série, dentro do card do horário. */
export function FixedActions({
  clientId,
  slot,
  nested = false,
  onSettled,
}: {
  clientId: string;
  slot: { slotId: string; label: string };
  nested?: boolean;
  /** depois de mudar ou encerrar: o horário do card pode ter sido cancelado */
  onSettled?: () => void;
}) {
  const [action, setAction] = useState<"edit" | "end" | null>(null);
  const [data, setData] = useState<ClientFixedSlot | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);

  // A regra e a contagem só são buscadas quando a pessoa toca numa ação
  useEffect(() => {
    if (!action) return;
    let alive = true;
    loadClientFixedSlot(clientId, slot.slotId)
      .catch(() => null)
      .then((r) => {
        if (!alive) return;
        if (r?.ok && r.data) setData(r.data);
        else setError(r ? (r.ok ? "NOT_FOUND" : r.code) : "NETWORK");
      });
    return () => {
      alive = false;
    };
  }, [action, clientId, slot.slotId]);

  const open = (next: "edit" | "end") => {
    setData(null);
    setError(null);
    setAction(next);
  };
  const row = "flex min-h-11 items-center gap-2 px-1 text-left text-sm font-bold";

  return (
    <div className="grid rounded-2xl bg-soft px-3 py-1">
      <p className="flex items-center gap-2 py-1.5 text-sm font-semibold text-primary-text">
        <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold">↻ fixo</span>
        {slot.label}
      </p>
      <button type="button" onClick={() => open("edit")} className={`${row} border-t border-line`}>
        <Icon name="refresh" size={16} className="text-primary-text" />
        Mudar o horário fixo
        <span className="text-xs font-semibold text-primary-text">vale para os próximos</span>
      </button>
      <button type="button" onClick={() => open("end")} className={`${row} border-t border-line text-fail`}>
        <Icon name="stop" size={16} />
        Encerrar horário fixo
      </button>
      {error ? (
        <p role="alert" className="py-2 text-sm font-semibold text-fail">
          {messageFor(error)}
        </p>
      ) : null}
      {data && action === "edit" ? (
        <FixedSlotSheet
          clientId={clientId}
          slot={data}
          nested={nested}
          open
          onOpenChange={(o) => !o && setAction(null)}
          onDone={() => onSettled?.()}
        />
      ) : null}
      {data && action === "end" ? (
        <EndFixedSheet
          slot={data}
          nested={nested}
          open
          onOpenChange={(o) => !o && setAction(null)}
          onDone={() => onSettled?.()}
        />
      ) : null}
    </div>
  );
}
