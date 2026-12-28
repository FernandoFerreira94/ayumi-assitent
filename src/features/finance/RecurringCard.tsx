"use client";

import { useActionState, useState, useTransition } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { confirmIdentity } from "@/features/native/lock";
import { notify } from "@/components/feedback/toast";
import { formatBRL, formatMonthYear } from "@/lib/dates";
import { messageFor, type ActionResult } from "@/lib/errors";
import { maskMoney } from "@/lib/money";
import { editRecurring, setRecurringStatus } from "./actions";
import { CategoryField } from "./CategoryField";
import { catalog, findCat, type CustomCategoryRow, type ExpenseCat } from "./category-ui";
import { DueDayField } from "./DueDayField";
import { NewExpenseSheet, input } from "./NewExpenseSheet";
import { allLaunched, dueLabel, monthlyTotal, type RecurringRow, type RecurringStatus } from "./recurring";
import { orOffline } from "@/lib/or-offline";
import { keepTyped } from "@/lib/keep-typed";

/** Quantas aparecem no cartão; o resto fica em "Ver todas". */
const PREVIEW = 3;

const monthName = (ym: string) => formatMonthYear(`${ym}-01`).split(" ")[0].toLowerCase();

function StatusChip({ status }: { status: RecurringStatus }) {
  if (status === "active") return null;
  return status === "paused" ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-wait-bg px-2 py-0.5 text-xs font-bold text-wait">
      <Icon name="pause" size={12} />
      Pausada
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-muted">Encerrada</span>
  );
}

function Row({ r, cats, onOpen }: { r: RecurringRow; cats: ExpenseCat[]; onOpen: (r: RecurringRow) => void }) {
  const ui = findCat(cats, r.category);
  return (
    <li className={r.status === "ended" ? "opacity-60" : ""}>
      <button
        type="button"
        onClick={() => onOpen(r)}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left active:bg-soft md:hover:bg-soft/50"
        aria-label={`Editar ${r.name}, ${formatBRL(r.amountCents)}, ${dueLabel(r.dueDay)}`}
      >
        <IconTile name={ui.icon} tint={ui.tint} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-bold">{r.name}</span>
            <StatusChip status={r.status} />
          </span>
          <span className="block text-xs font-semibold text-muted">{dueLabel(r.dueDay)}</span>
        </span>
        <span className="font-bold tabular-nums">{formatBRL(r.amountCents)}</span>
      </button>
    </li>
  );
}

/**
 * Caixa "Despesas fixas" do Financeiro: total por mês das ativas em destaque, as maiores e "Ver todas".
 * Tocar numa fixa abre a folha de editar (valor, dia, pausar, encerrar).
 */
export function RecurringCard({
  rows,
  today,
  viewing,
  categories,
}: {
  rows: RecurringRow[];
  today: string;
  viewing: string;
  categories: CustomCategoryRow[];
}) {
  const cats = catalog(categories);
  const [listOpen, setListOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRow | null>(null);
  const ym = today.slice(0, 7);
  const live = rows.filter((r) => r.status !== "ended");
  const preview = live.slice(0, PREVIEW);
  const open = (r: RecurringRow) => {
    setListOpen(false);
    setEditing(r);
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <h2 id="fixas" className="flex-1 text-sm font-bold uppercase tracking-wide text-muted">
          Despesas fixas
        </h2>
        {viewing === ym && allLaunched(rows, ym) ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-ok-bg px-2 py-0.5 text-xs font-bold text-ok">
            <Icon name="check" size={12} />
            {monthName(ym)} lançadas
          </span>
        ) : null}
      </div>
      {live.length ? (
        <>
          <p className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tabular-nums">{formatBRL(monthlyTotal(rows))}</span>
            <span className="text-sm font-semibold text-muted">por mês</span>
          </p>
          <ul className="-mx-2 grid grid-cols-1">
            {preview.map((r) => (
              <Row key={r.id} r={r} cats={cats} onOpen={open} />
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm font-semibold text-muted">
          Aluguel, luz, internet… cadastre uma vez e ela entra sozinha todo mês, no dia do vencimento.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <NewExpenseSheet date={today} today={today} recurring categories={categories} />
        {rows.length > preview.length ? (
          <button
            type="button"
            onClick={() => setListOpen(true)}
            className="min-h-11 rounded-full px-4 text-sm font-bold text-primary-text"
          >
            Ver todas ({rows.length})
          </button>
        ) : null}
      </div>

      <AllSheet open={listOpen} onOpenChange={setListOpen} rows={rows} cats={cats} onPick={open} />
      <EditRecurringSheet row={editing} ym={ym} categories={categories} onClose={() => setEditing(null)} />
    </>
  );
}

function AllSheet({
  open,
  onOpenChange,
  rows,
  cats,
  onPick,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  rows: RecurringRow[];
  cats: ExpenseCat[];
  onPick: (r: RecurringRow) => void;
}) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[88dvh] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-1 text-xl font-bold">Despesas fixas</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
              Entram sozinhas no começo de cada mês, com a data do vencimento.
            </Drawer.Description>
            <p className="flex items-baseline gap-1.5 pb-2">
              <span className="text-3xl font-bold tabular-nums">{formatBRL(monthlyTotal(rows))}</span>
              <span className="text-sm font-semibold text-muted">por mês (ativas)</span>
            </p>
          </div>
          <div className={SHEET_SCROLL}>
            <ul className="-mx-2 grid grid-cols-1">
              {rows.map((r) => (
                <Row key={r.id} r={r} cats={cats} onOpen={onPick} />
              ))}
            </ul>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function EditRecurringSheet({
  row,
  ym,
  categories,
  onClose,
}: {
  row: RecurringRow | null;
  ym: string;
  categories: CustomCategoryRow[];
  onClose: () => void;
}) {
  const side = useSheetSide();
  const [shown, setShown] = useState(row);
  const [amount, setAmount] = useState("");
  const [alsoMonth, setAlsoMonth] = useState(true);
  const [busy, startBusy] = useTransition();
  const [busyKind, setBusyKind] = useState<RecurringStatus | null>(null);
  const [prev, setPrev] = useState(row);
  if (row !== prev) {
    setPrev(row);
    if (row) {
      setShown(row);
      setAmount(maskMoney(String(row.amountCents)));
      setAlsoMonth(true);
    }
  }
  const launchedNow = Boolean(shown?.lastMonth && shown.lastMonth >= `${ym}-01`);
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(editRecurring(prev, fd));
    if (res.ok) {
      await salvo("Despesa fixa atualizada");
      onClose();
    } else if (res.code !== "VALIDATION") notify.error(res.code);
    return res;
  }, null);
  const err = state && !state.ok ? state : null;

  async function status(next: RecurringStatus) {
    if (!shown) return;
    // Só encerrar não tem volta; o "Tentar de novo" passa por aqui outra vez
    if (next === "ended" && !(await confirmIdentity("Encerrar a despesa fixa"))) return;
    setBusyKind(next);
    startBusy(async () => {
      const res = await orOffline(setRecurringStatus(shown.id, next));
      if (res.ok) {
        notify.success(
          next === "paused"
            ? "Despesa fixa pausada"
            : next === "ended"
              ? "Despesa fixa encerrada"
              : "Despesa fixa retomada",
        );
        onClose();
      } else notify.error(res.code, () => status(next));
    });
  }

  const ended = shown?.status === "ended";
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={!!row} onOpenChange={(o) => !o && onClose()}>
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
            <Drawer.Title className="pb-1 text-xl font-bold">{shown?.name}</Drawer.Title>
            <Drawer.Description className="flex items-center gap-2 pb-4 text-sm font-semibold text-muted">
              Despesa fixa · {shown ? dueLabel(shown.dueDay) : ""}
              {shown ? <StatusChip status={shown.status} /> : null}
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            {shown && !ended ? (
              <form key={shown.id} action={action} onReset={keepTyped} className="grid gap-3">
                <input type="hidden" name="id" value={shown.id} />
                <label className="grid gap-1 text-sm font-bold">
                  Valor (R$)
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
                <DueDayField defaultValue={shown.dueDay} />
                <label className="grid gap-1 text-sm font-bold">
                  Nome
                  <input
                    name="name"
                    required
                    maxLength={80}
                    defaultValue={shown.name}
                    className={input}
                    aria-invalid={err?.field === "name"}
                    autoComplete="off"
                  />
                </label>
                {launchedNow ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-soft px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">Mudar também em {monthName(ym)}</span>
                      <span className="block text-xs font-semibold text-muted">
                        {monthName(ym).charAt(0).toUpperCase() + monthName(ym).slice(1)} já foi lançado. Desligado, muda
                        só a partir do mês que vem.
                      </span>
                    </span>
                    <Switch checked={alsoMonth} onChange={setAlsoMonth} label={`Mudar também em ${monthName(ym)}`} />
                  </div>
                ) : null}
                {launchedNow && alsoMonth ? <input type="hidden" name="alsoMonth" value="on" /> : null}
                {err?.code === "VALIDATION" ? (
                  <p role="alert" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                    {err.field === "amount"
                      ? "Informe um valor maior que zero."
                      : err.field === "name"
                        ? "Dê um nome para a despesa fixa."
                        : messageFor("VALIDATION")}
                  </p>
                ) : null}
                <SaveButton pendingLabel="Salvando…" savedLabel="Despesa atualizada" salvar={salvar}>
                  Salvar
                </SaveButton>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
                  <Botao
                    type="button"
                    onClick={() => status(shown.status === "paused" ? "active" : "paused")}
                    disabled={busy}
                    aria-busy={busy && busyKind !== "ended"}
                    className="btn-glass inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold text-primary-text disabled:opacity-60"
                  >
                    {busy && busyKind !== "ended" ? (
                      <span className="spin" aria-hidden="true" />
                    ) : (
                      <Icon name={shown.status === "paused" ? "play" : "pause"} size={18} />
                    )}
                    {shown.status === "paused" ? "Retomar" : "Pausar"}
                  </Botao>
                  <Botao
                    data-ajuda="encerrar-despesa"
                    type="button"
                    onClick={() => status("ended")}
                    disabled={busy}
                    aria-busy={busy && busyKind === "ended"}
                    className="btn-glass inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold text-fail! disabled:opacity-60"
                  >
                    {busy && busyKind === "ended" ? (
                      <span className="spin" aria-hidden="true" />
                    ) : (
                      <Icon name="stop" size={18} />
                    )}
                    Encerrar
                  </Botao>
                </div>
                <p className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-muted">
                  Pausar: não lança nos próximos meses até você retomar. Encerrar: para de vez; as despesas já lançadas
                  continuam no histórico.
                </p>
              </form>
            ) : shown ? (
              <p className="rounded-2xl bg-bg px-4 py-3 text-sm font-semibold text-muted">
                Encerrada: não entra mais nos próximos meses. As despesas já lançadas continuam no histórico. Para voltar
                a lançar, crie uma despesa fixa nova.
              </p>
            ) : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
