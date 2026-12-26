"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { NewPromotionSheet } from "./DiscountPromos";
import { NewTemplateSheet } from "./PackageSheets";
import type { SalonInfo } from "./promo-text";
import type { Pro } from "./ScopeStep";

type Svc = { id: string; name: string; priceCents: number };
type Kind = "package" | "promotion";

const CHOICES: { kind: Kind; icon: "ticket" | "percent"; title: string; sub: string }[] = [
  { kind: "package", icon: "ticket", title: "Pacote", sub: "Sessões pagas na hora, com desconto" },
  { kind: "promotion", icon: "percent", title: "Promoção", sub: "Desconto que entra sozinho ao agendar" },
];

/** "+ Criar oferta" do topo de Planos: pergunta Pacote ou Promoção e abre o passo a passo escolhido. */
export function CreateOffer({
  services,
  validDays,
  salon,
  professionals,
  own = false,
}: {
  services: Svc[];
  validDays: number;
  salon: SalonInfo;
  professionals: Pro[];
  own?: boolean;
}) {
  const side = useSheetSide();
  const [asking, setAsking] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const control = (k: Kind) => ({ open: kind === k, onOpenChange: (o: boolean) => setKind(o ? k : null) });
  const shared = { services, salon, professionals, own };
  return (
    <>
      <Drawer.Root direction={side} open={asking} onOpenChange={setAsking} repositionInputs={false}>
        <Botao
          como={Drawer.Trigger}
          className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold"
        >
          + Criar oferta
        </Botao>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <Drawer.Title className="text-xl font-bold">Criar oferta</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
              O que você quer criar?
            </Drawer.Description>
            <div className="grid gap-2">
              {CHOICES.map((c) => (
                <button
                  key={c.kind}
                  type="button"
                  onClick={() => {
                    setAsking(false);
                    setKind(c.kind);
                  }}
                  className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 text-left"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-soft text-primary-text">
                    <Icon name={c.icon} size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bold">{c.title}</span>
                    <span className="block text-sm font-semibold text-muted">{c.sub}</span>
                  </span>
                </button>
              ))}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      <NewTemplateSheet {...shared} validDays={validDays} control={control("package")} />
      <NewPromotionSheet {...shared} control={control("promotion")} />
    </>
  );
}
