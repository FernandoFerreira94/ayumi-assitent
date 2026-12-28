"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { loadRecent } from "./actions";
import { openRecentActions } from "./RecentActionsHost";
import { RecentList } from "./RecentList";
import type { RecentAction } from "./rules";

/**
 * A aba "O que eu fiz" do sino: busca ao entrar na tela. Tocar numa linha ou em Desfazer chama `onOpenRow` (o
 * sino fecha: o diálogo modal cobriria a folha) e abre a lista naquela linha; no Desfazer, já com o resumo.
 */
export function RecentTab({ onOpenRow }: { onOpenRow: () => void }) {
  const [view, setView] = useState<{ items: RecentAction[]; readOnly: boolean } | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  /** Só a busca mais nova vale: uma resposta atrasada não volta a lista no tempo */
  const latest = useRef(0);

  const load = useCallback(async () => {
    const call = ++latest.current;
    const res = await orOffline(loadRecent());
    if (call !== latest.current) return;
    setError(res.ok ? null : res.code);
    if (res.ok) setView(res.data);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  return (
    <div className="grid gap-2">
      {error ? (
        <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-base font-semibold text-fail">
          {messageFor(error)}
          <Botao type="button" onClick={() => void load()} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
            Tentar de novo
          </Botao>
        </div>
      ) : null}
      {view ? (
        <RecentList
          items={view.items}
          readOnly={view.readOnly}
          openId={null}
          onOpenRow={(id) => {
            onOpenRow();
            openRecentActions(id);
          }}
          onChanged={() => void load()}
          onAsk={(id) => {
            onOpenRow();
            openRecentActions(id, true);
          }}
          expandable={false}
        />
      ) : error ? null : (
        <div className="grid gap-2" aria-busy="true" aria-label="Carregando as últimas ações">
          <div className="skel h-20 rounded-2xl" />
          <div className="skel h-20 rounded-2xl" />
        </div>
      )}
    </div>
  );
}
