"use client";

import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { BotaoLink } from "@/components/ui/Botao";
import { Dot } from "@/features/team/Dot";
import { addDays } from "@/lib/dates";
import type { ProRow } from "../load";
import { BOND_LABEL, Stat, brl, pct } from "./Stat";

const button = "flex min-h-12 flex-1 items-center justify-center rounded-full px-4 text-center font-bold";

/** Lista de /agendamentos só dela no período carregado (`to` exclusivo, como em `view.period`; `ate` é inclusive). */
export const appointmentsHref = (professionalId: string, { from, to }: { from: string; to: string }) =>
  `/agendamentos?profissional=${professionalId}&de=${from}&ate=${addDays(to, -1)}`;

/** Nome na linha e na folha: a dona vê a própria linha como "Você". */
export const proName = (p: ProRow, owner: boolean) => (p.isOwner && owner ? "Você" : p.name);

/**
 * Folha da profissional na Gestão (prancha tela 2b): os números dela no período. Dinheiro só com `seeMoney`
 * (o servidor já manda null para a gerente). "Vínculo e comissão" abre a folha que já existe na Equipe.
 */
export function ProSheet({
  pro,
  open,
  onOpenChange,
  seeMoney,
  owner,
  period,
}: {
  pro: ProRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seeMoney: boolean;
  owner: boolean;
  period: { from: string; to: string };
}) {
  const side = useSheetSide();
  const money =
    seeMoney && pro
      ? [
          pro.receivedCents != null ? { value: brl(pro.receivedCents), label: "recebido" } : null,
          pro.shareCents != null ? { value: brl(pro.shareCents), label: "parte dela" } : null,
          pro.ticketCents != null ? { value: brl(pro.ticketCents), label: "ticket" } : null,
        ].filter((s) => s != null)
      : [];

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet sheet-solid z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Handle className="mb-3 md:hidden" />
          {pro ? (
            <div className={SHEET_SCROLL}>
              <Drawer.Title className="flex items-center gap-3 pb-4">
                <Dot name={pro.name} color={pro.color} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xl font-bold">{proName(pro, owner)}</span>
                  {seeMoney ? (
                    <span className="block text-sm font-semibold text-muted">
                      {pro.isOwner ? "Responsável" : BOND_LABEL[pro.bond]}
                    </span>
                  ) : null}
                </span>
              </Drawer.Title>
              <Drawer.Description className="sr-only">Números da profissional no período</Drawer.Description>

              {money.length > 0 ? (
                <div className="mb-3 grid grid-cols-3 gap-2 rounded-2xl bg-soft/60 px-4 py-3">
                  {money.map((s) => (
                    <Stat key={s.label} value={s.value} label={s.label} />
                  ))}
                </div>
              ) : null}
              <div className="mb-4 grid grid-cols-3 gap-2 rounded-2xl bg-soft/60 px-4 py-3">
                <Stat value={String(pro.appointments)} label="atendimentos" />
                <Stat value={pct(pro.occupancyPct)} label="ocupação" />
                <Stat value={pct(pro.noShowPct)} label="faltas" />
              </div>

              {pro.topServices.length > 0 ? (
                <section aria-labelledby="pro-servicos" className="mb-4">
                  <h3 id="pro-servicos" className="mb-1 text-xs font-bold uppercase tracking-wide text-muted">
                    Serviços que mais fez
                  </h3>
                  <p className="text-sm font-semibold text-muted">
                    {pro.topServices.map((s) => `${s.name} ${s.count}`).join(" · ")}
                  </p>
                </section>
              ) : null}

              <div className="flex gap-2 pb-2">
                <BotaoLink href={appointmentsHref(pro.professionalId, period)} className={`btn-glass ${button}`}>
                  Ver atendimentos
                </BotaoLink>
                <BotaoLink href={`/equipe?p=${pro.professionalId}`} className={`btn-tint ${button}`}>
                  {owner && !pro.isOwner ? "Vínculo e comissão" : "Ver na Equipe"}
                </BotaoLink>
              </div>
            </div>
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
