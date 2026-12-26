"use client";

import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { IconTile, TileTitle, type IconName, type Tint } from "@/components/ui/Icon";
import { ChipVidro } from "@/components/ui/ChipVidro";
import { useGlass } from "@/features/glass/useGlass";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { firstName } from "@/lib/names";
import { addToWaitlistAction } from "./actions";
import { SHIFT_LABEL, WAITLIST_DAYS, type Shift } from "./rules";

const chip =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-bold transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";
const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SHIFTS: Shift[] = ["manha", "tarde", "noite"];

/** Título de seção com quadradinho colorido, como nos cartões (o desenho diz do que se trata antes de ler). */
function SectionTitle({ icon, tint, children, top = false }: { icon: IconName; tint: Tint; children: string; top?: boolean }) {
  return (
    <TileTitle icon={icon} tint={tint} className={`pb-2 text-base ${top ? "pt-4" : ""}`}>
      {children}
    </TileTitle>
  );
}

/** Pílula de hoje; com a chave, a de vidro. */
function Chip({ on, onClick, motor, children }: { on: boolean; onClick: () => void; motor?: boolean; children: string }) {
  if (useGlass())
    return (
      <ChipVidro on={on} onClick={onClick} motor={motor}>
        {children}
      </ChipVidro>
    );
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={chip}>
      {children}
    </button>
  );
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * Folha "Lista de espera": cliente e serviço já vêm do Agendar; a dona só marca dias e turnos
 * (sem marcar = qualquer um). Nada é enviado para a cliente. Abre por cima do Agendar, por isso é aninhada.
 * Pela ficha da cliente o serviço não vem pronto: com `serviceChoices` a folha mostra os serviços
 * para escolher, com `serviceIds` (o da última visita) já marcado.
 */
export function WaitlistSheet({
  open,
  onOpenChange,
  clientId,
  clientName,
  serviceIds,
  serviceNames,
  serviceChoices,
  nested = true,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  clientName: string;
  serviceIds: string[];
  serviceNames?: string;
  /** Serviços para escolher (entrada pela ficha); sem isto o serviço é fixo (vem do Agendar). */
  serviceChoices?: { id: string; name: string }[];
  /** Por cima de outra folha (Agendar, ficha no celular); no painel do desktop abre sozinha. */
  nested?: boolean;
  onAdded?: () => void;
}) {
  const side = useSheetSide();
  const [picked, setPicked] = useState<string[]>(serviceIds);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();

  function reset() {
    setError(null);
    setWeekdays([]);
    setShifts([]);
    setPicked(serviceIds);
  }

  function save() {
    setError(null);
    start(async () => {
      const res = await addToWaitlistAction({ clientId, serviceIds: serviceChoices ? picked : serviceIds, weekdays, shifts }).catch(() => null);
      if (!res?.ok) {
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      reset();
      onOpenChange(false);
      notify.success(`${firstName(clientName)} entrou na lista de espera`);
      onAdded?.();
    });
  }

  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  return (
    <Root
      direction={side}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        // Abrir ou fechar sempre limpa: a preferência anterior já foi salva ou descartada
        reset();
      }}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[86dvh] max-w-[520px] rounded-t-3xl outline-none",
            "sheet z-60 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 md:px-0">
            <Drawer.Title className="flex items-center gap-2.5 text-xl font-bold">
              <IconTile name="hourglass" tint="lavender" />
              Lista de espera
            </Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
              {serviceChoices ? clientName : `${clientName} · ${serviceNames ?? ""}`}
            </Drawer.Description>
            {serviceChoices ? (
              <>
                <SectionTitle icon="scissors" tint="pink">Serviço</SectionTitle>
                {serviceChoices.length ? (
                  <div role="group" aria-label="Serviço" className="flex flex-wrap gap-2 pb-4">
                    {serviceChoices.map((sv) => (
                      <Chip
                        key={sv.id}
                        on={picked.includes(sv.id)}
                        onClick={() => setPicked(toggle(picked, sv.id))}
                        // Catálogo grande: só o CSS, para a folha rolar leve
                        motor={serviceChoices.length <= 14}
                      >
                        {sv.name}
                      </Chip>
                    ))}
                  </div>
                ) : (
                  <p className="pb-4 text-sm font-semibold text-muted">Nenhum serviço à venda. Cadastre um em Serviços.</p>
                )}
              </>
            ) : null}
            <SectionTitle icon="calendar" tint="blue">Dias</SectionTitle>
            <div role="group" aria-label="Dias" className="flex flex-wrap gap-2">
              {DAYS.map((label, i) => (
                <Chip key={label} on={weekdays.includes(i)} onClick={() => setWeekdays(toggle(weekdays, i))}>
                  {label}
                </Chip>
              ))}
              <Chip on={weekdays.length === 0} onClick={() => setWeekdays([])}>
                Qualquer dia
              </Chip>
            </div>
            <SectionTitle icon="clock" tint="orange" top>
              Turno
            </SectionTitle>
            <div role="group" aria-label="Turno" className="flex flex-wrap gap-2">
              {SHIFTS.map((s) => (
                <Chip key={s} on={shifts.includes(s)} onClick={() => setShifts(toggle(shifts, s))}>
                  {SHIFT_LABEL[s]}
                </Chip>
              ))}
              <Chip on={shifts.length === 0} onClick={() => setShifts([])}>
                Qualquer turno
              </Chip>
            </div>
            <p className="pt-4 text-sm font-semibold text-muted">
              Vale {WAITLIST_DAYS} dias. Quando abrir um horário que sirva, você recebe um aviso. Nada é enviado para o cliente.
            </p>
            {error ? (
              <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                {error === "VALIDATION" || error === "NOT_FOUND" ? "Escolha o serviço" : messageFor(error)}
              </p>
            ) : null}
          </div>
          <div className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">
            <Botao
              type="button"
              onClick={save}
              disabled={pending}
              className="btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
            >
              {pending ? <span className="spin" aria-hidden="true" /> : null}
              {pending ? "Colocando…" : "Colocar na lista"}
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
