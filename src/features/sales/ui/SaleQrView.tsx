"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Conferencia, type Efeito } from "@/components/ui/Conferencia";
import { Icon } from "@/components/ui/Icon";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import {
  cancelSaleAction,
  cancelSaleQrAction,
  confirmPixKeyAction,
  createSaleAction,
  previewSaleAction,
  saleDetailAction,
  saleStatusAction,
  startSaleQrAction,
} from "../actions";
import type { SaleQr } from "../qr";
import { TEXTO, TINTA, VIDRO } from "./Folha";

type Detail = Extract<Awaited<ReturnType<typeof saleDetailAction>>, { ok: true }>["data"];
const EVERY_MS = 5_000;

/**
 * QR de uma venda aguardando: mostra, pergunta a situação a cada 5 s (só com a aba visível) e para quando sai de
 * "aguardando". Cancelar e "Já caiu na conta" passam pelo resumo.
 */
export function SaleQrView({
  saleId,
  onPaid,
  onGone,
  onReplaced,
}: {
  saleId: string;
  onPaid: () => void;
  /** A cobrança foi cancelada aqui */
  onGone: () => void;
  onReplaced: (newSaleId: string) => void;
}) {
  const [qr, setQr] = useState<SaleQr | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [erro, setErro] = useState<ErrorCode | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [asking, setAsking] = useState<"cancel" | "confirm" | null>(null);
  const [busy, setBusy] = useState(false);
  const paid = useRef(onPaid);
  useEffect(() => {
    paid.current = onPaid;
  }, [onPaid]);

  const apply = useCallback((next: SaleQr) => {
    setQr(next);
    if (next.state === "paid") paid.current();
  }, []);

  const ask = useCallback(async () => {
    let res = await orOffline(saleStatusAction(saleId));
    if (res.ok && res.data.auto && res.data.state === "awaiting" && !res.data.svg)
      res = await orOffline(startSaleQrAction(saleId));
    return res;
  }, [saleId]);
  const show = useCallback(
    (res: Awaited<ReturnType<typeof ask>>) => (res.ok ? apply(res.data) : setErro(res.code)),
    [apply],
  );

  // Quem usa passa key={saleId}: outra venda começa do zero
  useEffect(() => {
    void ask().then(show);
    void orOffline(saleDetailAction(saleId)).then((r) => r.ok && setDetail(r.data));
  }, [saleId, ask, show]);

  const waiting = qr?.state === "awaiting" && !!qr.svg;
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const res = await orOffline(saleStatusAction(saleId));
      if (res.ok) apply(res.data);
    }, EVERY_MS);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [waiting, saleId, apply]);

  const left = qr?.expiresAt ? Math.max(0, Math.floor((Date.parse(qr.expiresAt) - now) / 1000)) : null;
  const expired = qr?.state === "expired" || (waiting && left === 0);

  function fim(code: ErrorCode) {
    setBusy(false);
    setAsking(null);
    notify.error(code);
  }

  async function cancel() {
    setBusy(true);
    let caiu = false;
    if (qr?.auto) {
      const res = await orOffline(cancelSaleQrAction(saleId));
      if (!res.ok) return fim(res.code);
      // O Pix caiu antes do cancelamento chegar ao Mercado Pago
      caiu = res.data.result === "paid";
    } else {
      const res = await orOffline(cancelSaleAction(saleId));
      if (!res.ok) return fim(res.code);
    }
    setBusy(false);
    setAsking(null);
    if (caiu) return paid.current();
    notify.success("Cobrança cancelada", "O estoque não mudou.");
    onGone();
  }

  async function confirmKey() {
    setBusy(true);
    const res = await orOffline(confirmPixKeyAction(saleId));
    setBusy(false);
    setAsking(null);
    if (!res.ok) return notify.error(res.code);
    paid.current();
  }

  async function again() {
    if (!detail) return;
    setBusy(true);
    try {
      // A antiga sai do ar antes: se o Pix dela já caiu, é ele que vale
      if (qr?.state === "awaiting") {
        const old = await orOffline(cancelSaleQrAction(saleId));
        if (!old.ok) return notify.error(old.code);
        if (old.data.result === "paid") return paid.current();
      }
      const draft = {
        requestKey: crypto.randomUUID(),
        items: detail.items.map((i) => ({ productId: i.productId, qty: i.qty })),
        discountCents: detail.discountCents,
        clientId: detail.clientId,
        appointmentId: detail.appointmentId,
        chargeService: detail.serviceCents > 0,
        method: detail.method,
        expectedTotalCents: detail.totalCents,
      };
      const preview = await orOffline(previewSaleAction(draft));
      if (!preview.ok) return notify.error(preview.code);
      const res = await orOffline(createSaleAction({ ...draft, expectedTotalCents: preview.data.totalCents }));
      if (!res.ok) return notify.error(res.code);
      onReplaced(res.data.saleId);
    } finally {
      setBusy(false);
    }
  }

  if (erro)
    return (
      <div className="grid gap-3 pb-3">
        <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
          {messageFor(erro)}
        </p>
        <Botao
          type="button"
          onClick={() => {
            setErro(null);
            void ask().then(show);
          }}
          className={TINTA}
        >
          Tentar de novo
        </Botao>
      </div>
    );
  if (!qr || !detail)
    return (
      <LoadingRegion label="Gerando o QR Code">
        <div className="grid justify-items-center gap-3 pb-3">
          <Skeleton className="h-10 w-40 rounded-full" />
          <Skeleton className="size-[262px] rounded-3xl" />
          <Skeleton className="h-12 w-full rounded-full" />
        </div>
      </LoadingRegion>
    );

  const total = formatBRL(detail.totalCents);
  const confirmEffects: Efeito[] = [
    { tom: "wait", texto: "Confira no aplicativo do seu banco. O Bubbly não consegue ver este Pix." },
    {
      tom: "info",
      texto: detail.items.length
        ? `O estoque baixa agora: ${detail.summary}. A venda entra no Financeiro.`
        : "O atendimento fica pago.",
    },
  ];

  return (
    <div className="grid justify-items-center gap-3.5 pb-3 text-center">
      <p className="text-4xl font-bold tabular-nums text-primary-text">{total}</p>
      {expired ? (
        <>
          <p role="status" className="w-full rounded-2xl bg-wait-bg px-4 py-3 text-base font-bold text-wait">
            Este QR Code venceu. Nada foi lançado.
          </p>
          <Botao type="button" disabled={busy} onClick={() => void again()} className={TINTA}>
            {busy ? "Gerando…" : "Gerar outro QR Code"}
          </Botao>
        </>
      ) : qr.state === "awaiting" && qr.svg ? (
        <>
          <div className="rounded-[1.75rem] bg-white p-4 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG gerado aqui, sem rede */}
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(qr.svg)}`}
              alt={`QR Code Pix de ${total}`}
              className="block size-[230px]"
            />
          </div>
          {qr.auto ? (
            <p className="inline-flex items-center gap-2 rounded-full bg-wait-bg px-4 py-2 font-bold tabular-nums text-wait">
              <span className="spin" aria-hidden="true" />
              <span role="status">Aguardando o pagamento</span>
              {left !== null ? (
                <span aria-label="Tempo que falta">
                  · {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
                </span>
              ) : null}
            </p>
          ) : (
            <Botao type="button" onClick={() => setAsking("confirm")} className={TINTA}>
              Já caiu na conta
            </Botao>
          )}
          <Botao
            type="button"
            onClick={() =>
              void navigator.clipboard.writeText(qr.copyPaste!).then(
                () => notify.success("Código copiado"),
                () => notify.error("UNKNOWN"),
              )
            }
            className={VIDRO}
          >
            <Icon name="copy" size={18} />
            Copiar código Pix
          </Botao>
          <p className="text-sm font-semibold text-muted">
            {qr.auto
              ? "Pode fechar esta tela. Você recebe um aviso quando cair."
              : "O Bubbly não vê esse Pix. Pode fechar esta tela: a venda fica aguardando em Produtos."}
          </p>
          <button type="button" className={`${TEXTO} text-fail`} onClick={() => setAsking("cancel")}>
            Cancelar cobrança
          </button>
        </>
      ) : (
        <p role="status" className="w-full rounded-2xl bg-soft px-4 py-3 text-base font-bold">
          {qr.state === "paid"
            ? "Pagamento recebido."
            : qr.state === "review"
              ? "O Pix caiu depois do cancelamento. Confira em Produtos > Vendas."
              : "Esta cobrança foi cancelada."}
        </p>
      )}

      <Conferencia
        nested
        open={asking === "confirm"}
        titulo="O Pix caiu na sua conta?"
        efeitos={confirmEffects}
        confirmar={`Sim, recebi ${total}`}
        ocupado={busy}
        ocupadoLabel="Registrando…"
        onConfirm={() => void confirmKey()}
        onBack={() => setAsking(null)}
      />
      <Conferencia
        nested
        danger
        open={asking === "cancel"}
        titulo="Cancelar esta cobrança?"
        efeitos={[{ tom: "info", texto: "O QR Code deixa de valer. O estoque e o Financeiro não mudam." }]}
        confirmar="Cancelar cobrança"
        ocupado={busy}
        ocupadoLabel="Cancelando…"
        onConfirm={() => void cancel()}
        onBack={() => setAsking(null)}
      />
    </div>
  );
}
