"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useActionState, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { SaveButton } from "@/components/feedback/SaveButton";
import { useSalvo } from "@/components/feedback/useSalvo";
import { notify } from "@/components/feedback/toast";
import { formatMonthYear } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { createExpense } from "./actions";
import { DateField } from "@/components/ui/DateField";
import { CategoryField } from "./CategoryField";
import type { CustomCategoryRow } from "./category-ui";
import { DueDayField } from "./DueDayField";
import { dueDate } from "./recurring";
import { orOffline } from "@/lib/or-offline";
import { keepTyped } from "@/lib/keep-typed";

export const input = "min-h-13 w-full min-w-0 rounded-2xl border px-4 text-base font-semibold";

/**
 * Lança uma despesa num sheet sobre a tela, sem trocar de página.
 * Com "Repetir todo mês" ligado vira despesa fixa: já entra no mês atual e nos próximos, sozinha.
 */
export function NewExpenseSheet({
  date,
  today,
  recurring = false,
  categories,
  openFromUrl = false,
  trigger = true,
  open: controlledOpen,
  onOpenChange,
}: {
  /** Dia sugerido para a despesa avulsa */
  date: string;
  /** Hoje (YYYY-MM-DD): a fixa nova entra no mês atual */
  today: string;
  /** Abre já como despesa fixa (botão "Nova despesa fixa") */
  recurring?: boolean;
  /** Categorias criadas pelo salão (sem elas, o seletor busca sozinho) */
  categories?: CustomCategoryRow[];
  /** Abre sozinha com `?abrir=despesa` (destino da busca) e tira o parâmetro da URL ao fechar. Só a instância principal da tela. */
  openFromUrl?: boolean;
  /** Controlada de fora (+ da barra): `trigger={false}` com `open`/`onOpenChange`. */
  trigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const side = useSheetSide();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const wantsOpen = params.get("abrir") === "despesa";
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [amount, setAmount] = useState("");
  const [repeat, setRepeat] = useState(recurring);
  // Vale também com a tela já aberta: a busca navega para a mesma rota com o parâmetro novo
  // (ajuste de estado durante a renderização, sem efeito: abre uma vez por vez que o parâmetro aparece)
  const [urlSeen, setUrlSeen] = useState(false);
  if (openFromUrl && wantsOpen !== urlSeen) {
    setUrlSeen(wantsOpen);
    if (wantsOpen) {
      setOpen(true);
      setRepeat(recurring);
    }
  }
  /** Tira `?abrir=despesa` da URL (mantém o resto, como o mês); sem isso a busca não reabriria a folha na mesma tela. */
  const clearUrl = () => {
    if (!openFromUrl || !wantsOpen) return;
    const rest = new URLSearchParams(params);
    rest.delete("abrir");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const [dueDay, setDueDay] = useState(Number(today.slice(8, 10)));
  const ym = today.slice(0, 7);
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(createExpense(prev, fd));
    if (res.ok) {
      await salvo(repeat ? "Despesa fixa salva" : "Despesa lançada");
      setAmount("");
      setOpen(false);
      clearUrl();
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
        else clearUrl();
      }}
    >
      {trigger ? (
        <Botao
          como={Drawer.Trigger}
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
            "Lançar despesa"
          )}
        </Botao>
      ) : null}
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
            <Drawer.Title className="pb-1 text-xl font-bold">{repeat ? "Despesa fixa" : "Lançar despesa"}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {repeat
                ? "Aluguel, luz, internet… o que se repete todo mês. Já vem lançada na virada do mês."
                : "Produtos, aluguel, contas… o que saiu do caixa do estabelecimento."}
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            <form action={action} onReset={keepTyped} className="grid gap-3">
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
              <CategoryField custom={categories} defaultId={recurring ? "aluguel" : "produtos"} />
              <label className="grid gap-1 text-sm font-bold">
                {repeat ? "Nome" : "Observação (opcional)"}
                <input
                  name="note"
                  maxLength={80}
                  required={repeat}
                  placeholder={repeat ? "Ex.: Aluguel" : "Ex.: Esmaltes"}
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
                  <DueDayField value={dueDay} onChange={setDueDay} />
                  <p className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-muted">
                    Entra também em {formatMonthYear(`${ym}-01`).toLowerCase()} (dia{" "}
                    {Number(dueDate(ym, dueDay).slice(8))}). Meses passados não entram.
                  </p>
                </>
              ) : (
                <DateField name="spentOn" label="Dia" today={today} defaultValue={date} />
              )}

              {err?.code === "VALIDATION" ? (
                <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                  {err.field === "amount"
                    ? "Informe um valor maior que zero."
                    : err.field === "category"
                      ? "Essa categoria não existe mais. Escolha outra."
                      : err.field === "name"
                        ? "Dê um nome para a despesa fixa."
                        : messageFor("VALIDATION")}
                </p>
              ) : null}
              <SaveButton
                pendingLabel={repeat ? "Salvando…" : "Lançando…"}
                savedLabel={repeat ? "Despesa fixa salva" : "Despesa lançada"}
                salvar={salvar}
              >
                {repeat ? "Salvar despesa fixa" : "Lançar"}
              </SaveButton>
            </form>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
