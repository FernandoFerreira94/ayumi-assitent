"use client";

import { lazy, useEffect, useRef, useState, useTransition } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { notify } from "@/components/feedback/toast";
import { useGlass } from "@/features/glass/useGlass";
import { isBusy } from "@/lib/update-check";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { useMediaQuery } from "@/lib/use-media";
import { sendLaunchFeedback, skipLaunchFeedback } from "./actions";
import { FEEDBACK_MAX_LEN, FEEDBACK_QUESTIONS } from "./feedback";
import { Reserva } from "@/components/ui/Reserva";

const DialogGlass = lazy(() => import("./DialogGlass"));

const FIELD = "min-h-12 w-full resize-y rounded-xl border border-line bg-bg px-3 py-2.5 text-base font-semibold";
const SCORES = Array.from({ length: 11 }, (_, i) => i);
/** Espera a tela assentar e tenta de novo enquanto houver outro alerta, folha ou campo em uso. */
export const ASK_EVERY_MS = 1500;

/**
 * Alerta de opinião em Liquid Glass no Painel (só na conta com a chave, depois de 7 dias de
 * estúdio): pergunta primeiro e só abre as três perguntas se a pessoa aceitar. "Agora não" fecha na hora e
 * grava; se falhar, mostra o erro com "tentar de novo".
 */
export function FeedbackDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const done = useRef(false);
  useCloseOnHide(ref);
  const semVidro = useMediaQuery("(prefers-reduced-transparency: reduce), (prefers-contrast: more)");
  const glass = useGlass() && !semVidro;
  const [answering, setAnswering] = useState(false);
  const [helps, setHelps] = useState("");
  const [missing, setMissing] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const timer = setInterval(() => {
      if (!done.current && isBusy()) return;
      clearInterval(timer);
      if (!done.current) ref.current?.showModal();
    }, ASK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  // O botão tocado some ao trocar de passo: o foco vai para o título (no campo, abriria o teclado sozinho)
  useEffect(() => {
    if (answering) titleRef.current?.focus();
  }, [answering]);

  function finish() {
    done.current = true;
    ref.current?.close();
  }

  function skip() {
    finish();
    start(async () => {
      const res = await skipLaunchFeedback().catch(() => null);
      if (!res?.ok) notify.error(res && !res.ok ? res.code : "NETWORK", skip);
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (score === null) return;
    start(async () => {
      const res = await sendLaunchFeedback({ helps, missing, score }).catch(() => null);
      if (res?.ok) {
        finish();
        notify.success("Obrigada pelo retorno!", "A gente lê cada resposta para decidir o que melhorar primeiro.");
      } else notify.error(res && !res.ok ? res.code : "NETWORK");
    });
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="feedback-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) skip();
      }}
      className="notif-dialog opiniao-vidro"
      data-glass-skip=""
    >
      {/* O vidro é pintado um pouco além da borda: quem rola é o miolo, não o painel */}
      <div
        data-glass-host={glass || undefined}
        className="notif-panel relative grid max-h-[min(88dvh,760px)] w-[min(92vw,420px)] rounded-[38px]"
      >
        {glass ? (
          <Reserva fallback={null}>
            <DialogGlass />
          </Reserva>
        ) : null}
        <div className="relative z-10 grid min-h-0 gap-4 overflow-y-auto overscroll-contain rounded-[inherit] p-5">
          <div className={answering ? "grid gap-1" : "grid justify-items-center gap-1 text-center"}>
            {answering ? null : <Mascot size={104} mood="happy" />}
            <h2
              ref={titleRef}
              id="feedback-title"
              tabIndex={-1}
              className="text-xl font-bold leading-tight outline-none!"
            >
              {answering ? "Como está sendo usar o Bubbly?" : "Quer dar sua opinião sobre o Bubbly?"}
            </h2>
            {answering ? null : <p className="font-semibold text-muted">Leva menos de um minuto.</p>}
          </div>
          {answering ? (
            <form onSubmit={submit} className="grid gap-3">
              <label className="grid gap-1 text-sm font-bold">
                {FEEDBACK_QUESTIONS.helps}
                <textarea
                  value={helps}
                  onChange={(e) => setHelps(e.target.value)}
                  maxLength={FEEDBACK_MAX_LEN}
                  rows={2}
                  className={FIELD}
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                {FEEDBACK_QUESTIONS.missing}
                <textarea
                  value={missing}
                  onChange={(e) => setMissing(e.target.value)}
                  maxLength={FEEDBACK_MAX_LEN}
                  rows={2}
                  className={FIELD}
                />
              </label>
              <fieldset className="grid gap-2">
                <legend className="pb-1 text-sm font-bold">{FEEDBACK_QUESTIONS.score}</legend>
                <div className="grid grid-cols-6 gap-1.5">
                  {SCORES.map((n) => (
                    <label
                      key={n}
                      className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-line text-base font-bold tabular-nums has-[:checked]:border-primary has-[:checked]:bg-soft has-[:checked]:text-primary-text has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                    >
                      <input
                        type="radio"
                        name="score"
                        value={n}
                        checked={score === n}
                        onChange={() => setScore(n)}
                        className="sr-only"
                      />
                      {n}
                    </label>
                  ))}
                </div>
                <div className="flex justify-between text-xs font-semibold text-muted" aria-hidden="true">
                  <span>Nada provável</span>
                  <span>Com certeza</span>
                </div>
              </fieldset>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={pending || score === null}
                  className="min-h-12 flex-1 rounded-full bg-primary text-white px-4 font-bold disabled:opacity-60"
                >
                  {pending ? "Enviando…" : "Enviar"}
                </button>
                <button
                  type="button"
                  onClick={skip}
                  disabled={pending}
                  className="min-h-12 bg-soft text-primary-text rounded-full px-4 font-bold disabled:opacity-60"
                >
                  Agora não
                </button>
              </div>
            </form>
          ) : (
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => setAnswering(true)}
                className="min-h-12 rounded-full bg-primary px-4 font-bold text-white"
              >
                Dar minha opinião
              </button>
              <button
                type="button"
                onClick={skip}
                className="min-h-12 bg-soft text-primary-text rounded-full px-4 font-bold"
              >
                Agora não
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
