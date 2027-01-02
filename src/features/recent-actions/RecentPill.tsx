"use client";

import { useEffect, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { falar } from "@/features/duet/mascote";
import { useDuet } from "@/features/duet/useDuet";
import { agora } from "@/i18n/agora";
import { firstName } from "@/lib/names";
import { openRecentActions } from "./RecentActionsHost";
import { PILL_MS } from "./rules";

/** A última pílula tocada: ela remonta a cada tela e não pode voltar. "off" desliga (e2e: tests/e2e/sem-pilula.ts). */
const TAPPED_KEY = "bubbly:ultimas-acoes:pilula";

// Sem sessionStorage (bloqueado pelo navegador) a pílula só volta na próxima tela
function readTapped(): string | null {
  try {
    return sessionStorage.getItem(TAPPED_KEY);
  } catch {
    return null;
  }
}
function writeTapped(id: string) {
  try {
    sessionStorage.setItem(TAPPED_KEY, id);
  } catch {}
}

/** Acabou de ser feito: só então o balão do Duet fala (a pílula, mais discreta, fica os `PILL_MS`). */
const AGORA_MS = 20_000;
const jaTemDesfazer = () => [...document.querySelectorAll("[data-sonner-toast] button")].some((b) => b.textContent?.includes(agora("ui")("desfazer")));
const FALADA_KEY = "bubbly:ultimas-acoes:falada";

/**
 * No Duet não há pílula: a Bubbly conta o que acabou de ser feito, com Desfazer, uma vez só. Quem já mostrou o próprio
 * aviso com Desfazer (cancelar, faltou, concluir) não repete; na conversa o cartão já traz o dele.
 */
function useBalao(on: boolean, id: string | null, at: string | undefined, texto: string) {
  useEffect(() => {
    if (!on || !id || !at || Date.now() - new Date(at).getTime() > AGORA_MS) return;
    const timer = setTimeout(() => {
      try {
        if (sessionStorage.getItem(FALADA_KEY) === id || readTapped() === "off") return;
        sessionStorage.setItem(FALADA_KEY, id);
      } catch {}
      if (location.pathname === "/conversa" || jaTemDesfazer()) return;
      falar({ mood: "happy", texto, ms: 6000, acao: { rotulo: agora("ui")("desfazer"), fazer: () => openRecentActions(id, true) } });
    }, 500);
    return () => clearTimeout(timer);
  }, [on, id, at, texto]);
}

/**
 * "Marcou Ana": a ação mais nova da própria pessoa, por `PILL_MS` depois de feita. Folha, diálogo ou teclado abertos
 * a escondem pelo CSS (`.pilula-recente`). `clientName` encurta o título para o primeiro nome.
 */
export function RecentPill({
  action,
  readOnly,
}: {
  action: { id: string; at: string; title: string; clientName: string | null } | null;
  readOnly: boolean;
}) {
  /** O id que está na tela: só o navegador sabe a hora e o que já foi tocado */
  const [shown, setShown] = useState<string | null>(null);
  const id = readOnly ? null : (action?.id ?? null);
  const at = action?.at;
  const duet = useDuet();
  const curto = action ? (action.clientName ? action.title.replace(action.clientName, firstName(action.clientName)) : action.title) : "";
  useBalao(duet, id, at, curto);

  useEffect(() => {
    if (!id || !at) return;
    const expires = new Date(at).getTime() + PILL_MS;
    const left = expires - Date.now();
    const tapped = readTapped();
    if (left <= 0 || tapped === id || tapped === "off") return;
    void Promise.resolve().then(() => setShown(id));
    const timer = setTimeout(() => setShown(null), left);
    // O iPhone para o timer com o app em segundo plano: na volta, o relógio decide
    const onVisible = () => {
      if (Date.now() >= expires) setShown(null);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, at]);

  if (duet || !action || !id || shown !== id) return null;
  const { title } = action;
  return (
    <div className="pilula-recente">
      <Botao
        type="button"
        aria-label={`Últimas ações: ${title}`}
        onClick={() => {
          writeTapped(id);
          setShown(null);
          openRecentActions(id);
        }}
        className="btn-glass flex min-h-12 max-w-full items-center gap-2 rounded-full px-4 text-[15px] font-bold text-primary-text"
      >
        <Icon name="undo" size={18} />
        <span className="truncate">{curto}</span>
      </Botao>
    </div>
  );
}
