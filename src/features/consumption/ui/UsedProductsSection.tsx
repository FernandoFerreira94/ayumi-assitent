"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { Gatilho } from "@/components/ui/Gatilho";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { Botao } from "@/components/ui/Botao";
import { Contador } from "@/components/ui/Contador";
import { Icon } from "@/components/ui/Icon";
import { Quantidade } from "@/components/ui/Quantidade";
import { useGlass } from "@/features/glass/useGlass";
import type { SyncResult } from "@/features/google/sync";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { concludeWithProductsAction, loadConcludeSheet, type PickProduct, type PreItem } from "../actions";
import { CLIENT_CHARGE_ENABLED, chargedTotal, splitByKind } from "../rules";

export type Concluded = { debited: number; pendingClient: number; sync: SyncResult };

/**
 * Folha "Concluir com produtos usados": a receita do serviço já vem marcada (sugestão), a pessoa confere,
 * ajusta a quantidade ou soma outro produto. Concluir sem lançar nada continua um toque no cartão.
 */
export function ConcludeWithProductsSheet({
  appointmentId,
  clientName,
  serviceName,
  time,
  nested = false,
  onConcluded,
  triggerClassName,
  children,
}: {
  appointmentId: string;
  clientName: string;
  serviceName: string;
  time: string;
  nested?: boolean;
  onConcluded: (res: Concluded) => void;
  triggerClassName: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("painel");
  const side = useSheetSide();
  const glass = useGlass();
  const Root = nested ? Drawer.NestedRoot : Drawer.Root;
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<PickProduct[] | null>(null);
  const [items, setItems] = useState<PreItem[]>([]);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    setError(null);
    setAdding(false);
    setQuery("");
    setCategory(null);
    if (!next) return;
    setCatalog(null);
    void loadConcludeSheet(appointmentId)
      .then((res) => {
        if (!res.ok) return setError(res.code);
        setCatalog(res.data.products);
        setItems(res.data.suggested);
      })
      .catch(() => setError("NETWORK"));
  }

  const byId = new Map((catalog ?? []).map((p) => [p.id, p]));
  const priced = items.map((i) => ({ ...i, priceCents: byId.get(i.productId)?.priceCents ?? null }));
  const { client, salon } = splitByKind(priced);

  const patch = (productId: string, change: Partial<PreItem>) =>
    setItems((cur) => cur.map((i) => (i.productId === productId ? { ...i, ...change } : i)));

  function conclude(lines: PreItem[]) {
    setError(null);
    start(async () => {
      const res = await concludeWithProductsAction(appointmentId, lines).catch(() => null);
      if (!res?.ok) {
        setError(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      setOpen(false);
      onConcluded(res.data);
    });
  }

  const categories = [...new Set((catalog ?? []).map((p) => p.category).filter((c): c is string => !!c))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
  const choices = (catalog ?? [])
    .filter((p) => !items.some((i) => i.productId === p.id))
    .filter((p) => category === null || p.category === category)
    .filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 8);

  return (
    <Root direction={side} open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Gatilho className={triggerClassName}>{children}</Gatilho>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(90dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">{t("consumo.concluirAtendimento")}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {clientName} · {serviceName} · {time}
            </Drawer.Description>

            <h3 className="pb-2 text-sm font-bold uppercase tracking-wide text-muted">{t("consumo.produtosUsados")}</h3>
            {catalog === null && !error ? (
              <p className="flex items-center gap-2 py-3 text-base font-semibold text-muted">
                <span className="spin" aria-hidden="true" />
                {t("consumo.carregando")}
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2">
                {items.map((i) => {
                  const p = byId.get(i.productId);
                  const low = p !== undefined && p.stock - i.qty < 0;
                  return (
                    <li key={i.productId} className="grid gap-2 rounded-2xl border border-line/60 bg-soft px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <b className="block truncate text-base">{p?.name ?? t("consumo.produto")}</b>
                          <span className="block text-sm font-semibold text-muted">
                            {p?.category ? `${p.category} · ` : ""}
                            {i.origin === "recipe" ? t("consumo.daReceita") : t("consumo.adicionado")}
                            {i.kind === "client" && p?.priceCents != null ? ` ${t("consumo.cada", { preco: formatBRL(p.priceCents) })}` : ""}
                          </span>
                        </span>
                        <button
                          type="button"
                          aria-label={t("consumo.tirar", { nome: p?.name ?? t("consumo.oProduto") })}
                          onClick={() => setItems((cur) => cur.filter((x) => x.productId !== i.productId))}
                          className="grid size-11 shrink-0 place-content-center rounded-full text-muted"
                        >
                          <Icon name="close" size={18} />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        {CLIENT_CHARGE_ENABLED ? (
                          <div role="group" aria-label={t("consumo.tipo")} className="flex gap-1">
                            {(["client", "salon"] as const).map((k) => (
                              <button
                                key={k}
                                type="button"
                                aria-pressed={i.kind === k}
                                disabled={k === "client" && p?.priceCents == null}
                                onClick={() => patch(i.productId, { kind: k })}
                                className={`min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-40 ${
                                  i.kind === k ? "bg-primary text-white" : "bg-white/60"
                                }`}
                              >
                                {k === "client" ? t("consumo.cliente") : t("consumo.salao")}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-sm font-bold text-muted">{t("consumo.usoSalao")}</span>
                        )}
                        {glass ? (
                          // Muitos produtos: só o CSS, para a folha não rolar pesada
                          <Quantidade
                            className="is-curta"
                            motor={items.length <= 4}
                            texto={String(i.qty)}
                            menos={{ label: t("menosUm"), disabled: i.qty <= 1, onClick: () => patch(i.productId, { qty: i.qty - 1 }) }}
                            mais={{ label: t("maisUm"), disabled: i.qty >= 99, onClick: () => patch(i.productId, { qty: i.qty + 1 }) }}
                          >
                            <Contador value={i.qty}>{i.qty}</Contador>
                          </Quantidade>
                        ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={t("menosUm")}
                            disabled={i.qty <= 1}
                            onClick={() => patch(i.productId, { qty: i.qty - 1 })}
                            className="grid size-11 place-content-center rounded-full bg-white/60 text-lg font-bold disabled:opacity-40"
                          >
                            −
                          </button>
                          <span className="w-8 text-center text-lg font-bold tabular-nums" aria-live="polite">
                            {i.qty}
                          </span>
                          <button
                            type="button"
                            aria-label={t("maisUm")}
                            disabled={i.qty >= 99}
                            onClick={() => patch(i.productId, { qty: i.qty + 1 })}
                            className="grid size-11 place-content-center rounded-full bg-white/60 text-lg font-bold disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                        )}
                      </div>
                      {low ? (
                        <p className="text-sm font-semibold text-wait">
                          {t("consumo.estoqueDe")}{" "}{p.stock}{" "}{t("consumo.negativo")}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
                {items.length === 0 ? (
                  <li className="text-base font-semibold text-muted">{t("consumo.nenhumMarcado")}</li>
                ) : null}
              </ul>
            )}

            {adding ? (
              <div className="mt-3 grid gap-2">
                <CampoBusca
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("consumo.buscar")}
                  aria-label={t("consumo.buscar")}
                  className="min-h-12 rounded-2xl bg-white/70 px-4 text-base font-semibold"
                />
                {categories.length > 0 ? (
                  <div role="group" aria-label={t("consumo.categoria")} className="flex flex-wrap gap-2">
                    {categories.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={category === c}
                        onClick={() => setCategory(category === c ? null : c)}
                        className={`min-h-11 rounded-full px-4 text-sm font-bold ${
                          category === c ? "bg-primary text-white" : "bg-white/60"
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                ) : null}
                <ul className="grid grid-cols-1 divide-y divide-line/60 rounded-2xl bg-white/50 px-3">
                  {choices.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setItems((cur) => [...cur, { productId: p.id, qty: 1, kind: "salon", origin: "manual" }]);
                          setAdding(false);
                          setQuery("");
                          setCategory(null);
                        }}
                        className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left text-base font-bold"
                      >
                        <span className="min-w-0">
                          <span className="block truncate">{p.name}</span>
                          {p.category ? (
                            <span className="block truncate text-sm font-semibold text-muted">{p.category}</span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-muted">{p.stock}{" "}{t("consumo.un")}</span>
                      </button>
                    </li>
                  ))}
                  {choices.length === 0 ? (
                    <li className="py-3 text-base font-semibold text-muted">{t("consumo.naoEncontrado")}</li>
                  ) : null}
                </ul>
              </div>
            ) : (
              <Botao
                type="button"
                disabled={catalog === null}
                onClick={() => setAdding(true)}
                className="btn-tint mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold disabled:opacity-60"
              >
                <Icon name="plus" size={18} />
                {t("consumo.adicionar")}
              </Botao>
            )}

            {items.length > 0 ? (
              <p className="mt-4 rounded-2xl bg-soft px-4 py-3 text-base font-semibold">
                {CLIENT_CHARGE_ENABLED && client.length > 0 ? (
                  <>
                    {t("consumo.cobrar")}{" "}<b className="tabular-nums">{formatBRL(chargedTotal(priced))}</b>
                    <br />
                  </>
                ) : null}
                {t("consumo.usoSalaoDois")}{" "}<b>{salon.length === 1 ? t("consumo.umItem") : t("consumo.itens", { n: salon.length })}</b>{" "}{t("consumo.baixa")}
              </p>
            ) : null}

            {error ? (
              <p role="alert" className="mt-3 rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
                {messageFor(error)}
              </p>
            ) : null}

            <div className="mt-4 grid gap-2">
              <Botao
                data-ajuda="concluir-horario"
                type="button"
                disabled={pending || catalog === null}
                onClick={() => conclude(items)}
                className="btn-tint inline-flex min-h-12 items-center justify-center rounded-full px-5 text-base font-bold disabled:opacity-60"
              >
                {pending ? t("salvando") : t("consumo.concluir")}
              </Botao>
              <Botao
                type="button"
                disabled={pending}
                onClick={() => conclude([])}
                className="btn-glass inline-flex min-h-12 items-center justify-center rounded-full px-5 text-base font-bold disabled:opacity-60"
              >
                {t("consumo.semProdutos")}
              </Botao>
            </div>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Root>
  );
}
