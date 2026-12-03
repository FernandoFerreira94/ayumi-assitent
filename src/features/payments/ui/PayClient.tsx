"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import type { PayState, PayView } from "../pay-page";

type Pix = { qr: string; qrBase64: string | null };
type Tab = "pix" | "cartao";

const ERRORS: Record<string, string> = {
  EMAIL: "Confira o e-mail: o Mercado Pago precisa dele para gerar o Pix.",
  CARD_REJECTED: "O cartão não foi aprovado. Tente outro cartão ou pague por Pix.",
  CARD_OFF: "Este estabelecimento não aceita cartão. Pague por Pix.",
  CLOSED: "Este link não vale mais.",
  RATE: "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  PROVIDER: "O Mercado Pago não respondeu agora. Tente de novo em instantes.",
};

/* eslint-disable @typescript-eslint/no-explicit-any -- SDK do Mercado Pago carregado por <script> */
declare global {
  interface Window {
    MercadoPago?: any;
  }
}

/** Carrega o SDK do Mercado Pago uma vez (só quando a cliente abre a aba Cartão). */
function loadSdk(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://sdk.mercadopago.com/js/v2";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("mp_sdk"));
    document.head.appendChild(s);
  });
}

async function post(token: string, body: unknown) {
  const res = await fetch(`/api/p/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json().catch(() => ({ ok: false, code: "PROVIDER" }))) as
    { ok: true; state: PayState; pix?: Pix } | { ok: false; code: string };
}

/**
 * Página do sinal da cliente: Pix (QR e copia e cola) ou cartão (Brick do Mercado Pago, dados do cartão vão
 * direto ao Mercado Pago). Enquanto o Pix não cai, pergunta a situação a cada 5 s e vira "Pago" sozinha.
 */
export function PayClient({ token, view }: { token: string; view: PayView }) {
  const [state, setState] = useState<PayState>(view.state);
  const [paidBy, setPaidBy] = useState<Tab | null>(view.method);
  const [tab, setTab] = useState<Tab>("pix");
  const [pix, setPix] = useState<Pix | null>(view.pix);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const asked = useRef(false);

  const genPix = useCallback(
    async (mail?: string) => {
      setBusy(true);
      setError(null);
      const r = await post(token, { method: "pix", ...(mail ? { email: mail } : {}) });
      setBusy(false);
      if (r.ok) {
        if (r.pix) setPix(r.pix);
        if (r.state !== "open") setState(r.state);
      } else if (r.code === "CLOSED") setState("closed");
      else setError(ERRORS[r.code] ?? ERRORS.PROVIDER);
    },
    [token],
  );

  // E-mail já cadastrado: o Pix sai sozinho ao abrir
  useEffect(() => {
    if (state === "open" && tab === "pix" && !pix && view.hasEmail && !asked.current) {
      asked.current = true;
      void genPix();
    }
  }, [state, tab, pix, view.hasEmail, genPix]);

  // Pix na tela: pergunta se caiu
  useEffect(() => {
    if (state !== "open" || !pix) return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const r = await fetch(`/api/p/${token}`, { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { state?: PayState } | null) : null;
      if (j?.state && j.state !== "open") {
        setPaidBy("pix");
        setState(j.state);
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [state, pix, token]);

  async function copy() {
    if (!pix) return;
    await navigator.clipboard?.writeText(pix.qr).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-10 pt-6 md:max-w-4xl md:pt-12">
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-11 place-items-center rounded-2xl bg-primary text-lg font-bold text-on-primary"
        >
          {view.salon.trim().charAt(0).toUpperCase() || "B"}
        </span>
        <div className="min-w-0">
          <p className="truncate text-base font-bold">{view.salon}</p>
          <p className="truncate text-sm font-semibold text-muted">
            {view.client ? `Oi, ${view.client}!` : (view.city ?? "Pagamento do sinal")}
          </p>
        </div>
      </header>

      {state === "paid" ? (
        <Done view={view} paidBy={paidBy} />
      ) : state !== "open" ? (
        <section className="glass mt-8 rounded-3xl p-6 text-center" aria-live="polite">
          <span className="mx-auto mb-3 inline-flex rounded-full bg-fail-bg px-3 py-1 text-sm font-bold text-fail">
            {state === "expired" ? "Link vencido" : "Link fechado"}
          </span>
          <p className="text-base font-semibold">
            Este link {state === "expired" ? "venceu" : "não vale mais"}. Fale com {view.salon} pelo WhatsApp para
            receber um novo.
          </p>
        </section>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-2 md:items-start md:gap-10">
          <section aria-label="Seu horário">
            <div className="glass rounded-2xl px-4 py-3">
              <p className="text-base font-bold">{view.service}</p>
              <p className="text-sm font-semibold capitalize text-muted">{view.when}</p>
            </div>
            <div className="mt-6 text-center md:text-left">
              <p className="text-sm font-semibold text-muted">Sinal para confirmar</p>
              <p className="text-4xl font-bold text-primary-text md:text-5xl">{formatBRL(view.amountCents)}</p>
              {view.restCents > 0 && (
                <p className="mt-1 text-sm font-semibold text-muted">
                  Falta {formatBRL(view.restCents)} para pagar no dia
                </p>
              )}
              <p className="mt-3">
                <span className="inline-flex items-center gap-1 rounded-full bg-wait-bg px-3 py-1 text-sm font-bold text-wait">
                  <Icon name="clock" size={14} /> Vence {view.expiresLabel}
                </span>
              </p>
            </div>
          </section>

          <section className="glass rounded-3xl p-4 md:p-5" aria-label="Forma de pagamento">
            {view.acceptCard && (
              <div
                role="tablist"
                aria-label="Forma de pagamento"
                className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-soft p-1"
              >
                {(["pix", "cartao"] as const).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    type="button"
                    aria-selected={tab === t}
                    onClick={() => {
                      setTab(t);
                      setError(null);
                    }}
                    className={`min-h-11 rounded-xl text-base font-bold ${tab === t ? "bg-surface text-primary-text shadow-sm" : "text-muted"}`}
                  >
                    {t === "pix" ? "Pix" : "Cartão"}
                  </button>
                ))}
              </div>
            )}

            {tab === "pix" ? (
              pix ? (
                <div className="text-center">
                  {pix.qrBase64 && (
                    // eslint-disable-next-line @next/next/no-img-element -- QR em base64 vindo do Mercado Pago
                    <img
                      src={`data:image/png;base64,${pix.qrBase64}`}
                      alt="QR code do Pix"
                      width={200}
                      height={200}
                      className="mx-auto rounded-xl border-8 border-white"
                    />
                  )}
                  <button
                    type="button"
                    onClick={copy}
                    className="btn-tint mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold"
                  >
                    <Icon name="copy" size={18} /> {copied ? "Copiado!" : "Copiar Pix copia e cola"}
                  </button>
                  <p className="mt-3 text-sm font-semibold text-muted" aria-live="polite">
                    Assim que o Pix cair, esta tela confirma sozinha.
                  </p>
                </div>
              ) : view.hasEmail ? (
                <p className="py-8 text-center text-base font-semibold text-muted" aria-live="polite">
                  {busy ? "Gerando o Pix…" : (error ?? "Gerando o Pix…")}
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void genPix(email.trim());
                  }}
                >
                  <label htmlFor="pay-email" className="text-sm font-bold">
                    Seu e-mail
                  </label>
                  <input
                    id="pay-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 min-h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base"
                  />
                  <p className="mt-1 text-sm font-semibold text-muted">
                    O Mercado Pago pede o e-mail para gerar o Pix.
                  </p>
                  <button
                    type="submit"
                    disabled={busy}
                    className="btn-tint mt-4 min-h-12 w-full rounded-2xl text-base font-bold disabled:opacity-60"
                  >
                    {busy ? "Gerando…" : "Gerar Pix"}
                  </button>
                </form>
              )
            ) : (
              <CardBrick
                token={token}
                view={view}
                onPaid={() => {
                  setPaidBy("cartao");
                  setState("paid");
                }}
                onError={setError}
              />
            )}

            {error && (pix || tab === "cartao" || !view.hasEmail) && (
              <p role="alert" className="mt-3 rounded-xl bg-fail-bg px-3 py-2 text-sm font-bold text-fail">
                {error}
              </p>
            )}
            <p className="mt-4 flex items-center justify-center gap-1 text-center text-xs font-semibold text-muted">
              <Icon name="lock" size={12} />
              {tab === "cartao"
                ? "Os dados do cartão vão direto ao Mercado Pago. O Bubbly não guarda."
                : "Pagamento processado pelo Mercado Pago"}
            </p>
          </section>
        </div>
      )}
    </main>
  );
}

function Done({ view, paidBy }: { view: PayView; paidBy: Tab | null }) {
  return (
    <section className="glass mt-8 rounded-3xl p-6 text-center" aria-live="polite">
      <span className="pay-done mx-auto mb-3 grid size-16 place-items-center rounded-full bg-ok-bg text-ok">
        <Icon name="check" size={34} />
      </span>
      <h1 className="text-2xl font-bold">Horário confirmado!</h1>
      <p className="mt-2 text-base font-semibold text-muted">
        Recebemos seu sinal de {formatBRL(view.amountCents)}
        {paidBy ? (paidBy === "pix" ? " por Pix" : " no cartão") : ""}.
        <br />
        <span className="capitalize">{view.service}</span>, {view.when}.
        <br />O recibo vai para o seu WhatsApp.
      </p>
    </section>
  );
}

/** Brick de cartão do Mercado Pago: à vista, só crédito/débito, e-mail pedido pelo próprio Brick. */
function CardBrick({
  token,
  view,
  onPaid,
  onError,
}: {
  token: string;
  view: PayView;
  onPaid: () => void;
  onError: (m: string | null) => void;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let ctrl: any = null;
    let gone = false;
    (async () => {
      try {
        await loadSdk();
        if (gone || !view.publicKey) return;
        const mp = new window.MercadoPago(view.publicKey, { locale: "pt-BR" });
        ctrl = await mp.bricks().create("cardPayment", "pay-card-brick", {
          initialization: { amount: view.amountCents / 100 },
          customization: {
            paymentMethods: { maxInstallments: 1, minInstallments: 1 },
            visual: { style: { theme: "default", customVariables: { baseColor: "#6d4aff" } } },
          },
          callbacks: {
            onReady: () => setReady(true),
            onError: () => onError(ERRORS.PROVIDER),
            onSubmit: async (data: any, extra: any) => {
              onError(null);
              const r = await post(token, {
                method: "cartao",
                cardToken: data?.token,
                paymentMethodId: data?.payment_method_id,
                paymentType: extra?.paymentTypeId,
                email: data?.payer?.email,
              });
              if (r.ok && r.state === "paid") onPaid();
              else if (r.ok) onError("Pagamento em análise no Mercado Pago. Assim que aprovar, o horário confirma.");
              else onError(ERRORS[r.code] ?? ERRORS.PROVIDER);
            },
          },
        });
      } catch {
        if (!gone) onError(ERRORS.PROVIDER);
      }
    })();
    return () => {
      gone = true;
      ctrl?.unmount?.();
    };
  }, [token, view.publicKey, view.amountCents, onPaid, onError]);
  return (
    <div>
      {!ready && <p className="py-6 text-center text-base font-semibold text-muted">Carregando o cartão…</p>}
      <div id="pay-card-brick" />
    </div>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
