"use client";

import { useActionState, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { addSuggestionsAction } from "../actions";
import { suggestionsFor, type Suggestion } from "../rules";
import { fieldClass } from "./ProductSheet";
import { orOffline } from "@/lib/or-offline";

const USE_LABEL = { sale: "Revenda", internal: "Uso no salão", both: "Revenda e uso no salão" } as const;

/** Lista pronta pelo segmento do estabelecimento: marca o que tem, põe o preço e cadastra tudo de uma vez. */
export function SuggestionsSheet({
  open,
  onOpenChange,
  segments,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  segments: string[];
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-1 text-xl font-bold">Começar com sugestões</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              Marque o que você tem e ponha o preço de venda. Dá para mudar tudo depois.
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            {open ? <SuggestionsForm items={suggestionsFor(segments)} onDone={() => onOpenChange(false)} /> : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function SuggestionsForm({ items, onDone }: { items: Suggestion[]; onDone: () => void }) {
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [prices, setPrices] = useState<Record<string, string>>({});
  // Item que voltou com erro, pelo nome: a lista marcada pode mudar depois do envio
  const [errName, setErrName] = useState<string | null>(null);
  const picked = items.filter((s) => checked.has(s.name));
  const [state, action] = useActionState(async (prev: ActionResult<{ count: number }> | null, fd: FormData) => {
    const sent = (JSON.parse(String(fd.get("items"))) as { name: string }[]).map((s) => s.name);
    const res = await orOffline(addSuggestionsAction(prev, fd));
    // O erro vem como "<índice>.<campo>" na ordem do que foi enviado
    const index = !res.ok && res.field ? Number(res.field.split(".")[0]) : NaN;
    setErrName(Number.isInteger(index) ? (sent[index] ?? null) : null);
    if (res.ok) {
      notify.success(res.data.count === 1 ? "1 produto cadastrado" : `${res.data.count} produtos cadastrados`);
      onDone();
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok ? state : null;

  function toggle(name: string, on: boolean) {
    if (name === errName) setErrName(null);
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });
  }

  const payload = JSON.stringify(
    picked.map((s) => ({
      name: s.name,
      category: s.category,
      useKind: s.useKind,
      price: s.useKind === "internal" ? undefined : prices[s.name] || undefined,
    })),
  );

  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="items" value={payload} />
      <ul className="grid grid-cols-1 divide-y divide-line/60 rounded-2xl bg-white/50 px-3">
        {items.map((s) => {
          const on = checked.has(s.name);
          return (
            <li key={s.name} className="grid gap-2 py-2.5">
              {/* Botão com role checkbox, não <input>: o form da ação reinicia os campos nativos depois de enviar */}
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={s.name}
                onClick={() => toggle(s.name, !on)}
                className="flex min-h-11 items-center gap-3 text-left"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-6 shrink-0 place-items-center rounded-md border-2 ${on ? "border-primary bg-primary text-on-primary" : "border-line bg-surface"}`}
                >
                  {on ? <Icon name="check" size={16} /> : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{s.name}</span>
                  <span className="block text-sm font-semibold text-muted">
                    {s.category} · {USE_LABEL[s.useKind]}
                  </span>
                </span>
              </button>
              {on && s.useKind !== "internal" ? (
                <label className="grid gap-1 pl-9 text-sm font-bold">
                  Preço de {s.name} (R$)
                  <input
                    inputMode="numeric"
                    value={prices[s.name] ?? ""}
                    onChange={(e) => setPrices((p) => ({ ...p, [s.name]: maskMoney(e.target.value) }))}
                    placeholder="0,00"
                    className={fieldClass}
                    aria-invalid={errName === s.name}
                    autoComplete="off"
                  />
                </label>
              ) : null}
              {errName === s.name ? (
                <p role="alert" className="pl-9 text-base font-semibold text-fail">
                  Ponha o preço de venda de {s.name}.
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {err?.code === "VALIDATION" && !err.field ? (
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
          {messageFor("VALIDATION")}
        </p>
      ) : null}
      <SubmitButton pendingLabel="Cadastrando…" disabled={picked.length === 0}>
        {picked.length === 1 ? "Cadastrar 1 produto" : `Cadastrar ${picked.length} produtos`}
      </SubmitButton>
    </form>
  );
}
