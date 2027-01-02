"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { loadRecent } from "./actions";
import { RecentList } from "./RecentList";
import type { RecentAction } from "./rules";

/**
 * A aba "O que eu fiz" do sino: busca ao entrar na tela. A linha abre ali mesmo, com as informações e as ações;
 * `onFolha` esconde e traz o sino de volta quando uma folha precisa abrir, e `versao` sobe nessa volta.
 */
export function RecentTab({ onFolha, versao }: { onFolha: (aberta: boolean) => void; versao: number }) {
  const t = useTranslations("painel");
  const [openId, setOpenId] = useState<string | null>(null);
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
  }, [load, versao]);

  return (
    <div className="grid gap-2">
      {error ? (
        <div role="alert" className="grid gap-3 rounded-2xl bg-fail-bg p-4 text-base font-semibold text-fail">
          {messageFor(error)}
          <Botao type="button" onClick={() => void load()} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
            {t("tentarDeNovo")}
          </Botao>
        </div>
      ) : null}
      {view ? (
        <RecentList
          items={view.items}
          readOnly={view.readOnly}
          openId={openId}
          onOpenRow={(id) => setOpenId((open) => (open === id ? null : id))}
          onChanged={() => void load()}
          lugar="sino"
          onFolha={onFolha}
        />
      ) : error ? null : (
        <div className="grid gap-2" aria-busy="true" aria-label={t("recentes.carregando")}>
          <div className="skel h-20 rounded-2xl" />
          <div className="skel h-20 rounded-2xl" />
        </div>
      )}
    </div>
  );
}
