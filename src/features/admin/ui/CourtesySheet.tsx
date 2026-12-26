"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { courtesyLabel, courtesyPreview } from "../courtesy-rules";
import { grantCourtesyAdminAction } from "../courtesy-actions";
import type { OverviewRow } from "../types";
import { adminInput } from "./styles";

/** Folha "Conceder cortesia" (aninhada no detalhe do assinante): duração, motivo, aviso e resumo antes de confirmar. */
export function CourtesySheet({ row, choices }: { row: OverviewRow; choices: readonly number[] }) {
  const side = useSheetSide();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(choices[choices.length - 1]);
  const [reason, setReason] = useState("");
  const [notifyOwner, setNotifyOwner] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // A data do resumo é calculada na abertura: o "agora" não muda enquanto a folha está aberta
  const [now, setNow] = useState(() => new Date());
  const preview = useMemo(() => courtesyPreview(row, days, now), [row, days, now]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const res = await grantCourtesyAdminAction({ tenantId: row.tenantId, days, reason, notify: notifyOwner }).catch(() => null);
      if (res?.ok) {
        notify.success("Cortesia concedida", `Sem cobrança por ${courtesyLabel(days)}.`);
        setOpen(false);
        setReason("");
        setError(null);
        router.refresh();
      } else {
        setError(res && !res.ok ? (res.field ?? null) : null);
        notify.error(res && !res.ok ? res.code : "NETWORK");
      }
    });
  }

  return (
    <Drawer.NestedRoot
      direction={side}
      open={open}
      repositionInputs={false}
      onOpenChange={(o) => {
        if (o) setNow(new Date());
        setOpen(o);
      }}
    >
      <Botao como={Drawer.Trigger} className="btn-glass mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 font-bold">
        <Icon name="sparkles" size={18} /> Conceder cortesia
      </Botao>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/30" />
        <Drawer.Content
          className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-[70] flex flex-col")}
        >
          <SidePanelClose />
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <div className="px-5 md:px-0">
              <Drawer.Title className="pr-12 text-xl font-bold">Conceder cortesia</Drawer.Title>
              <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                O assinante usa tudo sem pagar durante o período. A cobrança volta sozinha no fim.
              </Drawer.Description>
            </div>
            <div className={`${SHEET_SCROLL} grid content-start gap-4`}>
              <fieldset className="grid gap-2">
                <legend className="pb-1 text-sm font-bold">Duração</legend>
                <div className="grid grid-cols-2 gap-2">
                  {choices.map((d) => (
                    <label
                      key={d}
                      className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line px-3 text-sm font-bold has-[:checked]:border-primary has-[:checked]:bg-soft has-[:checked]:text-primary-text has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary"
                    >
                      <input type="radio" name="duracao" value={d} checked={days === d} onChange={() => setDays(d)} className="sr-only" />
                      {courtesyLabel(d)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="grid gap-1 text-sm font-bold">
                Motivo (só você vê)
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={200}
                  required
                  aria-invalid={error === "reason"}
                  className={adminInput}
                  placeholder="Ex.: Indicou 3 salões"
                />
              </label>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-bold">Avisar o assinante (celular e e-mail)</span>
                <Switch checked={notifyOwner} onChange={setNotifyOwner} label="Avisar o assinante" />
              </div>
              <p aria-live="polite" className="rounded-2xl bg-ok-bg px-4 py-3 text-sm font-bold leading-snug text-ok">
                {preview.text}
              </p>
            </div>
            <div className="px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 md:px-0 md:pb-0">
              <Botao type="submit" disabled={pending || !reason.trim()} className="btn-tint min-h-13 w-full rounded-2xl px-4 font-bold disabled:opacity-60">
                {pending ? "Concedendo…" : `Conceder ${courtesyLabel(days)} grátis`}
              </Botao>
            </div>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.NestedRoot>
  );
}
