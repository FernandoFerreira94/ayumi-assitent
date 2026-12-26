"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";
import { buyPackAction } from "@/features/billing/pack-actions";
import { packs, type PackId } from "@/features/billing/packs";
import { Spinner } from "@/features/billing/ui/PlanSheetShell";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { Sheet } from "./Sheet";

const METHODS = [
  { id: "pix", label: "Pix" },
  { id: "card", label: "Cartão" },
] as const;
type Method = (typeof METHODS)[number]["id"];

const longDay = (day: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );

/** Comprar um pacote: escolhe, e o pagamento é na página do Mercado Pago. O valor é sempre o do servidor. */
export function BuyPackSheet({ open, onClose, lastDay }: { open: boolean; onClose: () => void; lastDay: string }) {
  const [packId, setPackId] = useState<PackId>(packs[0].id);
  const [method, setMethod] = useState<Method>("pix");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ErrorCode | null>(null);
  const pack = packs.find((p) => p.id === packId) ?? packs[0];

  // Quem volta do Mercado Pago pelo "voltar" recebe a página guardada, ainda ocupada
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function pay() {
    setBusy(true);
    setFailure(null);
    try {
      const r = await buyPackAction({ packId: pack.id, method });
      if (r.ok) {
        // Segue ocupado: a página troca para a do Mercado Pago
        window.location.assign(r.data.url);
        return;
      }
      setFailure(r.code);
    } catch {
      setFailure("NETWORK");
    }
    setBusy(false);
  }

  function close() {
    if (busy) return;
    setFailure(null);
    onClose();
  }

  return (
    <Sheet
      open={open}
      title="Comprar mensagens"
      onClose={close}
      actions={
        <>
          {failure ? (
            <p role="alert" className="text-center font-bold text-fail">
              {messageFor(failure)}
            </p>
          ) : null}
          <Botao
            type="button"
            onClick={() => void pay()}
            disabled={busy}
            aria-busy={busy}
            className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-70"
          >
            {busy ? (
              <>
                <Spinner /> Abrindo o Mercado Pago…
              </>
            ) : (
              `Pagar ${formatBRL(pack.cents)}`
            )}
          </Botao>
          <p className="text-center text-xs font-semibold text-muted">
            Pagamento único pelo Mercado Pago. O saldo entra quando o pagamento é confirmado.
          </p>
        </>
      }
    >
      <fieldset disabled={busy} className="grid gap-2.5">
        <legend className="sr-only">Pacote</legend>
        {packs.map((p) => {
          const on = p.id === pack.id;
          return (
            <label
              key={p.id}
              className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 font-bold ${on ? "border-primary bg-soft" : "border-line"}`}
            >
              <input
                type="radio"
                name="wa-pack"
                checked={on}
                onChange={() => setPackId(p.id)}
                className="size-5 flex-none accent-[var(--primary)]"
              />
              <span className="flex-1">{p.messages.toLocaleString("pt-BR")} mensagens</span>
              <span className="text-lg tabular-nums">{formatBRL(p.cents)}</span>
            </label>
          );
        })}
      </fieldset>
      <p className="flex gap-2.5 text-sm font-semibold text-muted">
        <Icon name="calendar" size={18} className="mt-0.5 flex-none text-primary-text" />
        Vale até {longDay(lastDay)}, o fim do mês que vem. As do plano são usadas primeiro.
      </p>
      <fieldset disabled={busy} className="grid grid-cols-2 gap-1 rounded-full bg-soft p-1">
        <legend className="sr-only">Forma de pagamento</legend>
        {METHODS.map((m) => (
          <label key={m.id} className="cursor-pointer">
            <input
              type="radio"
              name="wa-pay"
              checked={method === m.id}
              onChange={() => setMethod(m.id)}
              className="peer sr-only"
            />
            <span className="flex min-h-11 items-center justify-center gap-2 rounded-full font-bold text-muted peer-checked:bg-white peer-checked:text-fg peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
              <Icon name={m.id} size={18} />
              {m.label}
            </span>
          </label>
        ))}
      </fieldset>
    </Sheet>
  );
}
