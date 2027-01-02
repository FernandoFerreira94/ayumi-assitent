"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { keepLooseRequestAction, loadLooseRequests } from "./actions";
import type { LooseRequest } from "./core";
import { keptMessage, looseNote, looseRequestTitle } from "./text";

/** "Decidir depois" vale até fechar o app: na próxima abertura o alerta volta. */
const LATER_KEY = "bubbly.looseRequests.later";
/** Ao voltar para o app (estava em segundo plano), confere de novo, no máximo a cada 2 min. */
const RECHECK_MS = 2 * 60_000;

function laterIds(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(LATER_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function remember(id: string) {
  try {
    sessionStorage.setItem(LATER_KEY, JSON.stringify([...laterIds(), id]));
  } catch {}
}

/**
 * Alerta ao abrir o app: a cliente pediu para remarcar ou cancelar por mensagem solta e o horário ainda não foi
 * tratado. Um por vez; acompanha o status (some quando a profissional remarca, cancela ou mantém o horário).
 */
export function LooseRequestHost() {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const router = useRouter();
  const pathname = usePathname();
  const [queue, setQueue] = useState<LooseRequest[]>([]);
  const [confirmKeep, setConfirmKeep] = useState(false);
  const [pending, start] = useTransition();
  const checked = useRef(0);

  const load = useCallback(() => {
    checked.current = Date.now();
    void loadLooseRequests()
      .catch(() => null)
      .then((res) => {
        if (!res?.ok) return;
        const later = laterIds();
        setQueue(res.data.filter((r) => !later.has(r.appointmentId)));
      });
  }, []);

  // Ao abrir e a cada troca de página: se a profissional já tratou o pedido, ele sai da fila
  useEffect(() => {
    load();
  }, [load, pathname]);

  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible" && Date.now() - checked.current > RECHECK_MS) load();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  // Na conversa com a Bubbly o mesmo pedido já está num cartão, com as ações
  const item = pathname === "/conversa" ? undefined : queue[0];
  useEffect(() => {
    if (item && !ref.current?.open) ref.current?.showModal();
    if (!item && ref.current?.open) ref.current.close();
  }, [item]);

  const next = () => {
    setConfirmKeep(false);
    setQueue((q) => q.slice(1));
    ref.current?.close();
  };

  const later = () => {
    if (item) remember(item.appointmentId);
    next();
  };

  const go = (url: string) => {
    if (item) remember(item.appointmentId);
    next();
    router.push(url);
  };

  const keep = () => {
    if (!item) return;
    if (!confirmKeep) return setConfirmKeep(true);
    start(async () => {
      const r = await keepLooseRequestAction(item.appointmentId).catch(() => ({ ok: false, code: "NETWORK" }) as const);
      if (r.ok) {
        notify.success("Horário mantido", keptMessage(item.reminded));
        next();
        router.refresh();
      } else notify.error((r as { code?: Parameters<typeof notify.error>[0] }).code);
    });
  };

  if (!item) return null;
  const title = looseRequestTitle(item.clientName, item.intent);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        later();
      }}
      className="notif-dialog"
    >
      <div className="status-fill" aria-hidden="true" />
      <div className="notif-panel grid max-h-[min(88dvh,760px)] w-[min(92vw,420px)] grid-rows-[auto_minmax(0,1fr)_auto] gap-3 rounded-[28px] p-5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-content-center rounded-2xl bg-[#d98a1c] text-lg font-bold text-white"
          >
            !
          </span>
          <h2 className="text-xl font-bold leading-tight">{title}</h2>
        </div>

        <div className="grid content-start gap-3 overflow-y-auto">
          <p className="text-base font-semibold leading-6 text-muted">
            {item.service}, {item.when}.
          </p>
          <p className="whitespace-pre-wrap rounded-2xl bg-white/70 px-4 py-3 text-base font-semibold leading-6">
            “{item.body}”
          </p>
          <p className="text-sm font-semibold text-muted">{looseNote(item.reminded)}</p>
        </div>

        <div className="grid gap-2">
          <Botao
            type="button"
            disabled={pending}
            onClick={() => go("/pendencias")}
            className="btn-tint min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
          >
            Resolver em Pendências
          </Botao>
          <Botao
            type="button"
            disabled={pending}
            onClick={() => go(`/agenda?conversa=${item.clientId}`)}
            className="btn-glass min-h-12 rounded-full px-4 font-bold"
          >
            Ver conversa
          </Botao>
          <Botao
            type="button"
            disabled={pending}
            onClick={keep}
            className="btn-glass min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
          >
            {pending ? "Salvando…" : confirmKeep ? "Toque de novo para manter o horário" : "Manter o horário"}
          </Botao>
          <div className="flex items-center justify-center pt-1 text-sm font-bold text-muted">
            <button type="button" disabled={pending} onClick={later} className="min-h-11 px-2">
              Decidir depois
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
