"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { useGlass } from "@/features/glass/useGlass";
import { Botao } from "@/components/ui/Botao";
import { EmptyState } from "@/components/feedback/EmptyState";
import { notify } from "@/components/feedback/toast";
import { formatBRL } from "@/lib/dates";
import { confirmIdentity } from "@/features/native/lock";
import { duplicateService, reorderServices, setServiceActive } from "./actions";
import { effectiveFor, priceRange, whoDoes, type ProLite, type ServiceLink, type ServiceLite } from "./by-professional";
import { averagePrice, filterServices, formatDuration, formatRange, moveService, type CatalogService } from "./catalog";
import { OwnedServices } from "./OwnedServices";
import { ServiceForm } from "./ServiceForm";
import { WhoDots } from "./WhoDots";
import { orOffline } from "@/lib/or-offline";

/** Colunas da tabela no desktop (cabeçalho e linhas iguais); no celular a linha segue compacta. */
const COLS =
  "lg:grid-cols-[10px_minmax(0,1fr)_96px_96px_72px_112px_44px_28px] xl:grid-cols-[10px_minmax(0,1fr)_96px_84px_96px_72px_112px_80px_44px_28px]";

/** As mesmas colunas com "Quem faz" depois de Serviço. */
const COLS_TEAM =
  "lg:grid-cols-[10px_minmax(0,1fr)_88px_96px_96px_72px_112px_44px_28px] xl:grid-cols-[10px_minmax(0,1fr)_88px_96px_84px_96px_72px_112px_80px_44px_28px]";

const lite = (s: CatalogService): ServiceLite => ({
  id: s.id,
  priceCents: s.priceCents,
  durationMin: s.durationMin,
  assignAll: s.assignAll ?? true,
  ownerProfessionalId: s.ownerProfessionalId ?? null,
});

type Sheet = { kind: "service"; service?: CatalogService; preset?: { name?: string } };

/** Lista de serviços, com busca, reordenar e a folha de criar/editar. */
export function ServicesCatalog({
  services,
  startWithNew,
  startQuery = "",
  readOnly = false,
  showRevenue = true,
  team,
  canTransfer = false,
}: {
  services: CatalogService[];
  startWithNew: boolean;
  /** Nome que a lupa mandou (`?q=`): a lista já abre filtrada. */
  startQuery?: string;
  /** Profissional só visualiza: sem criar, editar nem reordenar (o servidor também barra). */
  readOnly?: boolean;
  /** Receita do mês (dinheiro do salão): só a dona (`canSeeMoney`); o servidor nem manda o valor. */
  showRevenue?: boolean;
  /** Salão com 2+ profissionais: chips, "Quem faz" e os serviços de quem aluga. Ausente = tela de um só. */
  team?: { pros: ProLite[]; links: ServiceLink[] };
  /** Só a dona passa serviço próprio para o estabelecimento. */
  canTransfer?: boolean;
}) {
  const side = useSheetSide();
  const router = useRouter();
  // Cópia local: reordenar e excluir aparecem na hora; o servidor manda a lista nova depois
  const glass = useGlass();
  const [list, setList] = useState(services);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [synced, setSynced] = useState(services);
  if (synced !== services) {
    setSynced(services);
    setList(services);
  }

  const [query, setQuery] = useState(startQuery);
  const [asked, setAsked] = useState(startQuery);
  // A lupa pode mandar outro nome com a tela já aberta
  if (asked !== startQuery) {
    setAsked(startQuery);
    setQuery(startQuery);
  }
  // Vagas manda para cá com ?novo=1 para criar o primeiro serviço: a folha já nasce aberta
  const [sheet, setSheet] = useState<Sheet | null>(startWithNew && !readOnly ? { kind: "service" } : null);
  const [open, setOpen] = useState(startWithNew && !readOnly);
  const [sheetKey, setSheetKey] = useState(0);

  const openSheet = (s: Sheet) => {
    if (readOnly) return;
    setSheet(s);
    setSheetKey((k) => k + 1);
    setOpen(true);
  };

  useEffect(() => {
    if (startWithNew) router.replace("/servicos", { scroll: false });
  }, [startWithNew, router]);

  // "all", "salon" ou o id de uma profissional
  const [filter, setFilter] = useState("all");
  const shown = list.filter((s) => !hidden.has(s.id));
  const salon = team ? shown.filter((s) => !s.ownerProfessionalId) : shown;
  const byPro = filter === "all" || filter === "salon" ? null : filter;
  const active = salon.filter((s) => s.bookable);
  const visible = filterServices(
    team && byPro ? salon.filter((s) => whoDoes(lite(s), team.links, team.pros).some((p) => p.id === byPro)) : salon,
    query,
  );
  const owned =
    team && filter !== "salon"
      ? team.pros
          .filter((p) => !byPro || p.id === byPro)
          .map((owner) => ({
            owner,
            services: filterServices(shown.filter((s) => s.ownerProfessionalId === owner.id), query),
          }))
          .filter((g) => g.services.length)
      : [];
  const cols = team ? COLS_TEAM : COLS;
  const monthCount = salon.reduce((n, s) => n + (s.month?.count ?? 0), 0);
  const monthCents = salon.reduce((n, s) => n + (s.month?.cents ?? 0), 0);

  /** Preço e tempo da linha: o dela quando filtrado por profissional, a faixa entre quem faz no resto. */
  const values = (s: CatalogService) => {
    if (!team) return { price: formatBRL(s.priceCents), duration: formatDuration(s.durationMin) };
    if (byPro) {
      const mine = effectiveFor(
        lite(s),
        team.links.find((l) => l.serviceId === s.id && l.professionalId === byPro),
      );
      return { price: formatBRL(mine.priceCents), duration: formatDuration(mine.durationMin) };
    }
    const r = priceRange(lite(s), team.links, team.pros);
    return {
      price: formatRange(r.minCents, r.maxCents, formatBRL),
      duration: formatRange(r.minDur, r.maxDur, formatDuration),
    };
  };
  const who = (s: CatalogService) =>
    !team ? null : (s.assignAll ?? true) ? (
      <span className="font-bold">Todas</span>
    ) : (
      <WhoDots pros={whoDoes(lite(s), team.links, team.pros)} />
    );
  const newPreset = (name = "") => ({ name });

  /* reordenar: arrastar pela alça (ou setas do teclado) dentro do grupo */
  const listRef = useRef(list);
  listRef.current = list;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const drag = useRef<{ id: string; y0: number; h: number; start: string[] } | null>(null);
  const [dragging, setDragging] = useState<{ id: string; dy: number } | null>(null);

  const neighbor = (id: string, step: 1 | -1) => {
    const v = visibleRef.current;
    const i = v.findIndex((s) => s.id === id);
    return i < 0 ? undefined : v[i + step]?.id;
  };

  async function persistOrder(before: string[]) {
    const ids = listRef.current.map((s) => s.id);
    if (ids.join() === before.join()) return;
    const res = await orOffline(reorderServices(ids));
    if (!res.ok) {
      setList((l) => before.map((id) => l.find((s) => s.id === id)!).filter(Boolean));
      return notify.error(res.code);
    }
    notify.success("Ordem salva", "É a mesma ordem do novo agendamento");
  }

  function gripDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const row = e.currentTarget.closest("li");
    drag.current = { id, y0: e.clientY, h: row?.offsetHeight ?? 60, start: listRef.current.map((s) => s.id) };
    setDragging({ id, dy: 0 });
  }

  function gripMove(e: React.PointerEvent<HTMLButtonElement>) {
    const g = drag.current;
    if (!g) return;
    let dy = e.clientY - g.y0;
    const step = dy > g.h / 2 ? 1 : dy < -g.h / 2 ? -1 : 0;
    const over = step ? neighbor(g.id, step) : undefined;
    if (over) {
      setList((l) => moveService(l, g.id, over));
      g.y0 += step * g.h;
      dy -= step * g.h;
    }
    setDragging({ id: g.id, dy });
  }

  function gripUp() {
    const g = drag.current;
    drag.current = null;
    setDragging(null);
    if (g) void persistOrder(g.start);
  }

  function gripKey(e: React.KeyboardEvent, id: string) {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    const over = step ? neighbor(id, step) : undefined;
    if (!over) return;
    e.preventDefault();
    const before = listRef.current.map((s) => s.id);
    setList((l) => moveService(l, id, over));
    // espera o estado novo antes de salvar
    setTimeout(() => void persistOrder(before), 0);
  }

  /* ações da folha */
  async function remove(s: CatalogService) {
    if (!(await confirmIdentity("Excluir o serviço"))) return;
    setOpen(false);
    setHidden((h) => new Set(h).add(s.id));
    const unhide = () =>
      setHidden((h) => {
        const n = new Set(h);
        n.delete(s.id);
        return n;
      });
    const res = await orOffline(setServiceActive(s.id, false));
    if (!res.ok) {
      unhide();
      return notify.error(res.code, () => remove(s));
    }
    notify.undoable(
      `${s.name} excluído`,
      async () => {
        const back = await orOffline(setServiceActive(s.id, true));
        if (!back.ok) return notify.error(back.code);
        unhide();
      },
      s.upcoming ? "Os atendimentos já marcados continuam" : undefined,
    );
  }

  async function duplicate(s: CatalogService) {
    setOpen(false);
    const res = await orOffline(duplicateService(s.id));
    if (!res.ok) return notify.error(res.code, () => duplicate(s));
    notify.success("Serviço duplicado", "Toque nele para ajustar");
  }

  const sheetTitle = sheet?.service ? "Editar serviço" : "Novo serviço";

  return (
    <>
      {list.length === 0 ? (
        <EmptyState
          icon="scissors"
          title="Nenhum serviço cadastrado"
          description="Cadastre o que você atende, com duração e valor, para agendar e mostrar vagas."
          action={
            readOnly ? undefined : (
              <Botao
                type="button"
                onClick={() => openSheet({ kind: "service", preset: newPreset() })}
                className="btn-tint inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold"
              >
                Criar serviço
              </Botao>
            )
          }
        />
      ) : (
        <div className="grid gap-3">
          <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {[
              [String(active.length), active.length === 1 ? "ativo" : "ativos", ""],
              [formatBRL(averagePrice(salon)), "preço médio", ""],
              // Desktop: o que o catálogo rendeu no mês (concluídos)
              [String(monthCount), "atendimentos no mês", "hidden lg:flex"],
              ...(showRevenue ? [[formatBRL(monthCents), "receita do mês", "hidden lg:flex"]] : []),
            ].map(([value, name, extra]) => (
              <div key={name} className={`glass flex flex-col-reverse rounded-2xl px-3 py-2 ${extra}`}>
                <dt className="text-xs font-bold text-muted">{name}</dt>
                <dd className="truncate text-[17px] font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
            {glass ? (
              <CampoBusca value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar serviço" aria-label="Buscar serviço" />
            ) : (
            <label className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-muted focus-within:border-primary">
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-4-4" />
              </svg>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar serviço"
                aria-label="Buscar serviço"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none"
              />
            </label>
            )}

            {readOnly ? null : (
            <Botao
              type="button"
              onClick={() => openSheet({ kind: "service", preset: newPreset() })}
              className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full font-bold lg:px-6"
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              Criar serviço
            </Botao>
            )}
          </div>

          {team ? (
            <div role="group" aria-label="Filtrar por profissional" className="flex gap-1.5 overflow-x-auto">
              {[
                ["all", "Todos"],
                ["salon", "Estabelecimento"],
                ...team.pros.filter((p) => p.active).map((p) => [p.id, p.name]),
              ].map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className="escolha min-h-11 shrink-0 rounded-full border border-line bg-surface px-3.5 text-sm font-bold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}

          {visible.length === 0 ? (
            owned.length ? null : (
            <div className="grid justify-items-center gap-3 px-3 py-8 text-center text-sm font-semibold text-muted">
              {query.trim() ? `Nenhum serviço com "${query.trim()}".` : "Nenhum serviço ainda."}
              {readOnly ? null : (
                <button
                  type="button"
                  onClick={() => openSheet({ kind: "service", preset: newPreset(query.trim()) })}
                  className="min-h-11 rounded-full bg-soft px-4 font-bold text-primary-text"
                >
                  {query.trim() ? `Criar "${query.trim()}"` : "Criar serviço"}
                </button>
              )}
            </div>
            )
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              {/* Desktop: vira tabela, com cabeçalho */}
              <div
                aria-hidden="true"
                className={`hidden items-center gap-2.5 border-b border-line bg-soft/40 py-2 pl-3 pr-1 text-xs font-bold text-muted lg:grid ${cols}`}
              >
                <span />
                <span>Serviço</span>
                {team ? <span>Quem faz</span> : null}
                <span>Duração</span>
                <span className="hidden xl:block">Retorno</span>
                <span className="text-right">Preço</span>
                <span className="text-right">No mês</span>
                <span className="text-right">{showRevenue ? "Receita do mês" : ""}</span>
                <span className="hidden text-right xl:block">Marcados</span>
                <span />
                <span />
              </div>
              <ul>
                {visible.map((s) => {
                  const lifted = dragging?.id === s.id;
                  const { price, duration } = values(s);
                  return (
                    <li
                      key={s.id}
                      style={lifted ? { transform: `translateY(${dragging.dy}px) scale(1.02)` } : undefined}
                      className={`relative grid grid-cols-[10px_minmax(0,1fr)_auto_44px_28px] items-center ${cols} gap-2.5 border-t border-line bg-surface py-2.5 pl-3 pr-1 first:border-t-0 ${
                        lifted
                          ? "z-10 rounded-2xl shadow-[0_14px_30px_-12px_rgba(23,20,43,0.4)]"
                          : "transition-transform"
                      }`}
                    >
                      <span
                        className="h-9 w-2.5 rounded-md"
                        style={{ background: `var(--svc-${s.color})` }}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={() => openSheet({ kind: "service", service: s })}
                        disabled={readOnly}
                        className={`flex min-w-0 flex-col text-left ${s.bookable ? "" : "opacity-45"}`}
                      >
                        <b className="truncate text-[15px]">{s.name}</b>
                        <span className="text-xs font-semibold text-muted lg:hidden">
                          {team ? <>{who(s)} · </> : null}
                          {duration}
                          {s.bufferMin ? ` + ${s.bufferMin} min de intervalo` : ""}
                          {s.returnDays ? ` · volta em ~${s.returnDays} dias` : ""}
                          {s.bookable ? "" : <span className="text-accent"> · pausado</span>}
                        </span>
                        {s.bookable ? null : (
                          <span className="hidden text-xs font-semibold text-accent lg:block">pausado</span>
                        )}
                      </button>
                      {team ? <span className="hidden text-sm lg:block">{who(s)}</span> : null}
                      <span className={`hidden text-sm font-semibold lg:block ${s.bookable ? "" : "opacity-45"}`}>
                        {duration}
                        {s.bufferMin ? <small className="block text-xs text-muted">+ {s.bufferMin} min</small> : null}
                      </span>
                      <span className="hidden text-sm font-semibold text-muted xl:block">
                        {s.returnDays ? `~${s.returnDays} dias` : "—"}
                      </span>
                      <span className={`text-right text-sm font-bold tabular-nums ${s.bookable ? "" : "opacity-45"}`}>
                        {s.priceFrom ? (
                          <small className="block text-xs font-semibold text-muted">a partir de</small>
                        ) : null}
                        {price}
                      </span>
                      <span className="hidden text-right text-sm font-semibold tabular-nums lg:block">
                        <span className="sr-only">Feitos no mês: </span>
                        {s.month?.count ?? 0}
                      </span>
                      <span className="hidden text-right text-sm font-bold tabular-nums lg:block">
                        {showRevenue ? (
                          <>
                            <span className="sr-only">Receita do mês: </span>
                            {formatBRL(s.month?.cents ?? 0)}
                          </>
                        ) : null}
                      </span>
                      <span className="hidden text-right text-sm font-semibold tabular-nums text-muted xl:block">
                        <span className="sr-only">Marcados: </span>
                        {s.upcoming}
                      </span>
                      {/* Profissional só visualiza: células vazias no lugar de editar e reordenar (mantém as colunas) */}
                      {readOnly ? (
                        <>
                          <span />
                          <span />
                        </>
                      ) : (
                        <>
                      <button
                        type="button"
                        onClick={() => openSheet({ kind: "service", service: s })}
                        aria-label={`Editar ${s.name}`}
                        className="grid h-11 w-11 place-items-center rounded-full text-primary-text"
                      >
                        <span className="grid h-9 w-9 place-items-center rounded-full bg-soft">
                          <svg
                            viewBox="0 0 24 24"
                            width="16"
                            height="16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                          </svg>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Mudar a ordem de ${s.name} (setas para cima e para baixo)`}
                        onPointerDown={(e) => gripDown(e, s.id)}
                        onPointerMove={gripMove}
                        onPointerUp={gripUp}
                        onPointerCancel={gripUp}
                        onKeyDown={(e) => gripKey(e, s.id)}
                        className="grid h-11 w-7 cursor-grab touch-none place-items-center text-[#c3bcd8] active:cursor-grabbing"
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                          {[6, 12, 18].flatMap((y) =>
                            [9, 15].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" />),
                          )}
                        </svg>
                      </button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {owned.map((g) => (
            <OwnedServices
              key={g.owner.id}
              owner={g.owner}
              services={g.services}
              canTransfer={canTransfer}
              showRevenue={showRevenue}
            />
          ))}
        </div>
      )}

      <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <Drawer.Handle className="mb-3 md:hidden" />
            <div className={SHEET_SCROLL}>
              <Drawer.Title className="pb-1 text-xl font-bold">{sheetTitle}</Drawer.Title>
              <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
                Mudar preço ou duração vale só para os próximos agendamentos.
              </Drawer.Description>
              {sheet?.kind === "service" ? (
                <ServiceForm
                  key={sheetKey}
                  service={sheet.service}
                  preset={sheet.preset}
                  services={salon}
                  team={team}
                  onSaved={() => {
                    setOpen(false);
                    setQuery("");
                  }}
                  onDuplicate={duplicate}
                  onDelete={remove}
                />
              ) : null}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
