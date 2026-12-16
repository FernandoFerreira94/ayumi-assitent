"use client";

import { useState } from "react";
import { IconTile } from "@/components/ui/Icon";
import type { PickerOption } from "@/components/ui/LetterPicker";
import type { QueueItem } from "./core";
import { isAwaiting } from "./queue-tag";
import { WaitlistQueueSheet } from "./WaitlistQueueSheet";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Card de Vagas: quem espera um horário e quantas ofertas aguardam resposta; toque abre a fila. Sem ninguém, não aparece. */
export function WaitlistCard({
  items,
  clients,
  serviceChoices,
  compact = false,
}: {
  items: QueueItem[];
  clients: PickerOption[];
  serviceChoices: { id: string; name: string }[];
  /** Pílula pequena (topo de Vagas) no lugar do card. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const waiting = items.filter((i) => isAwaiting(i.offer)).length;
  const summary = [plural(items.length, "pessoa", "pessoas"), waiting ? `${plural(waiting, "oferta esperando", "ofertas esperando")} resposta` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Lista de espera: ${summary}`}
          className="glass flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold"
        >
          Lista de espera
          <span className="rounded-full bg-wait-bg px-2 text-wait">{items.length}</span>
        </button>
      ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="glass mb-3 flex min-h-16 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left"
      >
        <IconTile name="hourglass" tint="lavender" />
        <span className="grid min-w-0 flex-1">
          <span className="font-bold">Lista de espera</span>
          <span className="truncate text-sm font-semibold text-muted">{summary}</span>
        </span>
        <span className="text-2xl font-bold text-primary-text" aria-hidden="true">
          {items.length}
        </span>
      </button>
      )}
      <WaitlistQueueSheet open={open} onOpenChange={setOpen} items={items} clients={clients} serviceChoices={serviceChoices} />
    </>
  );
}
