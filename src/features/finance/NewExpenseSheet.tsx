"use client";

import { useActionState, useState } from "react";
import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { notify } from "@/components/feedback/toast";
import { formatMonthYear } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { createExpense } from "./actions";
import { EXPENSE_CATEGORIES } from "./expenses";
import { dueDate } from "./recurring";

export const input = "min-h-13 w-full min-w-0 rounded-2xl border px-4 text-base font-semibold";
export const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

/**
 * Lança um gasto num sheet sobre a tela, sem trocar de página.
 * Com "Repetir todo mês" ligado vira despesa fixa: já entra no mês atual e nos próximos, sozinha.
 */
export function NewExpenseSheet({
  date,
  today,
  recurring = false,
}: {
  /** Dia sugerido para o gasto avulso */
  date: string;
  /** Hoje (YYYY-MM-DD): a fixa nova entra no mês atual */
  today: string;
  /** Abre já como despesa fixa (botão "Nova despesa fixa") */
  recurring?: boolean;
}) {
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [repeat, setRepeat] = useState(recurring);
  const [dueDay, setDueDay] = useState(Number(today.slice(8, 10)));
  const ym = today.slice(0, 7);
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await createExpense(prev, fd);
    if (res.ok) {
      notify.success(repeat ? "Despesa fixa salva" : "Gasto lançado");
      setAmount("");
      setOpen(false);
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok ? state : null;

  return (
    <Drawer.Root
      direction={side}
      repositionInputs={false}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setRepeat(recurring);
      }}
    >
      <Drawer.Trigger
        className={
          recurring
            ? "btn-glass inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold text-primary-text"
            : "btn-tint min-h-12 w-full rounded-full px-4 text-base font-bold"
        }
      >
        {recurring ? (
          <>
            <Icon name="plus" size={18} />
            Nova despesa fixa
          </>
        ) : (
          "Lançar gasto"
        )}
      </Drawer.Trigger>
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
            <Drawer.Title className="pb-1 text-xl font-bold">{repeat ? "Despesa fixa" : "Lançar gasto"}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {repeat
                ? "Aluguel, luz, internet… o que se repete todo mês. Já vem lançada na virada do mês."
                : "Produtos, aluguel, contas… o que saiu do caixa do estúdio."}
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            <form action={action} className="grid gap-3">
              <label className="grid gap-1 text-sm font-bold">
                Valor (R$)
                <input
                  name="amount"
                  inputMode="numeric"
                  required
                  value={amount}
                  onChange={(e) => setAmount(maskMoney(e.target.value))}
                  placeholder="0,00"
                  className={input}
                  aria-invalid={err?.field === "amount"}
                  autoComplete="off"
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                Categoria
                <select name="category" required defaultValue={recurring ? "aluguel" : "produtos"} className={input}>
                  {EXPENSE_CATEGORIES.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm font-bold">
                {repeat ? "Nome" : "Observação (opcional)"}
                <input
                  name="note"
                  maxLength={80}
                  required={repeat}
                  placeholder={repeat ? "Ex.: Aluguel do salão" : "Ex.: Esmaltes"}
                  className={input}
                  aria-invalid={err?.field === "name"}
                  autoComplete="off"
                />
              </label>

              <div className="flex items-center gap-3 rounded-2xl bg-soft px-4 py-3">
                <Icon name="refresh" className="text-primary-text" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">Repetir todo mês</span>
                  <span className="block text-xs font-semibold text-muted">
                    Vira despesa fixa e já vem lançada na virada do mês
                  </span>
                </span>
                <Switch checked={repeat} onChange={setRepeat} label="Repetir todo mês" />
              </div>
              {repeat ? <input type="hidden" name="repeat" value="on" /> : null}

              {repeat ? (
                <>
                  <label className="grid gap-1 text-sm font-bold">
                    Vence todo dia
                    <select
                      name="dueDay"
                      value={dueDay}
                      onChange={(e) => setDueDay(Number(e.target.value))}
                      className={input}
                    >
                      {DAYS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                          {d > 28 ? " (ou o último dia do mês)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-muted">
                    Entra também em {formatMonthYear(`${ym}-01`).toLowerCase()} (dia{" "}
                    {Number(dueDate(ym, dueDay).slice(8))}). Meses passados não entram.
                  </p>
                </>
              ) : (
                <label className="grid gap-1 text-sm font-bold">
                  Dia
                  <input name="spentOn" type="date" required defaultValue={date} className={input} />
                </label>
              )}

              {err?.code === "VALIDATION" ? (
                <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                  {err.field === "amount"
                    ? "Informe um valor maior que zero."
                    : err.field === "name"
                      ? "Dê um nome para a despesa fixa."
                      : messageFor("VALIDATION")}
                </p>
              ) : null}
              <SubmitButton pendingLabel={repeat ? "Salvando…" : "Lançando…"}>
                {repeat ? "Salvar despesa fixa" : "Lançar"}
              </SubmitButton>
            </form>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
