"use client";

import { useActionState, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { SaveButton } from "@/components/feedback/SaveButton";
import { useSalvo } from "@/components/feedback/useSalvo";
import { notify } from "@/components/feedback/toast";
import { formatBRL, formatMonthYear } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { confirmIdentity } from "@/features/native/lock";
import { deleteExpense, editExpense } from "./actions";
import { DateField } from "@/components/ui/DateField";
import { CategoryField } from "./CategoryField";
import { catalog, type CustomCategoryRow } from "./category-ui";
import { categoryLabel, type ExpenseRow } from "./expenses";
import { input } from "./NewExpenseSheet";
import { orOffline } from "@/lib/or-offline";
import { keepTyped } from "@/lib/keep-typed";

const toMask = (cents: number) => maskMoney(String(cents));

/**
 * Muda ou apaga uma despesa lançada. Numa despesa de despesa fixa, muda só aquele mês (o molde segue igual).
 * Controlado por quem abre (uma folha só para a lista inteira).
 */
export function EditExpenseSheet({
  expense,
  moldCents,
  onClose,
  categories,
  today,
}: {
  expense: ExpenseRow | null;
  /** Valor do molde, quando a despesa veio de uma despesa fixa */
  moldCents?: number;
  onClose: () => void;
  categories?: CustomCategoryRow[];
  /** Hoje no fuso do estúdio (atalhos Hoje e Ontem) */
  today: string;
}) {
  const side = useSheetSide();
  // Guarda o última despesa aberta para a folha não esvaziar enquanto fecha
  const [shown, setShown] = useState(expense);
  const [amount, setAmount] = useState("");
  const [removing, startRemove] = useTransition();
  // Abriu outra despesa: ajusta durante o render (sem efeito em cascata)
  const [prev, setPrev] = useState(expense);
  if (expense !== prev) {
    setPrev(expense);
    if (expense) {
      setShown(expense);
      setAmount(toMask(expense.amountCents));
    }
  }
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(editExpense(prev, fd));
    if (res.ok) {
      await salvo(shown?.recurringId ? `Valor de ${monthName(shown.spentOn)} ajustado` : "Despesa atualizada");
      onClose();
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok ? state : null;

  async function remove() {
    if (!shown) return;
    if (!(await confirmIdentity("Excluir a despesa"))) return;
    startRemove(async () => {
      const res = await orOffline(deleteExpense(shown.id));
      if (res.ok) {
        notify.success(shown.recurringId ? `Tirado de ${monthName(shown.spentOn)}` : "Despesa removida");
        onClose();
      } else notify.error(res.code, remove);
    });
  }

  const fixed = Boolean(shown?.recurringId);
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={!!expense} onOpenChange={(o) => !o && onClose()}>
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
            <Drawer.Title className="pb-1 text-xl font-bold">
              {shown
                ? `${shown.note || categoryLabel(shown.category, catalog(categories ?? []))}${fixed ? ` · ${monthName(shown.spentOn)}` : ""}`
                : ""}
            </Drawer.Title>
            <Drawer.Description className="flex items-center gap-2 pb-4 text-sm font-semibold text-muted">
              {fixed ? (
                <>
                  <FixedBadge />
                  Muda só este mês
                </>
              ) : (
                "Corrija o valor, a categoria ou o dia."
              )}
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            {shown ? (
              <form key={shown.id} action={action} onReset={keepTyped} className="grid gap-3">
                <input type="hidden" name="id" value={shown.id} />
                <label className="grid gap-1 text-sm font-bold">
                  {fixed ? "Valor deste mês (R$)" : "Valor (R$)"}
                  <input
                    name="amount"
                    inputMode="numeric"
                    required
                    value={amount}
                    onChange={(e) => setAmount(maskMoney(e.target.value))}
                    className={input}
                    aria-invalid={err?.field === "amount"}
                    autoComplete="off"
                  />
                </label>
                <CategoryField custom={categories} defaultId={shown.category} />
                <DateField name="spentOn" label="Dia" today={today} defaultValue={shown.spentOn} />
                <label className="grid gap-1 text-sm font-bold">
                  {fixed ? "Nome" : "Observação (opcional)"}
                  <input
                    name="note"
                    maxLength={80}
                    defaultValue={shown.note ?? ""}
                    className={input}
                    autoComplete="off"
                  />
                </label>
                {fixed && moldCents !== undefined ? (
                  <p className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-muted">
                    Os próximos meses seguem {formatBRL(moldCents)}. Para mudar todos, edite a despesa fixa.
                  </p>
                ) : null}
                {err?.code === "VALIDATION" ? (
                  <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                    {err.field === "amount" ? "Informe um valor maior que zero." : messageFor("VALIDATION")}
                  </p>
                ) : null}
                <SaveButton
                  pendingLabel="Salvando…"
                  glassLabel={fixed ? undefined : "Salvar despesa"}
                  savedLabel={fixed ? "Mês ajustado" : "Despesa salva"}
                  salvar={salvar}
                >
                  {fixed ? "Salvar este mês" : "Salvar"}
                </SaveButton>
                <Botao
                  type="button"
                  onClick={remove}
                  disabled={removing}
                  aria-busy={removing}
                  className="btn-glass inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold text-fail! disabled:opacity-60"
                >
                  {removing ? <span className="spin" aria-hidden="true" /> : <Icon name="trash" size={18} />}
                  {fixed ? "Tirar deste mês" : "Apagar despesa"}
                </Botao>
              </form>
            ) : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const monthName = (date: string) =>
  formatMonthYear(`${date.slice(0, 7)}-01`)
    .split(" ")[0]
    .toLowerCase();

/** Selo "Fixa" das despesas lançadas por uma despesa fixa. */
export function FixedBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-primary-text">
      <Icon name="refresh" size={12} />
      Fixa
    </span>
  );
}
