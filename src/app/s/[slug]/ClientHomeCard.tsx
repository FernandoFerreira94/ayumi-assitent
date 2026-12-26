"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { TileTitle } from "@/components/ui/Icon";
import type { ClientHome } from "@/features/public-booking/home";
import type { RatingAsk } from "@/features/public-booking/rating";
import { formatBRL } from "@/lib/dates";
import { messageFor } from "@/lib/errors";
import { loadVisitsAction } from "./actions";
import { dayMonth } from "./dates";
import { NextAppointment, type ChangeKind } from "./NextAppointment";
import { VisitRating } from "./VisitRating";

type Visit = ClientHome["visits"][number];

/** "Olá, Ana", próximo horário com as ações e as últimas visitas com "Repetir"; "Ver todas (N)" abre a folha com a lista inteira. */
export function ClientHomeCard({
  slug,
  home,
  rating = null,
  contactPhone,
  onChange,
  canRepeat,
  busy,
  onRepeat,
  onForget,
  salon,
}: {
  slug: string;
  salon: string;
  home: ClientHome;
  rating?: RatingAsk | null;
  contactPhone: string | null;
  onChange: (kind: ChangeKind) => void;
  /** Só repete serviço que ainda está na página (ativo, visível e agendável pelo link). */
  canRepeat: (serviceId: string | null) => boolean;
  busy: boolean;
  onRepeat: (serviceId: string) => void;
  onForget: () => void;
}) {
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState<Visit[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function openAll() {
    setOpen(true);
    setFailed(null);
    try {
      const r = await loadVisitsAction(slug);
      if (r.ok) setAll(r.data);
      else setFailed(messageFor(r.code));
    } catch {
      setFailed(messageFor("NETWORK"));
    }
  }

  const row = (v: Visit, i: number) => (
    <li key={`${v.date}-${i}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{v.service}</p>
        <p className="text-sm font-semibold text-muted">
          {dayMonth(v.date)} · {formatBRL(v.priceCents)}
        </p>
      </div>
      {v.serviceId && canRepeat(v.serviceId) ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            onRepeat(v.serviceId!);
          }}
          className="min-h-11 rounded-full px-3 text-sm font-bold text-primary-text disabled:opacity-60"
        >
          Repetir
        </button>
      ) : null}
    </li>
  );

  return (
    <section className="glass grid gap-3 rounded-[1.75rem] p-4" aria-label="Seu início">
      <div className="flex items-center gap-2">
        <TileTitle icon="user" tint="lavender" as="h2" className="flex-1">
          Olá, {home.firstName}
        </TileTitle>
        <button type="button" onClick={onForget} disabled={busy} className="min-h-11 px-1 text-sm font-bold text-primary-text disabled:opacity-60">
          Não é você?
        </button>
      </div>
      {home.next ? (
        <NextAppointment salon={salon} next={home.next} contactPhone={contactPhone} address={home.address} busy={busy} onChange={onChange} />
      ) : null}
      {rating ? <VisitRating slug={slug} visit={rating} /> : null}
      {home.visits.length > 0 ? (
        <>
          <p className="text-sm font-bold text-muted">Suas visitas</p>
          <ul className="grid gap-2">{home.visits.map(row)}</ul>
          {home.total > home.visits.length ? (
            <button type="button" onClick={openAll} className="grid min-h-11 place-items-center text-sm font-bold text-primary-text underline">
              Ver todas ({home.total})
            </button>
          ) : null}
        </>
      ) : null}

      <Drawer.Root open={open} onOpenChange={setOpen} direction={side === "right" ? "right" : "bottom"} repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/30" />
          <Drawer.Content
            className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-[70] flex flex-col")}
          >
            <SidePanelClose />
            <div className="px-5 md:px-0">
              <Drawer.Title className="pr-12 text-xl font-bold">Suas visitas</Drawer.Title>
              <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                {home.total} {home.total === 1 ? "visita" : "visitas"} neste estabelecimento.
              </Drawer.Description>
            </div>
            <div className={`${SHEET_SCROLL} grid content-start gap-2`}>
              {failed ? (
                <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-bold text-fail">
                  {failed}
                </p>
              ) : all === null ? (
                <p role="status" className="flex items-center gap-2 font-semibold text-muted">
                  <span className="spin" aria-hidden="true" /> Carregando…
                </p>
              ) : (
                <ul className="grid gap-2">{all.map(row)}</ul>
              )}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </section>
  );
}
