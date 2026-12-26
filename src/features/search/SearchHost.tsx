"use client";

import { useRouter } from "next/navigation";
import { lazy, useCallback, useEffect, useId, useRef, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { Mascot } from "@/components/brand/Mascot";
import { BotaoLink } from "@/components/ui/Botao";
import { FecharVidro, SHEET_SCROLL } from "@/components/ui/AdaptiveSheet";
import { useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon, IconTile } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { useIsWide } from "@/lib/use-media";
import { CATALOG, POPULAR_IDS, type SearchItem } from "./catalog";
import { nearMiss, normalize, searchCatalog, type Hit } from "./match";
import { OPEN_SEARCH_EVENT } from "./open";
import { pushRecent, readRecent } from "./recent";
import { Reserva } from "@/components/ui/Reserva";

const BuscaVidro = lazy(() => import("./BuscaVidro").then((m) => ({ default: m.BuscaVidro })));

const MAX_QUERY = 200;
const BY_ID = new Map(CATALOG.map((i) => [i.id, i]));

type Row = { item: SearchItem; hit?: Hit };

function Highlight({ text, ranges }: { text: string; ranges: [number, number][] }) {
  if (ranges.length === 0) return text;
  const out: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([a, b], i) => {
    if (a > at) out.push(text.slice(at, a));
    out.push(
      <mark key={i} className="bg-transparent font-extrabold text-primary-text">
        {text.slice(a, b)}
      </mark>,
    );
    at = b;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

function ResultRow({
  row,
  id,
  active = false,
  onPick,
  onHover,
}: {
  row: Row;
  /** Item da lista comandada pelo teclado; sem ele é um botão comum. */
  id?: string;
  active?: boolean;
  onPick: () => void;
  onHover?: () => void;
}) {
  const { item, hit } = row;
  return (
    <button
      type="button"
      {...(id ? { role: "option", id, "aria-selected": active, tabIndex: -1 } : {})}
      onClick={onPick}
      onMouseMove={onHover}
      className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${
        active ? "border-primary/40 bg-primary/10" : "border-line bg-surface"
      }`}
    >
      <IconTile name={item.icon} tint={item.tint} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold">
          {hit ? <Highlight text={item.title} ranges={hit.ranges.title} /> : item.title}
        </span>
        <span className="block truncate text-[13px] font-semibold text-muted">
          {hit ? <Highlight text={item.subtitle} ranges={hit.ranges.subtitle} /> : item.subtitle}
        </span>
        <span className="block truncate text-[13px] font-bold text-primary-text">{item.path}</span>
      </span>
      <Icon name="arrowRight" size={16} className="text-muted/60" />
    </button>
  );
}

/** Abre a tela do catálogo e guarda em "Últimos". */
function usePick(onClose: () => void) {
  const router = useRouter();
  return (item: SearchItem) => {
    pushRecent(item.id);
    onClose();
    if ("action" in item.target) openNewAppointment();
    else router.push(item.target.href);
  };
}

/** Últimos abertos e mais usados. Um destino que já está em "Últimos" não repete em "Mais usados". */
function useSuggestions() {
  const [recent] = useState(() => readRecent().flatMap((id) => BY_ID.get(id) ?? []));
  const popular = POPULAR_IDS.flatMap((id) => BY_ID.get(id) ?? []).filter((p) => !recent.some((r) => r.id === p.id));
  return { recent, popular };
}

/** O que fica embaixo do campo de vidro vazio: a mesma lista da lupa de sempre. */
function Suggestions({ onClose }: { onClose: () => void }) {
  const pick = usePick(onClose);
  const { recent, popular } = useSuggestions();
  const groups = [
    { label: "Últimos que você abriu", items: recent },
    { label: "Mais usados", items: popular },
  ].filter((g) => g.items.length > 0);
  return groups.map((g) => (
    <section key={g.label} aria-label={g.label} className="grid gap-2">
      <h3 className="px-1 text-xs font-bold uppercase tracking-wide text-muted">{g.label}</h3>
      {g.items.map((item) => (
        <ResultRow key={item.id} row={{ item }} onPick={() => pick(item)} />
      ))}
    </section>
  ));
}

type PanelProps = { onClose: () => void; closeButton: React.ReactNode };

/** Na conta com vidro, a lupa da prancha 13 (acha também clientes e serviços); nas outras, a de sempre. */
function SearchPanel(props: PanelProps) {
  const glass = useSurfaceGlass();
  if (!glass) return <ScreenSearch {...props} />;
  return (
    <Reserva fallback={<div className="flex justify-end">{props.closeButton}</div>} failed={<ScreenSearch {...props} />}>
      <BuscaVidro {...props}>
        <Suggestions onClose={props.onClose} />
      </BuscaVidro>
    </Reserva>
  );
}

/** Miolo da busca (campo, lista, vazio, sem resultado). Igual na folha do celular e no diálogo do desktop. */
function ScreenSearch({ onClose, closeButton }: PanelProps) {
  const pick = usePick(onClose);
  const listId = useId();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const { recent, popular } = useSuggestions();

  const searching = normalize(q).length >= 3;
  const hits = searching ? searchCatalog(q) : [];
  const rows: Row[] = searching
    ? hits.map((h) => ({ item: h.item, hit: h }))
    : [...recent, ...popular].map((item) => ({ item }));
  const empty = searching && hits.length === 0;
  const near = empty ? nearMiss(q) : null;
  const optionId = (i: number) => `${listId}-${i}`;
  const current = Math.min(active, Math.max(rows.length - 1, 0));

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: "nearest" });
  }, [current, listId]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (rows.length === 0) return;
      setActive((current + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      const row = rows[current];
      if (row) {
        e.preventDefault();
        pick(row.item);
      }
    }
  };

  const section = (label: string, from: number, count: number) =>
    count > 0 ? (
      <div key={label} role="group" aria-label={label} className="grid gap-2">
        <h3 aria-hidden="true" className="px-1 text-xs font-bold uppercase tracking-wide text-muted">{label}</h3>
        {rows.slice(from, from + count).map((row, i) => (
          <ResultRow
            key={row.item.id}
            row={row}
            id={optionId(from + i)}
            active={from + i === current}
            onPick={() => pick(row.item)}
            onHover={() => setActive(from + i)}
          />
        ))}
      </div>
    ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center gap-2">
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-line bg-surface px-3">
          <Icon name="search" size={20} className="text-muted" />
          <input
            type="search"
            role="combobox"
            aria-label="O que você procura?"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={rows.length > 0 ? optionId(current) : undefined}
            aria-autocomplete="list"
            autoFocus
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={MAX_QUERY}
            placeholder="O que você procura?"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="min-h-12 min-w-0 flex-1 bg-transparent text-base font-semibold outline-none"
          />
        </label>
        {closeButton}
      </div>

      <div className={`${SHEET_SCROLL} grid content-start gap-3 !px-0`}>
        <div id={listId} role="listbox" aria-label="Resultados" className="grid gap-3">
          {searching ? (
            section(`${hits.length === 1 ? "1 resultado" : `${hits.length} resultados`}`, 0, hits.length)
          ) : (
            <>
              {section("Últimos que você abriu", 0, recent.length)}
              {section("Mais usados", recent.length, popular.length)}
            </>
          )}
        </div>

        {empty ? (
          <div className="grid justify-items-center gap-3 px-2 py-4 text-center">
            <Mascot mood="thinking" size={72} season={null} />
            <p className="text-lg font-bold">Ainda não tem &ldquo;{q.trim()}&rdquo;</p>
            <p className="text-sm font-semibold text-muted">
              Conte pra gente o que você precisa. A equipe recebe o pedido.
            </p>
            <BotaoLink
              href={`/ajustes/suporte?texto=${encodeURIComponent(q.trim().slice(0, MAX_QUERY))}`}
              onClick={onClose}
              className="btn-tint inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-bold"
            >
              Pedir ao suporte
            </BotaoLink>
            {near ? (
              <div className="grid w-full gap-2 pt-2 text-left">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wide text-muted">Talvez seja isto</h3>
                <ResultRow row={{ item: near.item }} onPick={() => pick(near.item)} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Busca de funcionalidades: montada uma vez no layout do app, aberta por `openSearch()` (lupa, campo do menu, Ctrl+K).
 * Celular = folha vaul quase tela cheia; tablet e desktop = diálogo central.
 */
export function SearchHost() {
  const wide = useIsWide();
  const glass = useSurfaceGlass();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useCloseOnHide(dialogRef);

  const show = useCallback(() => {
    setOpen((was) => {
      if (!was) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      return true;
    });
  }, []);
  const hide = useCallback(() => setOpen(false), []);

  useEffect(() => {
    window.addEventListener(OPEN_SEARCH_EVENT, show);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, show);
  }, [show]);

  // Diálogo central: showModal quando abre; fechar pelo Esc ou pelo fundo volta o estado
  useEffect(() => {
    const el = dialogRef.current;
    if (!wide || !el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open, wide]);

  const closeButton = glass ? (
    <FecharVidro onClose={hide} className="" />
  ) : (
    <button type="button" onClick={hide} className="min-h-12 shrink-0 rounded-full px-3 text-base font-bold text-primary-text">
      Fechar
    </button>
  );

  if (wide) {
    return (
      <dialog
        ref={dialogRef}
        aria-label="Buscar no Bubbly"
        onClose={hide}
        onClick={(e) => {
          if (e.target === e.currentTarget) hide();
        }}
        className="notif-dialog"
      >
        {open ? (
          <div className="notif-panel flex max-h-[min(640px,76dvh)] w-[min(92vw,640px)] flex-col self-start rounded-[28px] p-4 mt-[12vh]">
            <SearchPanel onClose={hide} closeButton={closeButton} />
          </div>
        ) : null}
      </dialog>
    );
  }

  return (
    <Drawer.Root open={open} onOpenChange={(o) => (o ? show() : hide())} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
          // Ancorada só no fim (altura, não `top`): com o teclado aberto o globals.css sobe a folha pela altura do
          // teclado e limita a altura à área visível; presa no topo, o campo de busca saía por cima da tela
          className="sheet fixed inset-x-0 bottom-0 h-[calc(100dvh-max(env(safe-area-inset-top),12px))] z-50 mx-auto flex max-w-[640px] flex-col rounded-t-[28px] px-4 pt-3 outline-none"
        >
          <Drawer.Title className="sr-only">Buscar no Bubbly</Drawer.Title>
          <Drawer.Description className="sr-only">Escreva o que procura e abra a tela, seção ou folha direto.</Drawer.Description>
          <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-line" />
          {open ? <SearchPanel onClose={hide} closeButton={closeButton} /> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
