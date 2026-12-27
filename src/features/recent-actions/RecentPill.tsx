"use client";

import { useEffect, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { firstName } from "@/lib/names";
import { openRecentActions } from "./RecentActionsHost";
import { PILL_MS } from "./rules";

/** A última pílula tocada: ela remonta a cada tela e não pode voltar. */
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

  useEffect(() => {
    if (!id || !at) return;
    const left = new Date(at).getTime() + PILL_MS - Date.now();
    if (left <= 0 || readTapped() === id) return;
    void Promise.resolve().then(() => setShown(id));
    const timer = setTimeout(() => setShown(null), left);
    return () => clearTimeout(timer);
  }, [id, at]);

  if (!action || !id || shown !== id) return null;
  const { title, clientName } = action;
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
        <span className="truncate">{clientName ? title.replace(clientName, firstName(clientName)) : title}</span>
      </Botao>
    </div>
  );
}
