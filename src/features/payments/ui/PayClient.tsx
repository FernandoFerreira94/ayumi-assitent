"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { ResultBubble, StepIcon } from "@/components/feedback/ResultBubble";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import type { PayState, PayView } from "../pay-page";
import { REJECT_TEXT, type RejectReason } from "../reject-reason";

type Pix = { qr: string; qrBase64: string | null };
type Method = "pix" | "cartao";
type Step = "wait" | "run" | "done" | "fail" | "warn";
type Result = { kind: "paid"; live: boolean } | { kind: "rejected"; reason: RejectReason } | { kind: "review" };

const ERRORS: Record<string, string> = {
  EMAIL: "Confira o e-mail: o Mercado Pago precisa dele para gerar o Pix.",
  CARD_OFF: "Este estabelecimento não aceita cartão. Pague por Pix.",
  CLOSED: "Este link não vale mais.",
  RATE: "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  PROVIDER: "O Mercado Pago não respondeu agora. Tente de novo em instantes.",
};
const STEPS = ["Enviando ao Mercado Pago", "Esperando a aprovação do banco", "Confirmando seu horário"];
const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/* eslint-disable @typescript-eslint/no-explicit-any -- SDK do Mercado Pago carregado por <script> */
declare global {
  interface Window {
    MercadoPago?: any;
  }
}

/** Carrega o SDK do Mercado Pago uma vez (só quando a cliente abre o cartão). */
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

type PostResult =
  { ok: true; state: PayState; pix?: Pix; review?: true } | { ok: false; code: string; reason?: RejectReason };

async function post(token: string, body: unknown): Promise<PostResult> {
  const res = await fetch(`/api/p/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  return ((await res?.json().catch(() => null)) ?? { ok: false, code: "PROVIDER" }) as PostResult;
}

/** "Vence em 23h 40min" a partir do prazo; null quando já passou. */
function leftLabel(iso: string, now: number): string | null {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return null;
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `Vence em ${min} min`;
  const h = Math.floor(min / 60);
  return `Vence em ${h}h${min % 60 ? ` ${min % 60}min` : ""}`;
}

const waLink = (phone: string | null, text: string) =>
  phone ? `https://wa.me/${phone.startsWith("55") ? phone : `55${phone}`}?text=${encodeURIComponent(text)}` : null;

/**
 * Página do sinal da cliente (link do WhatsApp, sem login). Celular em passos: resumo → Pix ou cartão (com
 * Voltar) → resultado. Desktop: resumo fixo à esquerda e o pagamento à direita. Pagou: anel, faíscas e ok do
 * agendar; recusado: X e o motivo; em análise: relógio. Enquanto o pagamento não cai, pergunta a cada 5 s.
 */
export function PayClient({ token, view }: { token: string; view: PayView }) {
  const [state, setState] = useState<PayState>(view.state);
  const [result, setResult] = useState<Result | null>(view.state === "paid" ? { kind: "paid", live: false } : null);
  const [paidBy, setPaidBy] = useState<Method | null>(view.method);
  const [method, setMethod] = useState<Method>(view.method === "cartao" && view.acceptCard ? "cartao" : "pix");
  const [paying, setPaying] = useState(false); // celular: saiu do resumo
  const [desktop, setDesktop] = useState(false);
  const [pix, setPix] = useState<Pix | null>(view.pix);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [slow, setSlow] = useState(false);
  const [brickKey, setBrickKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const asked = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const on = () => setDesktop(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Contagem regressiva do prazo; venceu com a tela aberta, fecha
  useEffect(() => {
    if (state !== "open") return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [state]);
  const left = leftLabel(view.expiresAt, now);
  // Venceu com a tela aberta e nada pago: mostra como vencido
  const shown: PayState = state === "open" && !left && !result ? "expired" : state;

  const showPay = paying || desktop;

  const genPix = useCallback(
    async (mail?: string) => {
      setBusy(true);
      setError(null);
      const r = await post(token, { method: "pix", ...(mail ? { email: mail } : {}) });
      setBusy(false);
      if (r.ok) {
        if (r.pix) setPix(r.pix);
        if (r.state === "paid") setResult({ kind: "paid", live: true });
        else if (r.state !== "open") setState(r.state);
      } else if (r.code === "CLOSED") setState("closed");
      else setError(ERRORS[r.code] ?? ERRORS.PROVIDER);
    },
    [token],
  );

  // E-mail já cadastrado: o Pix sai sozinho quando a parte do pagamento aparece
  useEffect(() => {
    if (state === "open" && !result && showPay && method === "pix" && !pix && view.hasEmail && !asked.current) {
      asked.current = true;
      void genPix();
    }
  }, [state, result, showPay, method, pix, view.hasEmail, genPix]);

  // Pix na tela ou cartão em análise: pergunta se caiu
  const listening = state === "open" && ((!!pix && !result) || result?.kind === "review");
  useEffect(() => {
    if (!listening) return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const r = await fetch(`/api/p/${token}`, { cache: "no-store" }).catch(() => null);
      const j = r?.ok
        ? ((await r.json().catch(() => null)) as { state?: PayState; rejected?: RejectReason } | null)
        : null;
      if (j?.state === "paid") {
        setPaidBy((m) => m ?? (result?.kind === "review" ? "cartao" : "pix"));
        setResult({ kind: "paid", live: true });
      } else if (j?.state && j.state !== "open") setState(j.state);
      // Cartão em análise que o banco recusou: sai da espera e mostra o motivo (dá para tentar outro ou o Pix)
      else if (j?.rejected && result?.kind === "review") setResult({ kind: "rejected", reason: j.rejected });
    }, 5000);
    return () => window.clearInterval(id);
  }, [listening, token, result]);

  // Cada troca de tela volta ao topo (no celular o resultado entra no lugar do formulário)
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: "start" });
  }, [paying, result]);

  const back = () => {
    setError(null);
    if (result?.kind === "rejected") {
      setResult(null);
      setBrickKey((k) => k + 1);
      return;
    }
    setPaying(false);
  };

  const onCardSubmit = useCallback(
    async (body: Record<string, unknown>) => {
      setError(null);
      setSlow(false);
      setSteps(["run", "wait", "wait"]);
      const slowId = window.setTimeout(() => setSlow(true), 8000);
      const r = await post(token, body);
      window.clearTimeout(slowId);
      if (r.ok && r.state === "paid") {
        setSteps(["done", "run", "wait"]);
        await wait(350);
        setSteps(["done", "done", "run"]);
        await wait(350);
        setSteps(["done", "done", "done"]);
        await wait(300);
        setPaidBy("cartao");
        setResult({ kind: "paid", live: true });
      } else if (r.ok && r.state === "open") {
        setSteps(["done", "warn", "wait"]);
        await wait(500);
        setResult({ kind: "review" });
      } else if (r.ok) {
        setState(r.state);
      } else if (r.code === "CARD_REJECTED") {
        setSteps(["done", "fail", "wait"]);
        await wait(500);
        setResult({ kind: "rejected", reason: r.reason ?? "generic" });
      } else if (r.code === "CLOSED") setState("closed");
      else setError(ERRORS[r.code] ?? ERRORS.PROVIDER);
      setSteps(null);
    },
    [token],
  );

  const contact = (text: string) => waLink(view.contactPhone, text);
  const showBack = !desktop && ((paying && !result && !steps) || result?.kind === "rejected");
  const closed = shown === "expired" || shown === "closed";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-10 md:max-w-5xl md:px-8">
      <div ref={topRef} />
      <header className="sticky top-0 z-10 -mx-4 flex min-h-16 items-center gap-3 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md md:static md:mx-0 md:px-0 md:pt-6">
        {showBack ? (
          <button
            type="button"
            onClick={back}
            className="btn-glass inline-flex min-h-11 items-center gap-0.5 rounded-full pl-2 pr-4 text-base font-bold"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              aria-hidden="true"
            >
              <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Voltar
          </button>
        ) : (
          <span
            aria-hidden
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-lg font-bold text-on-primary"
          >
            {view.salon.trim().charAt(0).toUpperCase() || "B"}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold">{view.salon}</p>
          <p className="truncate text-sm font-semibold text-muted">
            {showBack ? (method === "pix" ? "Pagar com Pix" : "Pagar no cartão") : "Pagamento do sinal"}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-muted">
          <Icon name="lock" size={12} /> Seguro
        </span>
      </header>

      {closed && !result ? (
        <Closed view={view} state={shown} contact={contact} />
      ) : (
        <div className="mt-3 grid gap-6 md:mt-6 md:grid-cols-[380px_1fr] md:items-start md:gap-8">
          <aside className={`${paying || result ? "hidden md:block" : ""} md:sticky md:top-6`}>
            <Summary view={view} left={left} paid={result?.kind === "paid"} />
            {!result && (
              <div className="md:hidden">
                <p className="mt-6 text-base font-bold">Como você quer pagar?</p>
                <div role="radiogroup" aria-label="Forma de pagamento" className="mt-2 grid gap-2.5">
                  <MethodOption on={method === "pix"} onPick={() => setMethod("pix")} kind="pix" />
                  {view.acceptCard && (
                    <MethodOption on={method === "cartao"} onPick={() => setMethod("cartao")} kind="cartao" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPaying(true)}
                  className="btn-tint mt-5 min-h-13 w-full rounded-full text-base font-bold"
                >
                  Continuar
                </button>
              </div>
            )}
          </aside>

          <section
            className={`${!paying && !result ? "hidden md:block" : ""} glass rounded-3xl p-4 md:p-6`}
            aria-label="Pagamento"
          >
            {result ? (
              <ResultView
                result={result}
                view={view}
                paidBy={paidBy}
                contact={contact}
                onPix={() => {
                  setResult(null);
                  setMethod("pix");
                  setPaying(true);
                }}
                onRetryCard={() => {
                  setResult(null);
                  setBrickKey((k) => k + 1);
                }}
              />
            ) : (
              <>
                <div className={steps ? "hidden" : ""}>
                  {view.acceptCard && (
                    <div
                      role="tablist"
                      aria-label="Forma de pagamento"
                      className="mb-5 hidden grid-cols-2 gap-1 rounded-2xl bg-soft p-1 md:grid"
                    >
                      {(["pix", "cartao"] as const).map((t) => (
                        <button
                          key={t}
                          role="tab"
                          type="button"
                          aria-selected={method === t}
                          onClick={() => {
                            setMethod(t);
                            setError(null);
                          }}
                          className={`min-h-11 rounded-xl text-base font-bold ${method === t ? "bg-surface text-primary-text shadow-sm" : "text-muted"}`}
                        >
                          {t === "pix" ? "Pix · confirma na hora" : "Cartão"}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="mb-4 text-center md:hidden">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted">
                      {method === "pix" ? "Pague com Pix" : "Pague no cartão"}
                    </p>
                    <p className="text-3xl font-bold text-primary-text">{formatBRL(view.amountCents)}</p>
                  </div>
                  {method === "pix" ? (
                    <PixPanel
                      pix={pix}
                      hasEmail={view.hasEmail}
                      busy={busy}
                      error={error}
                      email={email}
                      setEmail={setEmail}
                      onGenerate={() => void genPix(email.trim())}
                      amountCents={view.amountCents}
                    />
                  ) : showPay ? (
                    <CardBrick key={brickKey} view={view} onSubmit={onCardSubmit} onError={setError} />
                  ) : null}
                  {error && (pix || method === "cartao" || !view.hasEmail) && (
                    <p role="alert" className="mt-3 rounded-xl bg-fail-bg px-3 py-2 text-sm font-bold text-fail">
                      {error}
                    </p>
                  )}
                  <p className="mt-4 flex items-center justify-center gap-1 text-center text-xs font-semibold text-muted">
                    <Icon name="lock" size={12} />
                    {method === "cartao"
                      ? "Os dados do cartão vão direto ao Mercado Pago. O Bubbly não guarda."
                      : "Pagamento processado pelo Mercado Pago"}
                  </p>
                </div>
                {steps && <Processing steps={steps} slow={slow} />}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function Summary({ view, left, paid }: { view: PayView; left: string | null; paid: boolean }) {
  const restAfter = Math.max(0, view.restCents);
  const done = Math.min(100, Math.round((view.amountCents / Math.max(view.priceCents, 1)) * 100));
  return (
    <>
      {!paid && (
        <p className="mb-3 text-base font-semibold text-muted md:hidden">
          Oi, <b className="text-fg">{view.client}</b>! Falta só o sinal para confirmar seu horário.
        </p>
      )}
      <div className="glass rounded-3xl p-4 md:p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Seu horário</p>
        <p className="mt-1 text-lg font-bold">{view.service}</p>
        <ul className="mt-2 grid gap-1.5 text-[15px] font-semibold">
          <li className="flex items-start gap-2">
            <Icon name="calendar" size={18} className="mt-0.5 shrink-0 text-primary" />
            <span className="inline-block first-letter:uppercase">{view.when}</span>
          </li>
          {view.address && (
            <li className="flex items-start gap-2">
              <Icon name="map" size={18} className="mt-0.5 shrink-0 text-primary" />
              <span>
                {view.address}
                {view.mapUrl && (
                  <>
                    {" · "}
                    <a
                      href={view.mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-text underline"
                    >
                      Ver no mapa
                    </a>
                  </>
                )}
              </span>
            </li>
          )}
        </ul>
        {!paid && (
          <>
            <div className="my-4 border-t border-dashed border-line" />
            <p className="text-xs font-bold uppercase tracking-wide text-muted">Sinal para confirmar</p>
            <p className="text-4xl font-bold text-primary-text md:text-5xl">{formatBRL(view.amountCents)}</p>
            {view.priceCents > view.amountCents && (
              <>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-soft" aria-hidden="true">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${done}%` }} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-2xl bg-soft px-3 py-2">
                    <p className="text-xs font-bold text-muted">Agora (sinal)</p>
                    <p className="text-base font-bold">{formatBRL(view.amountCents)}</p>
                  </div>
                  <div className="rounded-2xl bg-soft px-3 py-2">
                    <p className="text-xs font-bold text-muted">No dia</p>
                    <p className="text-base font-bold">{formatBRL(restAfter)}</p>
                  </div>
                </div>
              </>
            )}
            {left && (
              <p className="mt-3">
                <span className="inline-flex items-center gap-1 rounded-full bg-wait-bg px-3 py-1 text-sm font-bold text-wait">
                  <Icon name="clock" size={14} /> {left} · {view.expiresLabel}
                </span>
              </p>
            )}
          </>
        )}
      </div>
      {!paid && (
        <p className="mt-3 hidden px-1 text-sm font-semibold text-muted md:block">
          Ao pagar, seu horário confirma na hora e o recibo vai para o seu WhatsApp.
        </p>
      )}
    </>
  );
}

function MethodOption({ on, onPick, kind }: { on: boolean; onPick: () => void; kind: Method }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`grid min-h-16 grid-cols-[44px_1fr_22px] items-center gap-3 rounded-2xl border-2 bg-surface px-3.5 py-3 text-left transition ${on ? "border-primary shadow-[0_0_0_4px_var(--soft)]" : "border-line"}`}
    >
      <span
        aria-hidden
        className={`grid size-11 place-items-center rounded-xl text-sm font-bold text-white ${kind === "pix" ? "bg-[#1FB7A6]" : "bg-primary"}`}
      >
        {kind === "pix" ? "PIX" : <Icon name="wallet" size={20} />}
      </span>
      <span>
        <span className="block text-base font-bold">{kind === "pix" ? "Pix" : "Cartão"}</span>
        <span className="block text-sm font-semibold text-muted">
          {kind === "pix" ? "Confirma na hora" : "Crédito ou débito, à vista"}
        </span>
      </span>
      <span
        aria-hidden
        className={`size-5.5 rounded-full ${on ? "border-[7px] border-primary" : "border-2 border-line"}`}
      />
    </button>
  );
}

function PixPanel({
  pix,
  hasEmail,
  busy,
  error,
  email,
  setEmail,
  onGenerate,
  amountCents,
}: {
  pix: Pix | null;
  hasEmail: boolean;
  busy: boolean;
  error: string | null;
  email: string;
  setEmail: (v: string) => void;
  onGenerate: () => void;
  amountCents: number;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!pix) return;
    await navigator.clipboard?.writeText(pix.qr).catch(() => {});
    navigator.vibrate?.(15);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }
  if (!pix && !hasEmail)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGenerate();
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
        <p className="mt-1 text-sm font-semibold text-muted">O Mercado Pago pede o e-mail para gerar o Pix.</p>
        <button
          type="submit"
          disabled={busy}
          className="btn-tint mt-4 min-h-13 w-full rounded-full text-base font-bold disabled:opacity-60"
        >
          {busy ? "Gerando o Pix…" : "Gerar Pix"}
        </button>
      </form>
    );
  if (!pix)
    return (
      <div className="grid place-items-center gap-3 py-6 text-center" aria-live="polite">
        <div className="size-[200px] animate-pulse rounded-2xl bg-soft" aria-hidden="true" />
        <p className="text-base font-semibold text-muted">
          {busy || !error ? "Gerando o Pix…" : "Não deu para gerar."}
        </p>
        {error && !busy && (
          <button type="button" onClick={onGenerate} className="btn-glass min-h-11 rounded-full px-5 font-bold">
            Tentar de novo
          </button>
        )}
      </div>
    );
  return (
    <div className="md:grid md:grid-cols-[220px_1fr] md:items-start md:gap-6">
      {pix.qrBase64 && (
        <div className="pay-qr relative mx-auto w-fit overflow-hidden rounded-2xl border border-line bg-white p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- QR em base64 vindo do Mercado Pago */}
          <img src={`data:image/png;base64,${pix.qrBase64}`} alt="QR code do Pix" width={200} height={200} />
          <span className="pay-scan" aria-hidden="true" />
        </div>
      )}
      <div>
        <p className="mt-4 hidden text-lg font-bold md:mt-0 md:block">Escaneie com o app do banco</p>
        <button
          type="button"
          onClick={copy}
          className="btn-tint mt-4 flex min-h-13 w-full items-center justify-center gap-2 rounded-full text-base font-bold md:w-auto md:px-6"
        >
          <Icon name={copied ? "check" : "copy"} size={18} /> {copied ? "Copiado!" : "Copiar código Pix"}
        </button>
        <ol className="mt-4 grid gap-2 text-sm font-semibold">
          {[
            "Copie o código (ou leia o QR code)",
            "No app do banco, escolha Pix copia e cola",
            `Confira ${formatBRL(amountCents)} e confirme. Esta tela confirma sozinha`,
          ].map((t, i) => (
            <li key={t} className="grid grid-cols-[24px_1fr] items-start gap-2">
              <span className="grid size-6 place-items-center rounded-full bg-soft text-xs font-bold text-primary-text">
                {i + 1}
              </span>
              <span className="pt-0.5">{t}</span>
            </li>
          ))}
        </ol>
        <div
          className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-primary/40 bg-surface px-3.5 py-3"
          aria-live="polite"
        >
          <span className="pay-ping size-2.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          <span>
            <span className="block text-sm font-bold">Esperando o Pix…</span>
            <span className="block text-xs font-semibold text-muted">
              Pode deixar a tela aberta ou voltar depois pelo mesmo link.
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

function Processing({ steps, slow }: { steps: Step[]; slow: boolean }) {
  return (
    <div className="grid place-items-center gap-2 py-4 text-center" role="status" aria-live="polite">
      <div className="relative grid size-50 place-items-center">
        <span className="pay-orbit absolute inset-1.5 rounded-full" aria-hidden="true" />
        <Mascot mood="focused" size={130} />
      </div>
      <h2 className="text-2xl font-bold">Pagando seu sinal</h2>
      <p className="min-h-5 text-sm font-semibold text-muted">
        {slow ? "A conexão está lenta, mas sigo tentando." : "Não feche esta tela."}
      </p>
      <ul className="mt-1 grid w-full max-w-72 gap-2.5 text-left">
        {STEPS.map((label, i) => (
          <li
            key={label}
            data-s={steps[i]}
            className="booking-step grid grid-cols-[24px_1fr] items-center gap-2.5 text-sm font-semibold"
          >
            <StepIcon />
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResultView({
  result,
  view,
  paidBy,
  contact,
  onPix,
  onRetryCard,
}: {
  result: Result;
  view: PayView;
  paidBy: Method | null;
  contact: (text: string) => string | null;
  onPix: () => void;
  onRetryCard: () => void;
}) {
  if (result.kind === "paid") {
    const talk = contact(`Oi! Paguei o sinal da ${view.service} (${view.when}).`);
    return (
      <div className="grid justify-items-center gap-2 text-center" aria-live="polite">
        {result.live ? (
          <ResultBubble kind="ok" />
        ) : (
          <span className="mb-2 grid size-20 place-items-center rounded-full bg-ok-bg text-ok">
            <Icon name="check" size={40} />
          </span>
        )}
        <h1 className="booking-res text-2xl font-bold">Horário confirmado!</h1>
        <p className="booking-res text-base font-semibold text-muted">Te esperamos, {view.client} 💜</p>
        <dl className="booking-res glass mt-2 grid w-full max-w-sm rounded-2xl px-4 py-2 text-left text-sm">
          <Row k="Serviço" v={view.service} />
          <Row k="Quando" v={view.when} cap />
          <Row
            k="Sinal pago"
            v={`${formatBRL(view.amountCents)}${paidBy ? (paidBy === "pix" ? " · Pix" : " · Cartão") : ""}`}
            ok
          />
          {view.restCents > 0 && <Row k="Fica para o dia" v={formatBRL(view.restCents)} />}
          {view.receipt && (
            <p className="py-2 text-xs font-semibold text-muted">
              {view.receipt.paidLabel}
              {view.receipt.ref ? ` · nº …${view.receipt.ref}` : ""}
            </p>
          )}
        </dl>
        <div className="booking-res mt-2 grid w-full max-w-sm gap-2">
          {view.calendarUrl && (
            <a
              href={view.calendarUrl}
              className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-full px-5 font-bold"
            >
              <Icon name="calendar" size={18} /> Salvar na minha agenda
            </a>
          )}
          {talk && (
            <a
              href={talk}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold"
            >
              <Icon name="chat" size={18} /> Falar com {view.salon}
            </a>
          )}
        </div>
        <p className="booking-res mt-1 text-sm font-semibold text-muted">O recibo vai para o seu WhatsApp.</p>
      </div>
    );
  }
  if (result.kind === "review")
    return (
      <div className="grid justify-items-center gap-2 text-center" aria-live="polite">
        <ResultBubble kind="review" />
        <h1 className="text-2xl font-bold">Pagamento em análise</h1>
        <p className="max-w-[34ch] text-base font-semibold text-muted">
          O Mercado Pago está conferindo. Costuma levar poucos minutos. Quando aprovar, seu horário confirma sozinho e
          avisamos no WhatsApp.
        </p>
        <div className="mt-2 flex items-center gap-3 rounded-2xl border border-dashed border-wait/40 bg-surface px-4 py-3">
          <span className="pay-ping size-2.5 rounded-full bg-wait" aria-hidden="true" />
          <span className="text-sm font-bold">Acompanhando por aqui… pode fechar esta página.</span>
        </div>
      </div>
    );
  return (
    <div className="grid justify-items-center gap-2 text-center" aria-live="assertive">
      <ResultBubble kind="rejected" />
      <h1 className="text-2xl font-bold">Pagamento não aprovado</h1>
      <p className="max-w-[34ch] text-base font-semibold text-muted">
        {REJECT_TEXT[result.reason]} Nada foi cobrado e seu horário segue reservado até {view.expiresLabel}.
      </p>
      <div className="booking-res mt-3 grid w-full max-w-sm gap-2">
        <button type="button" onClick={onPix} className="btn-tint min-h-13 rounded-full px-5 font-bold">
          Pagar com Pix
        </button>
        <button type="button" onClick={onRetryCard} className="btn-glass min-h-12 rounded-full px-5 font-bold">
          Tentar outro cartão
        </button>
      </div>
    </div>
  );
}

function Row({ k, v, ok, cap }: { k: string; v: string; ok?: boolean; cap?: boolean }) {
  return (
    <div className="flex justify-between gap-3 border-b border-dashed border-line py-2">
      <dt className="text-muted">{k}</dt>
      <dd className={`text-right font-bold ${ok ? "text-ok" : ""} ${cap ? "first-letter:uppercase" : ""}`}>{v}</dd>
    </div>
  );
}

function Closed({
  view,
  state,
  contact,
}: {
  view: PayView;
  state: PayState;
  contact: (text: string) => string | null;
}) {
  const expired = state === "expired";
  const talk = contact(
    expired
      ? `Oi! Meu link do sinal da ${view.service} (${view.when}) venceu. Pode mandar outro?`
      : `Oi! Sobre o sinal da ${view.service} (${view.when}).`,
  );
  return (
    <section
      className="glass mx-auto mt-8 grid w-full max-w-md justify-items-center gap-2 rounded-3xl p-6 text-center"
      aria-live="polite"
    >
      <Mascot mood="worried" size={130} />
      <span className="mt-1 rounded-full bg-fail-bg px-3 py-1 text-sm font-bold text-fail">
        {expired ? "Link vencido" : "Link fechado"}
      </span>
      <h1 className="text-2xl font-bold">{expired ? "Este link venceu" : "Este link não vale mais"}</h1>
      <p className="text-base font-semibold text-muted">
        {expired
          ? `O prazo para o sinal da ${view.service} acabou. Peça um link novo a ${view.salon}.`
          : `Fale com ${view.salon} para combinar o sinal.`}
      </p>
      {talk && (
        <a
          href={talk}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-tint mt-3 flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold"
        >
          <Icon name="chat" size={18} /> Falar com {view.salon}
        </a>
      )}
    </section>
  );
}

/** Campos de cartão do Mercado Pago (Brick) com as cores do app: à vista, crédito ou débito. */
function CardBrick({
  view,
  onSubmit,
  onError,
}: {
  view: PayView;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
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
            visual: {
              hideFormTitle: true,
              texts: { formSubmit: `Pagar ${formatBRL(view.amountCents)}` },
              style: {
                theme: "default",
                customVariables: {
                  baseColor: "#6d4aff",
                  borderRadiusMedium: "14px",
                  borderRadiusLarge: "16px",
                  formBackgroundColor: "transparent",
                  fontSizeMedium: "16px",
                },
              },
            },
          },
          callbacks: {
            onReady: () => setReady(true),
            onError: () => onError(ERRORS.PROVIDER),
            onSubmit: (data: any, extra: any) =>
              onSubmit({
                method: "cartao",
                cardToken: data?.token,
                paymentMethodId: data?.payment_method_id,
                paymentType: extra?.paymentTypeId,
                email: data?.payer?.email,
              }),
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
  }, [view.publicKey, view.amountCents, onSubmit, onError]);
  return (
    <div>
      {!ready && (
        <div className="grid gap-3" aria-label="Carregando o cartão" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-2xl bg-soft" />
          ))}
          <div className="h-13 animate-pulse rounded-full bg-soft" />
        </div>
      )}
      <div id="pay-card-brick" />
    </div>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
