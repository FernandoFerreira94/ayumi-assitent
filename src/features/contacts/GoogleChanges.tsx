"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { notify } from "@/components/feedback/toast";
import { phoneLabel } from "@/lib/phone";
import { checkGoogleContacts, resolveGoogleChanges } from "./actions";
import type { Warning } from "./google-sync-rules";
import { orOffline } from "@/lib/or-offline";

/** Checa no máximo 1 vez a cada 10 min por aba (a People API tem cota por minuto; a tela não espera a checagem). */
export const CHECK_KEY = "bubbly:google-contacts-check";
const CHECK_EVERY_MS = 10 * 60 * 1000;

function due(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHECK_KEY) ?? 0);
    if (now - last < CHECK_EVERY_MS) return false;
    sessionStorage.setItem(CHECK_KEY, String(now));
  } catch {
    // Sem sessionStorage (modo privado antigo): checa mesmo assim
  }
  return true;
}

const choice = (w: Warning, accept: boolean) => ({
  clientId: w.clientId,
  accept,
  ...(w.name && { name: w.name.to }),
  ...(w.phone && { phone: w.phone.to }),
});

/** Faixa em Clientes: contatos que mudaram no Google e foram editados no Bubbly (prancha-contatos-google-aviso). */
export function GoogleChanges() {
  const router = useRouter();
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!due()) return;
    let alive = true;
    void checkGoogleContacts().then((r) => {
      if (!alive || !r.ok) return;
      setWarnings(r.data.warnings);
      if (r.data.autoUpdated > 0) {
        const n = r.data.autoUpdated;
        notify.success(n === 1 ? "1 contato atualizado do Google" : `${n} contatos atualizados do Google`);
        router.refresh();
      }
    });
    return () => {
      alive = false;
    };
  }, [router]);

  if (warnings.length === 0) return null;

  const resolve = (list: Warning[], accept: boolean) =>
    start(async () => {
      const r = await orOffline(resolveGoogleChanges(list.map((w) => choice(w, accept))));
      if (!r.ok) {
        notify.warning("Não deu para salvar agora", "Tente de novo em instantes.");
        return;
      }
      const ids = new Set(list.map((w) => w.clientId));
      setWarnings((ws) => ws.filter((w) => !ids.has(w.clientId)));
      if (accept) router.refresh();
    });

  const n = warnings.length;
  return (
    <section
      aria-label="Contatos que mudaram no Google"
      className="mb-3 rounded-2xl border border-[color-mix(in_srgb,var(--read)_22%,transparent)] bg-read-bg p-3"
    >
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid size-7 shrink-0 place-content-center rounded-full bg-surface text-sm font-extrabold text-read">
          G
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{n === 1 ? "1 contato mudou no Google" : `${n} contatos mudaram no Google`}</p>
          {open ? null : <p className="text-sm text-muted">Você editou {n === 1 ? "esse cliente" : "esses clientes"} aqui</p>}
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="min-h-11 shrink-0 px-2 text-sm font-bold text-read"
        >
          {open ? "Fechar" : "Ver"}
        </button>
      </div>
      {open ? (
        <>
          <ul className="mt-2 grid gap-2">
            {warnings.map((w) => (
              <li key={w.clientId} className="rounded-xl bg-surface p-3 text-sm">
                {w.name ? (
                  <p>
                    <span className="text-muted line-through">{w.name.from}</span> → <strong>{w.name.to}</strong>
                  </p>
                ) : null}
                {w.phone ? (
                  <p>
                    {w.name ? null : <>{w.client} · telefone: </>}
                    <span className="text-muted line-through">{phoneLabel(w.phone.from) || "sem telefone"}</span> →{" "}
                    <strong>{phoneLabel(w.phone.to)}</strong>
                  </p>
                ) : null}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    data-ajuda="atualizar-contato"
                    type="button"
                    disabled={pending}
                    onClick={() => resolve([w], true)}
                    className="btn-tint min-h-11 rounded-xl font-bold"
                  >
                    Atualizar
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => resolve([w], false)}
                    className="btn-glass min-h-11 rounded-xl font-bold text-primary-text"
                  >
                    Manter
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {n > 1 ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => resolve(warnings, true)}
              className="mt-2 min-h-11 w-full text-sm font-bold text-read"
            >
              Atualizar todas
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
