"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { IconTile } from "@/components/ui/Icon";
import { LetterPicker, type PickerOption } from "@/components/ui/LetterPicker";
import { removeFromWaitlistAction } from "./actions";
import type { QueueItem } from "./core";
import { offerTag, tagClass } from "./queue-tag";
import { WaitlistSheet } from "./WaitlistSheet";

function QueueRow({ item }: { item: QueueItem }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const tag = offerTag(item.offer);
  function remove() {
    start(async () => {
      const res = await removeFromWaitlistAction(item.id).catch(() => null);
      if (!res?.ok) {
        notify.error(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      notify.success("Tirado da lista de espera");
      router.refresh();
    });
  }
  return (
    <li className="flex items-center gap-3 py-3">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-soft font-bold text-primary-text">
        {item.clientName.trim().charAt(0).toLocaleUpperCase("pt-BR")}
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        {/* A ficha abre em Clientes, já filtrada pelo nome */}
        <Link href={`/clientes?q=${encodeURIComponent(item.clientName)}`} className="min-h-6 truncate font-bold">
          {item.clientName}
        </Link>
        <span className="text-sm font-semibold text-muted">
          {item.services} · {item.preference}
          {item.source === "public" ? " · pelo link" : ""}
        </span>
      </div>
      <span className={tagClass(tag.tone)}>{tag.label}</span>
      <Botao
        type="button"
        onClick={remove}
        disabled={pending}
        aria-label={`Tirar ${item.clientName} da lista`}
        className="btn-glass min-h-11 shrink-0 rounded-full px-3 text-sm font-bold disabled:opacity-70"
      >
        {pending ? "Tirando…" : "Tirar"}
      </Botao>
    </li>
  );
}

/** Folha "Lista de espera" de Vagas: a fila na ordem de chegada, com a situação da oferta; tirar e adicionar daqui. */
export function WaitlistQueueSheet({
  open,
  onOpenChange,
  items,
  clients,
  serviceChoices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: QueueItem[];
  clients: PickerOption[];
  serviceChoices: { id: string; name: string }[];
}) {
  const side = useSheetSide();
  const router = useRouter();
  // Cliente escolhida no "+ Adicionar": a folha de preferência só existe enquanto há escolha (abre sempre zerada)
  const [adding, setAdding] = useState<{ id: string; name: string } | null>(null);
  // Muda a cada adição para o seletor voltar vazio
  const [pickerKey, setPickerKey] = useState(0);

  return (
    <Drawer.Root
      direction={side}
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setAdding(null);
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
          <div className="px-5 pt-4 md:px-0">
            <Drawer.Title className="flex items-center gap-2.5 text-xl font-bold">
              <IconTile name="hourglass" tint="lavender" />
              Lista de espera
            </Drawer.Title>
            <Drawer.Description className="pb-2 text-sm font-semibold text-muted">
              Quem pediu antes aparece primeiro e é chamado antes.
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            {items.length ? (
              <ul className="divide-y divide-line">
                {items.map((i) => (
                  <QueueRow key={i.id} item={i} />
                ))}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm font-semibold text-muted">Ninguém na lista.</p>
            )}
            <div className="pt-3">
              <LetterPicker
                key={pickerKey}
                name="waitlist-client"
                label="Adicionar à lista"
                placeholder="+ Adicionar à lista"
                options={clients}
                onChange={(id) => {
                  const c = clients.find((o) => o.id === id);
                  if (c) setAdding({ id: c.id, name: c.label });
                }}
              />
            </div>
          </div>
          {adding ? (
            <WaitlistSheet
              key={adding.id}
              open
              onOpenChange={(next) => {
                if (next) return;
                setAdding(null);
                setPickerKey((k) => k + 1);
              }}
              clientId={adding.id}
              clientName={adding.name}
              serviceIds={[]}
              serviceChoices={serviceChoices}
              onAdded={() => router.refresh()}
            />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
