"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Lupa } from "@/components/ui/Lupa";
import { useGlass } from "@/features/glass/useGlass";
import { formatBRL } from "@/lib/dates";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { acceptProofAction, dismissProofAction, loadOpenProofs, requestDifferenceAction } from "./actions";
import type { OpenProof } from "./core";

/** "Decidir depois" vale até fechar o app: na próxima abertura o alerta volta. */
const LATER_KEY = "bubbly.proofs.later";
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

const firstName = (n: string) => n.trim().split(/\s+/)[0];

/**
 * Alerta ao abrir o app: comprovante do sinal que a IA não confirmou sozinha (pago a menos ou não deu para ler).
 * Um por vez, por cima da tela; some quando a profissional decide e volta na próxima abertura se ela adiar.
 */
export function ProofHost() {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const router = useRouter();
  const [queue, setQueue] = useState<OpenProof[]>([]);
  const [step, setStep] = useState<"main" | "diff">("main");
  const [showImage, setShowImage] = useState(false);
  const [grande, setGrande] = useState(false);
  const glass = useGlass();
  const [pending, start] = useTransition();
  const checked = useRef(0);

  const load = useCallback(() => {
    checked.current = Date.now();
    void loadOpenProofs()
      .catch(() => null)
      .then((res) => {
        if (!res?.ok) return;
        const later = laterIds();
        setQueue(res.data.filter((p) => !later.has(p.id)));
      });
  }, []);

  useEffect(() => {
    load();
    const onShow = () => {
      if (document.visibilityState === "visible" && Date.now() - checked.current > RECHECK_MS) load();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  const proof = queue[0];
  useEffect(() => {
    if (proof && !ref.current?.open) ref.current?.showModal();
  }, [proof]);

  const next = () => {
    setStep("main");
    setShowImage(false);
    setGrande(false);
    setQueue((q) => q.slice(1));
    ref.current?.close();
  };

  const later = () => {
    if (proof) remember(proof.id);
    next();
  };

  function run(action: () => Promise<{ ok: boolean; code?: string }>, done: string, detail?: string) {
    start(async () => {
      const r = await action().catch(() => ({ ok: false, code: "NETWORK" }) as const);
      if (r.ok) {
        notify.success(done, detail);
        next();
        router.refresh();
      } else notify.error((r as { code?: Parameters<typeof notify.error>[0] }).code);
    });
  }

  if (!proof) return null;
  const name = firstName(proof.client);
  const short = proof.status === "short" && proof.amountCents != null && !!proof.differencePreview;
  const src = `/api/deposit-proofs/${proof.id}`;

  return (
    <dialog
      ref={ref}
      aria-label={short ? "Sinal pago a menos" : "Comprovante para conferir"}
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
            className={`grid size-10 shrink-0 place-content-center rounded-2xl text-lg font-bold text-white ${short ? "bg-[#d98a1c]" : "bg-[var(--primary,#6d4aff)]"}`}
          >
            {short ? "!" : "?"}
          </span>
          <h2 className="text-xl font-bold leading-tight">
            {short ? "Sinal pago a menos" : "Comprovante para conferir"}
          </h2>
        </div>

        <div className="grid content-start gap-3 overflow-y-auto">
          {step === "main" ? (
            <p className="text-base font-semibold leading-6 text-muted">
              {short ? (
                <>
                  {name} mandou um comprovante de{" "}
                  <b className="text-[var(--fg,#17142b)]">{formatBRL(proof.amountCents!)}</b>, mas faltavam{" "}
                  <b className="text-[var(--fg,#17142b)]">{formatBRL(proof.leftCents)}</b> de sinal ({proof.service},{" "}
                  {proof.when}).
                </>
              ) : (
                <>
                  {name} mandou uma imagem que não deu para conferir
                  {proof.reason ? `: ${proof.reason}` : ""}. O sinal que falta é{" "}
                  <b className="text-[var(--fg,#17142b)]">{formatBRL(proof.leftCents)}</b> ({proof.service},{" "}
                  {proof.when}).
                </>
              )}
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-muted">
                {name} recebe esta mensagem no WhatsApp. Os {formatBRL(proof.amountCents!)} entram como sinal parcial.
              </p>
              <p className="whitespace-pre-wrap rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold leading-6">
                {proof.differencePreview}
              </p>
            </>
          )}

          {showImage && proof.hasImage ? (
            glass ? (
              // Prancha 9: a lente aumenta o trecho por baixo dela; um toque fora dela ocupa a largura toda, outro volta
              <ComLupa ligada={!grande}>
                <button
                  type="button"
                  aria-pressed={grande}
                  aria-label={`Comprovante enviado por ${name}: ${grande ? "diminuir" : "ampliar"}`}
                  onClick={() => setGrande((g) => !g)}
                  className={`block w-full overflow-hidden rounded-2xl ${grande ? "cursor-zoom-out" : "cursor-zoom-in"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- imagem privada servida pela própria API */}
                  <img
                    src={src}
                    alt=""
                    className={`w-full border border-white/70 bg-white ${grande ? "h-auto" : "max-h-[50dvh] object-contain"}`}
                  />
                </button>
              </ComLupa>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element -- imagem privada servida pela própria API */
              <img
                src={src}
                alt={`Comprovante enviado por ${name}`}
                className="max-h-[50dvh] w-full rounded-2xl border border-white/70 bg-white object-contain"
              />
            )
          ) : null}
        </div>

        <div className="grid gap-2">
          {step === "diff" ? (
            <>
              <Botao
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () => requestDifferenceAction(proof.id),
                    "Diferença pedida",
                    `${name} recebeu o valor que falta e o Pix.`,
                  )
                }
                className="btn-tint min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
              >
                {pending ? "Enviando…" : `Enviar para ${name}`}
              </Botao>
              <Botao
                type="button"
                disabled={pending}
                onClick={() => setStep("main")}
                className="btn-glass min-h-12 rounded-full px-4 font-bold"
              >
                Voltar
              </Botao>
            </>
          ) : (
            <>
              <Botao
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () => acceptProofAction(proof.id),
                    "Sinal confirmado",
                    `${name} recebeu o recibo e o horário ficou confirmado.`,
                  )
                }
                className="btn-tint min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
              >
                {pending
                  ? "Salvando…"
                  : short
                    ? `Aceitar ${formatBRL(proof.amountCents!)}`
                    : `Marcar sinal de ${formatBRL(proof.leftCents)} recebido`}
              </Botao>
              {short ? (
                <Botao
                  type="button"
                  disabled={pending}
                  onClick={() => setStep("diff")}
                  className="btn-glass min-h-12 rounded-full px-4 font-bold"
                >
                  Pedir a diferença
                </Botao>
              ) : (
                <Botao
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => dismissProofAction(proof.id), "Ok, deixei de lado")}
                  className="btn-glass min-h-12 rounded-full px-4 font-bold"
                >
                  Não é comprovante
                </Botao>
              )}
              <div className="flex items-center justify-center gap-6 whitespace-nowrap pt-1 text-sm font-bold text-[var(--pt,#5535e6)]">
                {proof.hasImage && !proof.isPdf ? (
                  showImage ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowImage(false);
                        setGrande(false);
                      }}
                      className="min-h-11 px-2"
                    >
                      Esconder comprovante
                    </button>
                  ) : (
                    <button type="button" onClick={() => setShowImage(true)} className="min-h-11 px-2">
                      Ver comprovante
                    </button>
                  )
                ) : null}
                {proof.hasImage && proof.isPdf ? (
                  <a href={src} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center px-2">
                    Ver comprovante
                  </a>
                ) : null}
                <button type="button" disabled={pending} onClick={later} className="min-h-11 px-2 text-muted">
                  Decidir depois
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

/** Ampliada, a imagem já se lê: sem a lente por cima. */
const ComLupa = ({ ligada, children }: { ligada: boolean; children: React.ReactNode }) =>
  ligada ? <Lupa label="Lupa: arraste sobre o comprovante">{children}</Lupa> : children;
