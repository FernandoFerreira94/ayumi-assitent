"use client";

import { useActionState, useEffect, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SaveButton } from "@/components/feedback/SaveButton";
import { Botao } from "@/components/ui/Botao";
import { useSalvo } from "@/components/feedback/useSalvo";
import { notify } from "@/components/feedback/toast";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { TypeToConfirmSheet } from "@/components/ui/TypeToConfirmSheet";
import { formatShortDate, todayStr } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney, parseMoney } from "@/lib/money";
import { confirmIdentity } from "@/features/native/lock";
import { deleteProductAction, productHistoryAction, saveProductAction, type HistoryRow } from "../actions";
import type { ProductRow } from "../core";
import { marginPct, type StockKind, type UseKind } from "../rules";
import type { SheetKind } from "./StockMoveSheet";
import { orOffline } from "@/lib/or-offline";

export const fieldClass = "min-h-13 w-full min-w-0 rounded-2xl border px-4 text-base font-semibold";

const USE_KINDS: { id: UseKind; label: string }[] = [
  { id: "sale", label: "Revenda" },
  { id: "internal", label: "Uso no salão" },
  { id: "both", label: "Os dois" },
];

const FIELD_ERRORS: Record<string, string> = {
  name: "Dê um nome ao produto.",
  price: "Produto de revenda precisa de preço de venda válido.",
  cost: "Confira o custo.",
  minStock: "Estoque mínimo de 0 a 9999.",
  initialQty: "Quantidade inicial de 0 a 9999.",
  category: "Categoria com até 24 letras.",
};

const KIND_LABEL: Record<StockKind, string> = {
  purchase: "Compra",
  sale: "Venda",
  internal_use: "Uso no salão",
  loss: "Perda",
  count: "Contagem",
  return: "Devolução",
};

const centsText = (cents: number | null) => (cents == null ? "" : maskMoney(String(cents)));

/**
 * Folha do produto: cadastro (`creating`) ou ficha com editar, histórico, "Chegou mercadoria" e Excluir.
 * Ações de estoque abrem a StockMoveSheet (`onMove`), que fecha esta antes.
 */
export function ProductSheet({
  product,
  creating,
  categories,
  onClose,
  onMove,
  onSell,
}: {
  product: ProductRow | null;
  creating: boolean;
  /** Categorias já usadas nos produtos do estúdio */
  categories: string[];
  onClose: () => void;
  onMove: (productId: string, kind: SheetKind) => void;
  onSell?: (productId: string) => void;
}) {
  const side = useSheetSide();
  const open = creating || product !== null;
  const [confirming, setConfirming] = useState(false);

  async function remove(p: ProductRow): Promise<boolean> {
    if (!(await confirmIdentity("Excluir o produto"))) return false;
    const fd = new FormData();
    fd.set("id", p.id);
    const res = await orOffline(deleteProductAction(null, fd));
    if (!res.ok) {
      notify.error(res.code);
      return false;
    }
    if (res.data.result === "deleted") notify.success(`${p.name} excluído`);
    else notify.success(`${p.name} arquivado`, "Tinha movimentos de estoque: o histórico fica guardado.");
    onClose();
    return true;
  }

  return (
    <>
      <Drawer.Root
        direction={side}
        repositionInputs={false}
        open={open}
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
            <div className="px-5 md:px-0">
              <Drawer.Title className="pb-1 text-xl font-bold">{product ? product.name : "Novo produto"}</Drawer.Title>
              <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
                {product
                  ? `Tem ${product.stock} un. no estoque`
                  : "O que você vende para o cliente ou usa no atendimento."}
              </Drawer.Description>
            </div>
            <div className={SHEET_SCROLL}>
              {product && onSell && product.useKind !== "internal" && product.priceCents !== null ? (
                <Botao
                  type="button"
                  onClick={() => onSell(product.id)}
                  className="btn-tint mb-2 inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl px-3 text-base font-bold"
                >
                  <Icon name="coins" size={18} />
                  Vender
                </Botao>
              ) : null}
              {product ? (
                <div className="mb-4 grid grid-cols-2 gap-2">
                  <Botao
                    type="button"
                    onClick={() => onMove(product.id, "purchase")}
                    className="btn-tint inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-3 text-base font-bold"
                  >
                    <Icon name="plus" size={18} />
                    Chegou mercadoria
                  </Botao>
                  <Botao
                    type="button"
                    onClick={() => onMove(product.id, "internal_use")}
                    className="btn-glass inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl px-3 text-base font-bold text-primary-text"
                  >
                    <Icon name="minus" size={18} />
                    Tirar do estoque
                  </Botao>
                </div>
              ) : null}
              {open ? (
                <ProductForm
                  key={product?.id ?? "novo"}
                  product={product}
                  categories={categories}
                  onSaved={onClose}
                />
              ) : null}
              {product ? (
                <>
                  <History key={`${product.id}:${product.stock}`} productId={product.id} />
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl px-4 text-base font-bold text-fail"
                  >
                    <Icon name="trash" size={18} />
                    Excluir produto
                  </button>
                </>
              ) : null}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      {product ? (
        <TypeToConfirmSheet
          open={confirming}
          onOpenChange={setConfirming}
          title={`Excluir ${product.name}?`}
          description="Sem entradas ou saídas, o produto some de vez. Com histórico, ele sai da lista e o histórico fica guardado."
          word="excluir"
          confirmLabel="Excluir"
          onConfirm={() => remove(product)}
        />
      ) : null}
    </>
  );
}

function ProductForm({
  product,
  categories,
  onSaved,
}: {
  product: ProductRow | null;
  categories: string[];
  onSaved: () => void;
}) {
  // Campos controlados: o form da ação reinicia os não controlados, e um erro apagaria o que foi digitado
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  // "Nova" abre o campo de texto; categoria atual que não está na lista também entra como opção
  const [newCategory, setNewCategory] = useState(false);
  const options = category && !categories.includes(category) && !newCategory ? [...categories, category] : categories;
  const [initialQty, setInitialQty] = useState("");
  const [minStock, setMinStock] = useState(product?.minStock != null ? String(product.minStock) : "");
  const [useKind, setUseKind] = useState<UseKind>(product?.useKind ?? "sale");
  const [price, setPrice] = useState(centsText(product?.priceCents ?? null));
  const [cost, setCost] = useState(centsText(product?.costCents ?? null));
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult<{ id: string }> | null, fd: FormData) => {
    const res = await orOffline(saveProductAction(prev, fd));
    if (res.ok) {
      await salvo(product ? "Produto salvo" : "Produto cadastrado");
      onSaved();
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok ? state : null;
  const margin = useKind === "internal" ? null : marginPct(parseMoney(price), parseMoney(cost));

  return (
    <form action={action} className="grid gap-3">
      {product ? <input type="hidden" name="id" value={product.id} /> : null}
      <label className="grid gap-1 text-sm font-bold">
        Nome
        <input
          name="name"
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex.: Pomada modeladora"
          className={fieldClass}
          aria-invalid={err?.field === "name"}
          autoComplete="off"
        />
      </label>
      <div className="grid gap-1">
        <p id="use-kind-label" className="pb-1 text-sm font-bold text-primary-text">
          Para que serve
        </p>
        <input type="hidden" name="useKind" value={useKind} />
        {/* Botões com role radio, não <input>: o form da ação reinicia os campos nativos depois de enviar */}
        <div role="radiogroup" aria-labelledby="use-kind-label" className="flex flex-wrap gap-2">
          {USE_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={useKind === k.id}
              onClick={() => setUseKind(k.id)}
              className="escolha btn-glass min-h-11 rounded-full px-4 text-base font-bold aria-checked:bg-primary aria-checked:text-on-primary"
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {useKind !== "internal" ? (
          <label className="grid gap-1 text-sm font-bold">
            Preço de venda (R$)
            <input
              name="price"
              inputMode="numeric"
              value={price}
              onChange={(e) => setPrice(maskMoney(e.target.value))}
              placeholder="0,00"
              className={fieldClass}
              aria-invalid={err?.field === "price"}
              autoComplete="off"
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-sm font-bold">
          Custo (R$, opcional)
          <input
            name="cost"
            inputMode="numeric"
            value={cost}
            onChange={(e) => setCost(maskMoney(e.target.value))}
            placeholder="0,00"
            className={fieldClass}
            aria-invalid={err?.field === "cost"}
            autoComplete="off"
          />
        </label>
      </div>
      {margin !== null ? (
        <p className={`text-base font-bold ${margin < 0 ? "text-fail" : "text-ok"}`}>Margem de {margin}%</p>
      ) : null}
      <div className="grid gap-1">
        <p id="category-label" className="pb-1 text-sm font-bold">
          Categoria (opcional)
        </p>
        <input type="hidden" name="category" value={category} />
        <div role="radiogroup" aria-labelledby="category-label" className="flex flex-wrap gap-2">
          {options.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={!newCategory && category === c}
              onClick={() => {
                setNewCategory(false);
                setCategory(category === c ? "" : c);
              }}
              className="escolha btn-glass min-h-11 rounded-full px-4 text-base font-bold aria-checked:bg-primary aria-checked:text-on-primary"
            >
              {c}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={newCategory}
            onClick={() => {
              setNewCategory(true);
              setCategory("");
            }}
            className="escolha btn-glass inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-base font-bold aria-checked:bg-primary aria-checked:text-on-primary"
          >
            <Icon name="plus" size={16} />
            Nova categoria
          </button>
        </div>
        {newCategory ? (
          <input
            maxLength={24}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Ex.: Cabelo"
            aria-label="Nome da nova categoria"
            className={fieldClass}
            aria-invalid={err?.field === "category"}
            autoComplete="off"
            autoFocus
          />
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm font-bold">
          Estoque mínimo
          <input
            name="minStock"
            inputMode="numeric"
            pattern="[0-9]*"
            value={minStock}
            onChange={(e) => setMinStock(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="Opcional"
            className={fieldClass}
            aria-invalid={err?.field === "minStock"}
            autoComplete="off"
          />
        </label>
      </div>
      {!product ? (
        <label className="grid gap-1 text-sm font-bold">
          Quantidade inicial (opcional)
          <input
            name="initialQty"
            inputMode="numeric"
            pattern="[0-9]*"
            value={initialQty}
            onChange={(e) => setInitialQty(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="Quantas unidades você tem agora"
            className={fieldClass}
            aria-invalid={err?.field === "initialQty"}
            autoComplete="off"
          />
        </label>
      ) : null}
      {err?.code === "VALIDATION" ? (
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
          {FIELD_ERRORS[err.field ?? ""] ?? messageFor("VALIDATION")}
        </p>
      ) : null}
      <SaveButton
        pendingLabel="Salvando…"
        glassLabel={product ? "Salvar produto" : "Cadastrar produto"}
        savedLabel={product ? "Produto salvo" : "Produto cadastrado"}
        salvar={salvar}
      >
        {product ? "Salvar" : "Cadastrar"}
      </SaveButton>
    </form>
  );
}

/** Últimos movimentos do produto; carrega ao abrir (e de novo quando o estoque muda, pela `key`). */
function History({ productId }: { productId: string }) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    void productHistoryAction(productId)
      .then((res) => {
        if (!alive) return;
        if (res.ok) setRows(res.data);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [productId]);

  return (
    <section aria-label="Histórico" className="mt-5 grid gap-2">
      <h3 className="text-sm font-bold uppercase tracking-wide text-muted">Histórico</h3>
      {failed ? (
        <p className="text-base font-semibold text-fail">Não deu para carregar o histórico agora.</p>
      ) : rows === null ? (
        <p className="flex items-center gap-2 text-base font-semibold text-muted">
          <span className="spin" aria-hidden="true" />
          Carregando…
        </p>
      ) : rows.length === 0 ? (
        <p className="text-base font-semibold text-muted">Nenhuma entrada ou saída ainda.</p>
      ) : (
        <ul className="grid grid-cols-1 divide-y divide-line/60 rounded-2xl bg-white/50 px-3">
          {rows.map((r, i) => (
            <li key={i} className="flex min-h-12 items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{KIND_LABEL[r.kind]}</span>
                <span className="block text-sm font-semibold text-muted">
                  {[r.createdByName, r.reason, formatShortDate(todayStr(new Date(r.occurredAt)))]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className={`font-bold tabular-nums ${r.qty < 0 ? "text-fail" : "text-ok"}`}>
                {r.qty > 0 ? `+${r.qty}` : r.qty} un.
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
