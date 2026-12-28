"use client";

import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { Botao } from "@/components/ui/Botao";
import { useGlass } from "@/features/glass/useGlass";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Deslize } from "@/components/ui/Deslize";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { applyServicePrice, type RepriceInfo } from "./actions";

const when = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/**
 * Depois de salvar um preço novo: "Só nos novos" fecha (o serviço já foi salvo); "Também nos marcados" abre o 2º passo
 * com a lista (nome, dia, hora), a chave de avisar pelo WhatsApp (desligada) e Confirmar.
 * Fechar de qualquer jeito chama `onClose`, que fecha também a folha do serviço.
 */
export function RepriceSheet({
  serviceId,
  priceCents,
  info,
  onClose,
}: {
  serviceId: string;
  priceCents: number;
  info: RepriceInfo;
  onClose: () => void;
}) {
  const side = useSheetSide();
  const glass = useGlass();
  const [open, setOpen] = useState(true);
  const [step, setStep] = useState<1 | 2>(1);
  const [warn, setWarn] = useState(false);
  const [pending, start] = useTransition();
  const n = info.eligible.length;

  function close() {
    setOpen(false);
    onClose();
  }

  /** Devolve se deu certo. */
  async function apply() {
    const res = await applyServicePrice(serviceId, info.eligible.map((e) => e.id), warn).catch(() => null);
    if (!res?.ok) {
      // No vidro a tentativa nova é deslizar de novo
      notify.error(res && !res.ok ? res.code : "UNKNOWN", glass ? undefined : confirm);
      return false;
    }
    const { changed, notified } = res.data;
    notify.success(
      changed === 1 ? "1 horário com o preço novo" : `${changed} horários com o preço novo`,
      notified ? `${notified} ${notified === 1 ? "cliente avisado" : "clientes avisados"}` : undefined,
    );
    close();
    return true;
  }
  const confirm = () => start(async () => void (await apply()));

  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-[70] flex flex-col",
          )}
        >
          <SidePanelClose />
          <Drawer.Handle className="mb-3 md:hidden" />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">
              {step === 1 ? "Preço novo salvo" : `Aplicar ${formatBRL(priceCents)} nos marcados`}
            </Drawer.Title>
            {step === 1 ? (
              <>
                <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
                  {n === 1 ? "1 horário já marcado pode" : `${n} horários já marcados podem`} ganhar o valor novo
                  {info.kept ? `; ${info.kept} ficam como estão (com pagamento, sinal, desconto, pacote ou presente)` : ""}.
                </Drawer.Description>
                <div className="grid gap-2">
                  <SubmitButton type="button" pending={false} pendingLabel="" className="rounded-full" onClick={() => setStep(2)}>
                    Também nos marcados
                  </SubmitButton>
                  <Botao type="button" onClick={close} className="btn-glass min-h-12 rounded-full text-sm font-bold">
                    Só nos novos
                  </Botao>
                </div>
              </>
            ) : (
              <>
                <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                  Estes horários passam a valer {formatBRL(priceCents)}.
                </Drawer.Description>
                <ul className="grid gap-1 pb-3">
                  {info.eligible.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm font-semibold">
                      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-bold">{e.clientName}</span>
                      <span className="shrink-0 text-muted">{when(e.startsAt)}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between gap-3 border-t border-line py-3">
                  <span className="text-sm font-bold">Avisar esses clientes pelo WhatsApp</span>
                  <Switch checked={warn} onChange={setWarn} label="Avisar esses clientes pelo WhatsApp" />
                </div>
                {glass ? (
                  <Deslize andamento="Aplicando" pronto="Aplicado" onConfirm={apply}>
                    Deslize para aplicar
                  </Deslize>
                ) : (
                  <SubmitButton data-ajuda="salvar" type="button" pending={pending} pendingLabel="Aplicando…" className="rounded-full" onClick={confirm}>
                    Confirmar
                  </SubmitButton>
                )}
              </>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
