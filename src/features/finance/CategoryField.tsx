"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Botao } from "@/components/ui/Botao";
import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { notify } from "@/components/feedback/toast";
import { messageFor } from "@/lib/errors";
import { confirmIdentity } from "@/features/native/lock";
import { createCategory, deleteCategory, editCategory, getCategoryUsage, listCategories } from "./actions";
import {
  CUSTOM_ICON,
  CUSTOM_ICONS,
  CUSTOM_TINTS,
  MAX_CUSTOM,
  NAME_MAX,
  catalog,
  type CustomCategoryRow,
  type CustomIcon,
  type CustomTint,
  type ExpenseCat,
} from "./category-ui";
import { orOffline } from "@/lib/or-offline";

/** Mesmas cores do IconTile (Icon.tsx), para a bolinha da escolha de cor bater com o quadradinho. */
const DOT: Record<CustomTint, string> = {
  blue: "#3D7CF2",
  pink: "#E5547F",
  lavender: "#7A5CFF",
  orange: "#F2923D",
  green: "#25B864",
  teal: "#1FA9B8",
  red: "#E5484D",
};
const ICON_NAME: Record<CustomIcon, string> = {
  sparkles: "Brilho",
  scissors: "Tesoura",
  box: "Caixa",
  home: "Casa",
  bolt: "Raio",
  users: "Pessoas",
  user: "Pessoa",
  megaphone: "Megafone",
  wallet: "Carteira",
  coins: "Moedas",
  ticket: "Ingresso",
  percent: "Porcentagem",
  phone: "Telefone",
  message: "Mensagem",
  map: "Mapa",
  compass: "Bússola",
  calendar: "Calendário",
  clock: "Relógio",
  shield: "Escudo",
  lock: "Cadeado",
};
const TINT_NAME: Record<CustomTint, string> = {
  blue: "Azul",
  pink: "Rosa",
  lavender: "Lavanda",
  orange: "Laranja",
  green: "Verde",
  teal: "Turquesa",
  red: "Vermelho",
};

const field = "min-h-13 w-full min-w-0 rounded-2xl border bg-white px-4 text-base font-semibold";
const ghost = "btn-glass min-h-12 flex-1 rounded-full px-4 text-base font-bold text-primary-text";
const main = "btn-tint min-h-12 flex-1 rounded-full px-4 text-base font-bold disabled:opacity-60";

function TintPicker({ value, onChange }: { value: CustomTint; onChange: (t: CustomTint) => void }) {
  return (
    <div role="radiogroup" aria-label="Cor" className="flex flex-wrap gap-2.5 py-1">
      {CUSTOM_TINTS.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={value === t}
          aria-label={TINT_NAME[t]}
          onClick={() => onChange(t)}
          className={`size-9 rounded-full transition-shadow ${value === t ? "shadow-[0_0_0_3px_#fff,0_0_0_5.5px_var(--primary)]" : ""}`}
          style={{ background: DOT[t] }}
        />
      ))}
    </div>
  );
}

/** Escolha do desenho: a mesma biblioteca de ícones do app, no tamanho de toque (44px). */
function IconPicker({
  value,
  tint,
  onChange,
}: {
  value: CustomIcon;
  tint: CustomTint;
  onChange: (i: CustomIcon) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Ícone" className="grid grid-cols-5 gap-2">
      {CUSTOM_ICONS.map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={ICON_NAME[i]}
          onClick={() => onChange(i)}
          className={`grid size-11 place-content-center justify-self-center rounded-2xl transition-colors ${
            value === i ? "text-white shadow-[0_0_0_2.5px_var(--primary)]" : "bg-white text-fg active:bg-soft"
          }`}
          style={value === i ? { background: DOT[tint] } : undefined}
        >
          <Icon name={i as IconName} size={22} />
        </button>
      ))}
    </div>
  );
}

/** Nome + cor, usado para criar (no seletor) e para renomear (na lista de Editar). */
function NameForm({
  title,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial?: { name: string; tint: CustomTint; icon: CustomIcon };
  submitLabel: string;
  onSubmit: (name: string, tint: CustomTint, icon: CustomIcon) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [tint, setTint] = useState<CustomTint>(initial?.tint ?? "blue");
  const [icon, setIcon] = useState<CustomIcon>(initial?.icon ?? CUSTOM_ICON);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.focus({ preventScroll: true });
    // Teclado do celular: espera ele subir e traz o campo para o meio da folha (nunca coberto)
    const t = setTimeout(() => el?.scrollIntoView({ block: "center", behavior: "smooth" }), 320);
    return () => clearTimeout(t);
  }, []);
  const submit = async () => {
    if (!name.trim()) return setError("Dê um nome para a categoria.");
    setBusy(true);
    setError(await onSubmit(name, tint, icon));
    setBusy(false);
  };

  return (
    <div className="grid gap-2 rounded-3xl border-[1.5px] border-primary bg-bg p-3">
      <label className="grid gap-1 text-sm font-bold">
        {title}
        <input
          ref={ref}
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            // Enter não pode mandar o formulário da despesa: cria a categoria
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder="Ex.: Cursos"
          aria-invalid={!!error}
          autoComplete="off"
          enterKeyHint="done"
          className={field}
        />
      </label>
      <IconPicker value={icon} tint={tint} onChange={setIcon} />
      <TintPicker value={tint} onChange={setTint} />
      {error ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Botao type="button" onClick={onCancel} className={ghost}>
          Cancelar
        </Botao>
        <Botao type="button" disabled={busy} onClick={() => void submit()} className={main}>
          {busy ? "Salvando…" : submitLabel}
        </Botao>
      </div>
    </div>
  );
}

/** Lista de Editar: as padrão travadas; as criadas renomeiam, mudam de cor ou saem (movendo as despesas). */
function ManageSheet({
  open,
  onOpenChange,
  custom,
  onRenamed,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  custom: CustomCategoryRow[];
  onRenamed: (row: CustomCategoryRow) => void;
  onDeleted: (id: string, moveTo: string) => void;
}) {
  const side = useSheetSide();
  const cats = useMemo(() => catalog(custom), [custom]);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ cat: ExpenseCat; expenses: number; recurring: number } | null>(null);
  const [moveTo, setMoveTo] = useState("outros");
  const [busy, setBusy] = useState(false);

  const askDelete = async (cat: ExpenseCat) => {
    setBusy(true);
    const res = await orOffline(getCategoryUsage(cat.id));
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    setMoveTo("outros");
    setEditing(null);
    setRemoving({ cat, ...res.data });
  };
  const confirmDelete = async () => {
    if (!removing) return;
    if (!(await confirmIdentity("Excluir a categoria"))) return;
    setBusy(true);
    const res = await orOffline(deleteCategory(removing.cat.id, moveTo));
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    notify.success("Categoria excluída");
    onDeleted(removing.cat.id, moveTo);
    setRemoving(null);
  };
  const usage = (r: { expenses: number; recurring: number }) =>
    [
      r.expenses ? `${r.expenses} ${r.expenses === 1 ? "despesa" : "despesas"}` : "",
      r.recurring ? `${r.recurring} ${r.recurring === 1 ? "despesa fixa" : "despesas fixas"}` : "",
    ]
      .filter(Boolean)
      .join(" e ");

  return (
    <Drawer.NestedRoot
      direction={side}
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setEditing(null);
          setRemoving(null);
        }
      }}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[88dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-60 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-1 text-xl font-bold">Categorias de despesa</Drawer.Title>
            <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
              As padrão não mudam. As suas você renomeia, troca a cor ou exclui.
            </Drawer.Description>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(env(safe-area-inset-bottom),20px)] md:px-0 md:pb-0">
            <ul className="grid grid-cols-1 divide-y divide-line/70">
              {cats.map((c) => (
                <li key={c.id} className="py-1">
                  {editing === c.id ? (
                    <div className="py-2">
                      <NameForm
                        title="Nome da categoria"
                        initial={{ name: c.label, tint: c.tint as CustomTint, icon: c.icon as CustomIcon }}
                        submitLabel="Salvar"
                        onCancel={() => setEditing(null)}
                        onSubmit={async (name, tint, icon) => {
                          const res = await orOffline(editCategory(c.id, name, tint, icon));
                          if (!res.ok) return messageFor(res.code);
                          onRenamed({ id: c.id, name: name.trim().replace(/\s+/g, " "), tint, icon });
                          notify.success("Categoria salva");
                          setEditing(null);
                          return null;
                        }}
                      />
                      <button
                        data-ajuda="excluir-categoria"
                        type="button"
                        disabled={busy}
                        onClick={() => void askDelete(c)}
                        className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-fail-bg text-base font-bold text-fail"
                      >
                        <Icon name="trash" size={18} />
                        Excluir categoria
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!c.custom}
                      onClick={() => {
                        setRemoving(null);
                        setEditing(c.id);
                      }}
                      aria-label={c.custom ? `Editar ${c.label}` : undefined}
                      className="flex min-h-13 w-full items-center gap-3 py-1.5 text-left disabled:cursor-default"
                    >
                      <IconTile name={c.icon} tint={c.tint} />
                      <span className="min-w-0 flex-1 truncate text-base font-bold">{c.label}</span>
                      {c.custom ? (
                        <Icon name="pencil" size={18} className="text-primary-text" />
                      ) : (
                        <span className="text-xs font-semibold text-muted">padrão</span>
                      )}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {custom.length === 0 ? (
              <p className="py-3 text-center text-sm font-semibold text-muted">
                Você ainda não criou nenhuma. Toque em “Nova” no lançamento.
              </p>
            ) : null}

            {removing ? (
              <div
                role="alertdialog"
                aria-label={`Excluir ${removing.cat.label}`}
                className="mt-3 grid gap-2 rounded-3xl bg-bg p-4"
              >
                <p className="text-base font-bold">Excluir “{removing.cat.label}”?</p>
                {removing.expenses + removing.recurring > 0 ? (
                  <>
                    <p className="text-sm font-semibold text-muted">Ela tem {usage(removing)}. Eles vão para:</p>
                    <div role="radiogroup" aria-label="Mover para" className="flex flex-wrap gap-2">
                      {cats
                        .filter((c) => c.id !== removing.cat.id)
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            role="radio"
                            aria-checked={moveTo === c.id}
                            onClick={() => setMoveTo(c.id)}
                            className={`escolha min-h-11 rounded-full px-4 text-sm font-bold ${
                              moveTo === c.id
                                ? "bg-soft text-primary-text shadow-[inset_0_0_0_1.5px_var(--primary)]"
                                : "bg-white"
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                    </div>
                  </>
                ) : (
                  <p className="text-sm font-semibold text-muted">Nenhuma despesa usa essa categoria.</p>
                )}
                <div className="mt-1 flex gap-2">
                  <Botao type="button" onClick={() => setRemoving(null)} className={ghost}>
                    Voltar
                  </Botao>
                  <button
                    data-ajuda="excluir-categoria"
                    type="button"
                    disabled={busy}
                    onClick={() => void confirmDelete()}
                    className="min-h-12 flex-1 rounded-full bg-fail-bg px-4 text-base font-bold text-fail disabled:opacity-60"
                  >
                    {busy ? "Excluindo…" : removing.expenses + removing.recurring > 0 ? "Mover e excluir" : "Excluir"}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.NestedRoot>
  );
}

/**
 * Categoria da despesa em quadradinhos redondos (um toque), com "Nova" para criar ali mesmo, sem sair da folha.
 * "Editar" abre a lista para renomear e excluir as criadas. O valor vai num input oculto para o <form>.
 */
export function CategoryField({
  name = "category",
  custom: initial,
  defaultId,
}: {
  name?: string;
  /** Categorias do salão vindas do servidor; sem elas (ex.: atalho do Painel), busca ao montar. */
  custom?: CustomCategoryRow[];
  defaultId: string;
}) {
  const [custom, setCustom] = useState<CustomCategoryRow[]>(initial ?? []);
  const [value, setValue] = useState(defaultId);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const cats = useMemo(() => catalog(custom), [custom]);
  const labelId = useId();

  // Depois de salvar algo, o servidor manda a lista nova: ela vale mais que a cópia local (ajuste no render)
  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) {
    setPrevInitial(initial);
    if (initial) setCustom(initial);
  }
  useEffect(() => {
    if (initial) return;
    let alive = true;
    void listCategories().then((r) => alive && r.ok && setCustom(r.data));
    return () => {
      alive = false;
    };
  }, [initial]);
  // Categoria excluída em outra aba: a despesa cai em "Outros" em vez de mandar um id que não existe
  const selected = cats.some((c) => c.id === value) ? value : "outros";

  return (
    <div className="grid gap-1 text-sm font-bold">
      <span className="flex min-h-6 items-center justify-between">
        <span id={labelId}>Categoria</span>
        <button
          type="button"
          onClick={() => setManaging(true)}
          className="-my-2 -mr-2 min-h-11 rounded-full px-3 text-sm font-bold text-primary-text"
        >
          Editar
        </button>
      </span>
      <input type="hidden" name={name} value={selected} />
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-3 gap-2 md:grid-cols-4">
        {cats.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={selected === c.id}
            onClick={() => setValue(c.id)}
            className={`flex min-h-[5.25rem] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[1.25rem] border-[1.5px] px-1.5 py-2.5 text-center text-sm font-bold transition-colors ${
              selected === c.id
                ? "border-primary bg-soft text-primary-text"
                : "border-transparent bg-bg text-fg active:bg-soft md:hover:bg-soft/60"
            }`}
          >
            <IconTile name={c.icon} tint={c.tint as Tint} />
            <span className="w-full truncate">{c.label}</span>
          </button>
        ))}
        {custom.length < MAX_CUSTOM ? (
          <button
            type="button"
            aria-expanded={creating}
            onClick={() => setCreating((v) => !v)}
            className="flex min-h-[5.25rem] flex-col items-center justify-center gap-1.5 rounded-[1.25rem] border-[1.5px] border-dashed border-primary/40 bg-white px-1.5 py-2.5 text-sm font-bold text-primary-text"
          >
            <span className="grid size-8 place-content-center rounded-[9px] bg-soft" aria-hidden="true">
              <Icon name="plus" size={18} />
            </span>
            Nova
          </button>
        ) : null}
      </div>
      {creating ? (
        <div className="mt-1">
          <NameForm
            title="Nova categoria"
            submitLabel="Criar"
            onCancel={() => setCreating(false)}
            onSubmit={async (n, tint, icon) => {
              const res = await orOffline(createCategory(n, tint, icon));
              if (!res.ok) return messageFor(res.code);
              setCustom((list) => [...list.filter((c) => c.id !== res.data.id), res.data]);
              setValue(res.data.id);
              setCreating(false);
              notify.success(`Categoria “${res.data.name}” criada`);
              return null;
            }}
          />
        </div>
      ) : null}
      <ManageSheet
        open={managing}
        onOpenChange={setManaging}
        custom={custom}
        onRenamed={(row) => setCustom((list) => list.map((c) => (c.id === row.id ? row : c)))}
        onDeleted={(id, moveTo) => {
          setCustom((list) => list.filter((c) => c.id !== id));
          if (value === id) setValue(moveTo);
        }}
      />
    </div>
  );
}
