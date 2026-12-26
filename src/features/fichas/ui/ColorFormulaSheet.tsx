"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { saveFicha } from "../actions";
import { colorData, type ColorData } from "../rules";
import { clearDraft, setDraft } from "./draft";

const MAX_PRODUCTS = 8;
const VOLUMES = [10, 20, 30, 40] as const;
const UNITS = ["g", "ml"] as const;

const field = "min-h-12 w-full rounded-2xl border px-4 text-base font-semibold disabled:opacity-60";
const chip =
  "escolha inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-line bg-surface px-3 text-sm font-bold transition-colors aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary disabled:opacity-60";
const label = "grid gap-1 text-sm font-bold";

type Row = { key: number; brand: string; name: string; amount: string; unit: "g" | "ml" };
type Form = {
  base: string;
  target: string;
  whitePct: string;
  rows: Row[];
  oxidantVol: ColorData["oxidantVol"];
  ratio: string;
  pauseMin: string;
  notes: string;
};

/** 40 → "40", 1.5 → "1,5": vírgula na tela. */
const show = (n: number | undefined) => (n === undefined ? "" : String(n).replace(".", ","));
/** Aceita "1,5" e "1.5"; vazio ou lixo vira undefined. */
const num = (s: string) => {
  const n = Number(s.trim().replace(",", "."));
  return s.trim() === "" || Number.isNaN(n) ? undefined : n;
};

let rowSeq = 0;
const emptyRow = (): Row => ({ key: ++rowSeq, brand: "", name: "", amount: "", unit: "g" });

function toForm(initial: ColorData | null): Form {
  return {
    base: initial?.base ?? "",
    target: initial?.target ?? "",
    whitePct: show(initial?.whitePct),
    rows: initial
      ? initial.products.map((p) => ({
          key: ++rowSeq,
          brand: p.brand ?? "",
          name: p.name,
          amount: show(p.amount),
          unit: p.unit,
        }))
      : [emptyRow()],
    oxidantVol: initial?.oxidantVol,
    ratio: initial?.ratio ?? "",
    pauseMin: show(initial?.pauseMin),
    notes: initial?.notes ?? "",
  };
}

/** Monta o dado como o servidor espera; linha de produto totalmente vazia é ignorada. */
function toData(f: Form) {
  return colorData.safeParse({
    base: f.base.trim(),
    target: f.target.trim(),
    whitePct: num(f.whitePct),
    products: f.rows
      .filter((r) => r.name.trim() || r.amount.trim() || r.brand.trim())
      .map((r) => ({
        brand: r.brand.trim() || undefined,
        name: r.name.trim(),
        amount: num(r.amount) ?? 0,
        unit: r.unit,
      })),
    oxidantVol: f.oxidantVol,
    ratio: f.ratio.trim() || undefined,
    pauseMin: num(f.pauseMin),
    notes: f.notes.trim() || undefined,
  });
}

/**
 * Folha "Fórmula de cor". Com `appointmentId`, fechar sem salvar guarda um rascunho que o agendamento
 * oferece salvar ao concluir. `readOnly` (versão antiga): campos travados e "Usar esta fórmula" grava como nova versão.
 */
export function ColorFormulaSheet({
  clientId,
  clientName,
  initial,
  appointmentId,
  nested,
  readOnly = false,
  open,
  onOpenChange,
  onSaved,
}: {
  clientId: string;
  clientName: string;
  initial: ColorData | null;
  appointmentId?: string;
  nested: boolean;
  readOnly?: boolean;
  open: boolean;
  onOpenChange(v: boolean): void;
  onSaved(): void;
}) {
  const side = useSheetSide();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [wasOpen, setWasOpen] = useState(open);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);

  // Cada abertura recomeça da última versão (ou vazia), sem sobras da vez anterior.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(toForm(initial));
      setInvalid(false);
    }
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setRow = (key: number, patch: Partial<Row>) =>
    setForm((f) => ({ ...f, rows: f.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  function handleOpenChange(next: boolean) {
    if (!next && !readOnly && appointmentId) {
      const parsed = toData(form);
      if (parsed.success) setDraft(appointmentId, "color", parsed.data);
    }
    onOpenChange(next);
  }

  async function save() {
    const parsed = toData(form);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSaving(true);
    try {
      const res = await saveFicha({ clientId, kind: "color", data: parsed.data, appointmentId });
      if (!res.ok) {
        notify.error(res.code, () => void save());
        return;
      }
      if (appointmentId) clearDraft(appointmentId);
      onSaved();
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  const bad = (cond: boolean) => (invalid && cond ? true : undefined);

  return (
    <Root direction={side} repositionInputs={false} open={open} onOpenChange={handleOpenChange}>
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
            <Drawer.Title className="pb-1 text-xl font-bold">Fórmula de cor</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">{clientName}</Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            <fieldset disabled={readOnly || saving} className="grid min-w-0 gap-4 border-0 p-0">
              <section className="grid gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Cabelo hoje → objetivo</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className={label}>
                    Base
                    <input
                      value={form.base}
                      onChange={(e) => set("base", e.target.value)}
                      maxLength={10}
                      placeholder="Ex.: 6.0"
                      autoComplete="off"
                      aria-invalid={bad(!form.base.trim())}
                      className={field}
                    />
                  </label>
                  <label className={label}>
                    Objetivo
                    <input
                      value={form.target}
                      onChange={(e) => set("target", e.target.value)}
                      maxLength={10}
                      placeholder="Ex.: 7.1"
                      autoComplete="off"
                      aria-invalid={bad(!form.target.trim())}
                      className={field}
                    />
                  </label>
                </div>
                <label className={label}>
                  Brancos (%)
                  <input
                    value={form.whitePct}
                    onChange={(e) => set("whitePct", e.target.value)}
                    inputMode="decimal"
                    placeholder="Ex.: 30"
                    autoComplete="off"
                    aria-invalid={bad(form.whitePct.trim() !== "" && !(num(form.whitePct)! >= 0 && num(form.whitePct)! <= 100))}
                    className={field}
                  />
                </label>
              </section>

              <section className="glass grid gap-3 rounded-2xl px-4 py-3">
                <p className="text-sm font-bold">Mistura</p>
                {form.rows.map((r, i) => (
                  <div key={r.key} className="grid gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        aria-label={`Marca do produto ${i + 1}`}
                        value={r.brand}
                        onChange={(e) => setRow(r.key, { brand: e.target.value })}
                        maxLength={60}
                        placeholder="Marca"
                        autoComplete="off"
                        className={field}
                      />
                      <input
                        aria-label={`Produto ${i + 1}`}
                        value={r.name}
                        onChange={(e) => setRow(r.key, { name: e.target.value })}
                        maxLength={80}
                        placeholder="Produto"
                        autoComplete="off"
                        aria-invalid={bad(!r.name.trim())}
                        className={field}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        aria-label={`Quantidade do produto ${i + 1}`}
                        value={r.amount}
                        onChange={(e) => setRow(r.key, { amount: e.target.value })}
                        inputMode="decimal"
                        placeholder="Qtd."
                        autoComplete="off"
                        aria-invalid={bad(!((num(r.amount) ?? 0) > 0))}
                        className={`${field} min-w-0 flex-1`}
                      />
                      <div className="flex w-28 gap-1" role="group" aria-label={`Unidade do produto ${i + 1}`}>
                        {UNITS.map((u) => (
                          <button
                            key={u}
                            type="button"
                            aria-pressed={r.unit === u}
                            onClick={() => setRow(r.key, { unit: u })}
                            className={chip}
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                      {!readOnly && form.rows.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remover produto ${i + 1}`}
                          onClick={() => set("rows", form.rows.filter((x) => x.key !== r.key))}
                          className="grid size-11 shrink-0 place-content-center rounded-full text-muted focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            aria-hidden="true"
                            className="size-5"
                          >
                            <path d="M6 6l12 12M18 6L6 18" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!readOnly && form.rows.length < MAX_PRODUCTS && (
                  <Botao
                    type="button"
                    onClick={() => set("rows", [...form.rows, emptyRow()])}
                    className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold"
                  >
                    + Adicionar produto
                  </Botao>
                )}
              </section>

              <section className="grid gap-2">
                <p className="text-sm font-bold">Oxidante (vol)</p>
                <div className="flex gap-2" role="group" aria-label="Oxidante em volumes">
                  {VOLUMES.map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={form.oxidantVol === v}
                      onClick={() => set("oxidantVol", form.oxidantVol === v ? undefined : v)}
                      className={chip}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className={label}>
                    Proporção
                    <input
                      value={form.ratio}
                      onChange={(e) => set("ratio", e.target.value)}
                      maxLength={20}
                      placeholder="Ex.: 1 : 1,5"
                      autoComplete="off"
                      className={field}
                    />
                  </label>
                  <label className={label}>
                    Pausa (min)
                    <input
                      value={form.pauseMin}
                      onChange={(e) => set("pauseMin", e.target.value)}
                      inputMode="numeric"
                      placeholder="Ex.: 35"
                      autoComplete="off"
                      aria-invalid={bad(form.pauseMin.trim() !== "" && !(num(form.pauseMin)! >= 1 && num(form.pauseMin)! <= 120))}
                      className={field}
                    />
                  </label>
                </div>
              </section>

              <label className={label}>
                Notas
                <textarea
                  value={form.notes}
                  onChange={(e) => set("notes", e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Ex.: raiz com 20 vol, pontas com 10 vol"
                  className="w-full rounded-2xl border px-4 py-3 text-base font-semibold disabled:opacity-60"
                />
              </label>
            </fieldset>

            {invalid && (
              <p role="alert" className="pt-3 text-sm font-bold text-primary-text">
                Confira base, objetivo e os produtos (nome e quantidade).
              </p>
            )}
            <Botao
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="btn-tint mt-4 min-h-12 w-full rounded-full px-4 text-base font-bold disabled:opacity-60"
            >
              {saving ? "Salvando…" : readOnly ? "Usar esta fórmula" : "Salvar fórmula"}
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
