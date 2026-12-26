"use client";

import { useActionState, useState } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { Nivel } from "@/components/ui/Nivel";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney, parseMoney } from "@/lib/money";
import { stockMoveAction } from "../actions";
import type { ProductRow } from "../core";
import { expenseTooBig, stockSheetKinds } from "../rules";
import { fieldClass } from "./ProductSheet";
import { orOffline } from "@/lib/or-offline";

/** Os quatro tipos que a folha grava; venda e devolução chegam com a Parte 2. */
export type SheetKind = "purchase" | "internal_use" | "loss" | "count";

const KINDS: { id: SheetKind; label: string; title: string }[] = [
  { id: "purchase", label: "Compra", title: "Chegou mercadoria" },
  { id: "internal_use", label: "Uso no salão", title: "Uso no salão" },
  { id: "loss", label: "Perda ou vencido", title: "Perda ou vencido" },
  { id: "count", label: "Contei", title: "Contei" },
];

const MAX_QTY = 9999;

function submitLabel(kind: SheetKind, qty: number): string {
  if (kind === "purchase") return `Somar ${qty} ao estoque`;
  if (kind === "count") return `Ajustar para ${qty}`;
  return `Tirar ${qty} do estoque`;
}

type Result = ActionResult<{ changed: boolean; expense: boolean }>;

/**
 * "Chegou mercadoria" (Compra) só soma. "Tirar do estoque" (Uso no salão, Perda ou vencido, Contei) só tira:
 * Contei ajusta para o número real, nunca acima do que o sistema tem.
 */
export function StockMoveSheet({
  product,
  kind,
  onClose,
}: {
  product: ProductRow | null;
  kind: SheetKind;
  onClose: () => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root
      direction={side}
      repositionInputs={false}
      open={product !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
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
          {/* key: cada abertura começa do zero (quantidade, custo e tipo) */}
          {product ? (
            <MoveForm key={`${product.id}:${kind}`} product={product} initialKind={kind} onDone={onClose} />
          ) : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function MoveForm({
  product,
  initialKind,
  onDone,
}: {
  product: ProductRow;
  initialKind: SheetKind;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<SheetKind>(initialKind);
  // A folha é de entrada ou de saída conforme o botão que a abriu; os tipos não cruzam
  const kinds = KINDS.filter((k) => stockSheetKinds(initialKind === "purchase" ? "in" : "out").includes(k.id));
  const maxCount = Math.max(product.stock, 0);
  const [qtyText, setQtyText] = useState(String(initialKind === "count" ? Math.max(product.stock, 0) : 1));
  const [cost, setCost] = useState(product.costCents != null ? maskMoney(String(product.costCents)) : "");
  const [asExpense, setAsExpense] = useState(true);
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: Result | null, fd: FormData) => {
    const res = await orOffline(stockMoveAction(prev, fd));
    if (res.ok) {
      if (!res.data.changed) {
        // Nem salvou nem falhou: o botão não diz nada
        salvar.solta();
        notify.info("O estoque já estava certo");
      } else await salvo("Estoque atualizado", res.data.expense ? "Despesa lançada no Financeiro" : undefined);
      onDone();
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok ? state : null;

  const qty = Number(qtyText) || 0;
  const min = kind === "count" ? 0 : 1;
  const max = kind === "count" ? maxCount : MAX_QTY;
  const setQty = (n: number) => setQtyText(String(Math.min(max, Math.max(min, n))));
  const isPurchase = kind === "purchase";
  const costCents = parseMoney(cost);
  const title = KINDS.find((k) => k.id === kind)?.title ?? "Estoque";

  function pickKind(next: SheetKind) {
    setKind(next);
    // Contei parte do que o sistema tem; as outras partem de 1
    setQtyText(String(next === "count" ? maxCount : Math.max(qty, 1)));
  }

  return (
    <>
      <div className="px-5 md:px-0">
        <Drawer.Title className="pb-1 text-xl font-bold">{title}</Drawer.Title>
        <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
          {product.name} · tem {product.stock} un.
        </Drawer.Description>
      </div>
      <div className={SHEET_SCROLL}>
        <form action={action} className="grid gap-3">
          <input type="hidden" name="productId" value={product.id} />
          <input type="hidden" name="kind" value={kind} />
          {kinds.length > 1 ? (
            <div role="radiogroup" aria-label="Motivo" className="flex flex-wrap gap-2">
              {kinds.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.id}
                  onClick={() => pickKind(k.id)}
                  className="escolha btn-glass min-h-11 rounded-full px-4 text-base font-bold aria-checked:bg-primary aria-checked:text-on-primary"
                >
                  {k.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className={kind === "count" ? "flex items-center gap-4" : "contents"}>
            {kind === "count" ? (
              <Nivel label="Nível na prateleira" icon="box" value={Math.min(qty, max)} max={max} onChange={setQty} />
            ) : null}
            <div className="grid min-w-0 flex-1 gap-1">
              <label htmlFor="move-qty" className="text-sm font-bold">
                {kind === "count" ? "Quantas tem na prateleira" : "Quantidade"}
              </label>
              <div className="flex items-center gap-2">
                <Botao
                  type="button"
                  aria-label="Diminuir"
                  onClick={() => setQty(qty - 1)}
                  disabled={qty <= min}
                  className="btn-glass grid size-13 shrink-0 place-items-center rounded-2xl disabled:opacity-50"
                >
                  <Icon name="minus" />
                </Botao>
                <input
                  id="move-qty"
                  name="qty"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={qtyText}
                  onChange={(e) => setQtyText(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className={`${fieldClass} text-center text-xl tabular-nums`}
                  aria-invalid={err?.field === "qty"}
                  autoComplete="off"
                />
                <Botao
                  type="button"
                  aria-label="Aumentar"
                  onClick={() => setQty(qty + 1)}
                  disabled={qty >= max}
                  className="btn-glass grid size-13 shrink-0 place-items-center rounded-2xl disabled:opacity-50"
                >
                  <Icon name="plus" />
                </Botao>
              </div>
              {kind === "count" ? (
                <p className="text-sm font-semibold text-muted">Tem mais do que isso? Use “Chegou mercadoria”.</p>
              ) : null}
            </div>
          </div>

          {isPurchase ? (
            <>
              <label className="grid gap-1 text-sm font-bold">
                Custo de cada (R$)
                <input
                  name="unitCost"
                  inputMode="numeric"
                  value={cost}
                  onChange={(e) => setCost(maskMoney(e.target.value))}
                  placeholder="0,00"
                  className={fieldClass}
                  aria-invalid={err?.field === "unitCost"}
                  autoComplete="off"
                />
              </label>
              <div className="flex items-center gap-3 rounded-2xl bg-soft px-4 py-3">
                <Icon name="wallet" className="text-primary-text" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">Lançar como despesa</span>
                  <span className="block text-sm font-semibold text-muted">
                    {costCents !== null
                      ? `Financeiro > Produtos · ${formatBRL(costCents * qty)}`
                      : "Financeiro > Produtos · informe o custo de cada"}
                  </span>
                </span>
                <Switch checked={asExpense} onChange={setAsExpense} label="Lançar como despesa" />
              </div>
              {asExpense ? <input type="hidden" name="asExpense" value="on" /> : null}
            </>
          ) : null}

          {err?.code === "VALIDATION" ? (
            <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
              {err.field === "unitCost"
                ? cost
                  ? asExpense && costCents !== null && expenseTooBig(qty, costCents)
                    ? "Despesa acima de R$ 99.999,99: lance em partes ou desligue a chave"
                    : "Confira o custo de cada."
                  : "Informe o custo de cada para lançar a despesa (ou desligue a chave)."
                : err.field === "qty"
                  ? kind === "count"
                    ? `Contei só abaixa o estoque (0 a ${maxCount}). Para somar, use “Chegou mercadoria”.`
                    : `Quantidade de ${min} a ${MAX_QTY}.`
                  : messageFor("VALIDATION")}
            </p>
          ) : null}
          <SaveButton pendingLabel="Salvando…" savedLabel={isPurchase && asExpense && costCents ? "Estoque e despesa salvos" : "Estoque atualizado"} salvar={salvar}>
            {submitLabel(kind, qty)}
          </SaveButton>
        </form>
      </div>
    </>
  );
}
