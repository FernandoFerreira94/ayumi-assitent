"use client";

import { lazy, useEffect, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Reserva } from "@/components/ui/Reserva";
import { useGlass } from "@/features/glass/useGlass";
import { isBusy } from "@/lib/update-check";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { useMediaQuery } from "@/lib/use-media";
import type { PlanNotice } from "../plan-change";
import { dismissPlanNoticeAction } from "../plan-notice-actions";

const DialogGlass = lazy(() => import("@/features/launch/DialogGlass"));

/** Espera a tela assentar e não passa por cima de outro alerta, folha ou campo em uso. */
export const SHOW_EVERY_MS = 1200;

function Group({ title, items, lost = false }: { title: string; items: string[]; lost?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="grid gap-2">
      <h3 className="text-sm font-bold text-muted">{title}</h3>
      <ul aria-label={title} className="grid gap-2">
        {items.map((t) => (
          <li key={t} className="flex items-start gap-2 text-sm font-semibold">
            <Icon name={lost ? "close" : "check"} size={18} className={`mt-0.5 shrink-0 ${lost ? "text-fail" : "text-ok"}`} />
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function save(key: PlanNotice["key"]) {
  const res = await dismissPlanNoticeAction(key).catch(() => null);
  if (!res?.ok) notify.error(res && !res.ok ? res.code : "NETWORK", () => void save(key));
}

/** Aviso ao entrar depois de uma troca de plano. Volta a cada abertura do app até o "Entendi". */
export function PlanNoticeDialog({ notice }: { notice: PlanNotice }) {
  const ref = useRef<HTMLDialogElement>(null);
  const done = useRef<string | null>(null);
  useCloseOnHide(ref);
  const semVidro = useMediaQuery("(prefers-reduced-transparency: reduce), (prefers-contrast: more)");
  const glass = useGlass() && !semVidro;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (done.current === notice.key) return;
    const timer = setInterval(() => {
      if (isBusy()) return;
      clearInterval(timer);
      setShown(true);
      ref.current?.showModal();
    }, SHOW_EVERY_MS);
    return () => clearInterval(timer);
  }, [notice.key]);

  // Fecha na hora e grava em seguida; se não gravar, o aviso volta na próxima abertura
  function close() {
    done.current = notice.key;
    ref.current?.close();
    setShown(false);
    void save(notice.key);
  }

  const gained = notice.kind === "gained";
  return (
    <dialog
      ref={ref}
      aria-labelledby="plan-notice-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="notif-dialog opiniao-vidro"
      data-glass-skip=""
    >
      {/* O conteúdo só existe aberto: o vidro não é montado em quem não tem aviso */}
      {shown ? (
        <div
          data-glass-host={glass || undefined}
          className="notif-panel relative grid max-h-[min(88dvh,760px)] w-[min(92vw,420px)] grid-rows-[minmax(0,1fr)] rounded-[32px]"
        >
          {glass ? (
            <Reserva fallback={null}>
              <DialogGlass />
            </Reserva>
          ) : null}
          <div className="relative z-10 grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-4 rounded-[inherit] p-5">
            <div className="flex items-center gap-3">
              <IconTile name={gained ? "sparkles" : "alert"} tint={gained ? "lavender" : "pink"} />
              <h2 id="plan-notice-title" className="text-xl font-bold leading-tight">
                {notice.title}
              </h2>
            </div>
            <div className="grid content-start gap-4 overflow-y-auto overscroll-contain">
              <Group title={notice.keeps.length ? "Novo para você" : "O que o plano tem"} items={notice.news} />
              <Group title="O que saiu" items={notice.lost} lost />
              <Group title="Continua com você" items={notice.keeps} />
              {gained ? null : (
                <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
                  Clientes, agenda e histórico continuam salvos.
                </p>
              )}
            </div>
            <Botao type="button" onClick={close} className="btn-tint min-h-12 rounded-full px-4 font-bold">
              Entendi
            </Botao>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
