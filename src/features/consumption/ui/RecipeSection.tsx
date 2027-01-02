"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { messageFor } from "@/lib/errors";
import { loadRecipeAction, saveRecipeAction, type PickProduct, type RecipeData } from "../actions";

type Row = RecipeData["recipe"][number];

const stepper = "grid size-11 place-content-center rounded-full bg-white/60 text-lg font-bold disabled:opacity-40";

/**
 * "Produtos usados neste serviço": o que a folha de concluir já traz marcado. É só sugestão; quem conclui confere.
 * Salva por conta própria (botão Salvar receita), separado do formulário do serviço. Só o dono edita.
 */
export function RecipeSection({ serviceId }: { serviceId: string }) {
  const t = useTranslations("painel");
  const [catalog, setCatalog] = useState<PickProduct[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    void loadRecipeAction(serviceId)
      .then((res) => {
        if (!alive) return;
        if (!res.ok) return setFailed(true);
        setCatalog(res.data.products);
        setRows(res.data.recipe);
        setCanEdit(res.data.canEdit);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [serviceId]);

  const name = (id: string) => catalog?.find((p) => p.id === id)?.name ?? "Produto";
  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
  };
  const bump = (row: Row, by: number) => change(rows.map((x) => (x === row ? { ...x, qty: x.qty + by } : x)));
  const choices = (catalog ?? []).filter((p) => !rows.some((r) => r.productId === p.id));

  function save() {
    start(async () => {
      const res = await saveRecipeAction(serviceId, rows).catch(() => null);
      if (!res?.ok) {
        notify.error(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      setDirty(false);
      notify.success(t("consumo.receitaSalva"), t("consumo.receitaSalvaTexto"));
    });
  }

  return (
    <section aria-label={t("consumo.produtosServico")} className="grid gap-2 rounded-2xl bg-soft px-4 py-3">
      <h3 className="text-sm font-bold uppercase tracking-wide text-muted">{t("consumo.produtosServico")}</h3>
      <p className="text-sm font-semibold text-muted">{t("consumo.jaTraz")}</p>
      {failed ? (
        <p className="text-base font-semibold text-fail">{messageFor("UNKNOWN")}</p>
      ) : catalog === null ? (
        <p className="flex items-center gap-2 text-base font-semibold text-muted">
          <span className="spin" aria-hidden="true" />
          {t("consumo.carregando")}
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-2">
            {rows.map((r) => (
              <li key={r.productId} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-base font-bold">{name(r.productId)}</span>
                {canEdit ? (
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={t("consumo.menosUm", { nome: name(r.productId) })}
                      disabled={r.qty <= 1}
                      onClick={() => bump(r, -1)}
                      className={stepper}
                    >
                      −
                    </button>
                    <span className="w-7 text-center text-lg font-bold tabular-nums">{r.qty}</span>
                    <button
                      type="button"
                      aria-label={t("consumo.maisUm", { nome: name(r.productId) })}
                      disabled={r.qty >= 99}
                      onClick={() => bump(r, 1)}
                      className={stepper}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      aria-label={t("consumo.tirar", { nome: name(r.productId) })}
                      onClick={() => change(rows.filter((x) => x !== r))}
                      className="grid size-11 place-content-center rounded-full text-muted"
                    >
                      <Icon name="close" size={18} />
                    </button>
                  </span>
                ) : (
                  <span className="text-base font-bold tabular-nums">× {r.qty}</span>
                )}
              </li>
            ))}
            {rows.length === 0 ? (
              <li className="text-base font-semibold text-muted">{t("consumo.nenhumReceita")}</li>
            ) : null}
          </ul>
          {canEdit ? (
            <>
              {adding ? (
                <ul className="grid grid-cols-1 divide-y divide-line/60 rounded-2xl bg-white/50 px-3">
                  {choices.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          change([...rows, { productId: p.id, qty: 1, kind: "salon" }]);
                          setAdding(false);
                        }}
                        className="min-h-12 w-full py-2 text-left text-base font-bold"
                      >
                        {p.name}
                      </button>
                    </li>
                  ))}
                  {choices.length === 0 ? (
                    <li className="py-3 text-base font-semibold text-muted">{t("consumo.todosReceita")}</li>
                  ) : null}
                </ul>
              ) : (
                <Botao
                  type="button"
                  onClick={() => setAdding(true)}
                  className="btn-glass inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold"
                >
                  <Icon name="plus" size={18} />
                  {t("consumo.addReceita")}
                </Botao>
              )}
              <Botao
                type="button"
                disabled={!dirty || pending}
                onClick={save}
                className="btn-tint inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold disabled:opacity-60"
              >
                {pending ? t("salvando") : t("consumo.salvarReceita")}
              </Botao>
            </>
          ) : (
            <p className="text-sm font-semibold text-muted">{t("consumo.soDono")}</p>
          )}
        </>
      )}
    </section>
  );
}
