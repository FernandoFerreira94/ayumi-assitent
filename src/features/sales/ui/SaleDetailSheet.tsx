"use client";

import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Conferencia, type Efeito } from "@/components/ui/Conferencia";
import { LoadingRegion, Skeleton } from "@/components/ui/Skeleton";
import { confirmIdentity } from "@/features/native/lock";
import { formatBRL } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { cancelSaleAction, resolveReviewAction, returnSaleStockAction, saleDetailAction } from "../actions";
import { Folha, TEXTO, TINTA } from "./Folha";
import { openSell } from "./open";
import { METHOD, STATUS } from "./SalesTab";

type Detail = Extract<Awaited<ReturnType<typeof saleDetailAction>>, { ok: true }>["data"];
type Pergunta = "cancel" | "delivered" | "returned";

const quando = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** Uma venda: o que saiu, quanto entrou e o que dá para fazer com ela. */
export function SaleDetailSheet({ saleId, onClose }: { saleId: string | null; onClose: () => void }) {
  // A folha que fecha guarda a última venda: sem isso o conteúdo some no meio da animação
  const [shownId, setShownId] = useState(saleId);
  const [d, setD] = useState<Detail | null>(null);
  const [erro, setErro] = useState<ErrorCode | null>(null);
  if (saleId && saleId !== shownId) {
    setShownId(saleId);
    setD(null);
    setErro(null);
  }
  const [ask, setAsk] = useState<Pergunta | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!saleId) return;
    void orOffline(saleDetailAction(saleId)).then((r) => (r.ok ? setD(r.data) : setErro(r.code)));
  }, [saleId]);

  async function run(call: () => Promise<{ ok: true } | { ok: false; code: ErrorCode }>, done: [string, string?]) {
    setBusy(true);
    const res = await call();
    setBusy(false);
    if (!res.ok) return notify.error(res.code);
    notify.success(...done);
    setAsk(null);
    onClose();
  }

  async function confirmar() {
    if (!shownId || !d) return;
    if (ask === "cancel") {
      // Venda paga: no app, pede a biometria antes
      if (d.status === "paid" && !(await confirmIdentity("Cancelar a venda"))) return;
      return run(
        () => orOffline(cancelSaleAction(shownId)),
        ["Venda cancelada", d.items.length ? "O estoque voltou." : undefined],
      );
    }
    const choice = ask!;
    return run(
      () => orOffline(resolveReviewAction(shownId, choice as "delivered" | "returned")),
      [choice === "delivered" ? "Venda registrada" : "Marcada como devolvida"],
    );
  }

  const stock = d?.items.map((i) => `${i.name} (${i.qty})`).join(", ");
  const efeitos: Efeito[] =
    ask === "cancel"
      ? [
          {
            tom: "info",
            texto: `${d?.items.length ? `Volta ao estoque: ${stock}. ` : ""}A venda sai do Financeiro.`,
          },
          { tom: "wait", texto: "O dinheiro não volta sozinho. Devolva ao cliente pela mesma forma que recebeu." },
        ]
      : ask === "delivered"
        ? [
            { tom: "info", texto: d?.items.length ? `Sai do estoque: ${stock}.` : "O atendimento fica pago." },
            { tom: "ok", texto: `${formatBRL(d?.totalCents ?? 0)} entram no Financeiro.` },
          ]
        : [{ tom: "info", texto: "A venda fica como devolvida. O estoque e o Financeiro não mudam." }];

  const linha = "flex min-h-14 items-center justify-between gap-3 rounded-[1.25rem] bg-soft px-4 py-2";
  return (
    <>
      <Folha
        open={saleId !== null}
        onClose={onClose}
        titulo={d?.status === "review" ? "Pagou depois do cancelamento" : "Venda"}
        sub={d ? `${d.client ?? "Venda avulsa"} · ${quando.format(new Date(d.paidAt ?? d.createdAt))}` : "Carregando"}
      >
        {erro ? (
          <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-base font-semibold text-fail">
            {messageFor(erro)}
          </p>
        ) : !d ? (
          <LoadingRegion label="Carregando a venda">
            <div className="grid gap-2 pb-3">
              <Skeleton className="h-14 rounded-[1.25rem]" />
              <Skeleton className="h-14 rounded-[1.25rem]" />
            </div>
          </LoadingRegion>
        ) : (
          <div className="grid gap-2.5 pb-3">
            {d.items.map((i) => (
              <div key={i.productId} className={linha}>
                <b className="min-w-0">
                  {i.qty} × {i.name}
                </b>
                <b className="shrink-0 tabular-nums">{formatBRL(i.qty * i.unitCents)}</b>
              </div>
            ))}
            {d.serviceCents ? (
              <div className={linha}>
                <b className="min-w-0">{d.service ?? "Atendimento"}</b>
                <b className="shrink-0 tabular-nums">{formatBRL(d.serviceCents)}</b>
              </div>
            ) : null}
            <dl className="grid gap-1 px-1 text-sm font-semibold">
              {(
                [
                  ["Situação", STATUS[d.status].nome],
                  ["Forma", METHOD[d.method].nome],
                  d.discountCents ? ["Desconto", `− ${formatBRL(d.discountCents)}`] : null,
                  ["Total", formatBRL(d.totalCents)],
                  d.profitCents !== null && d.status === "paid" && d.items.length
                    ? ["Lucro nos produtos", formatBRL(d.profitCents)]
                    : null,
                  d.seller ? ["Vendido por", d.seller] : null,
                ].filter((x): x is string[] => !!x) as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-right tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {d.status === "review" ? (
              <>
                <p className="rounded-2xl bg-wait-bg px-4 py-3 text-base font-semibold text-wait">
                  {formatBRL(d.totalCents)} caíram no Mercado Pago, mas esta cobrança já tinha sido cancelada. Nada foi
                  lançado.
                </p>
                <Botao type="button" onClick={() => setAsk("delivered")} className={TINTA}>
                  Entreguei, valer a venda
                </Botao>
                <button type="button" className={TEXTO} onClick={() => setAsk("returned")}>
                  Já devolvi o dinheiro
                </button>
              </>
            ) : d.status === "awaiting" && (d.method === "qr_mp" || d.method === "pix_key") ? (
              <Botao
                type="button"
                onClick={() => {
                  onClose();
                  openSell({ saleId: shownId! });
                }}
                className={TINTA}
              >
                Mostrar QR Code
              </Botao>
            ) : d.status === "paid" ? (
              <button type="button" className={`${TEXTO} text-fail`} onClick={() => setAsk("cancel")}>
                Cancelar venda
              </button>
            ) : d.status === "refunded" && d.items.length && !d.stockReturned && d.paidAt ? (
              <Botao
                type="button"
                disabled={busy}
                onClick={() => void run(() => orOffline(returnSaleStockAction(shownId!)), ["O estoque voltou"])}
                className={TINTA}
              >
                O produto voltou
              </Botao>
            ) : null}
          </div>
        )}
      </Folha>
      <Conferencia
        open={!!ask}
        danger={ask === "cancel"}
        titulo={
          ask === "cancel" ? "Cancelar esta venda?" : ask === "delivered" ? "Valer esta venda?" : "Marcar como devolvida?"
        }
        linhas={
          d
            ? [
                { label: "Venda", value: d.summary },
                { label: "Valor", value: formatBRL(d.totalCents) },
              ]
            : []
        }
        efeitos={efeitos}
        confirmar={ask === "cancel" ? "Cancelar venda" : ask === "delivered" ? "Entreguei, valer" : "Já devolvi"}
        ocupado={busy}
        ocupadoLabel="Salvando…"
        onConfirm={() => void confirmar()}
        onBack={() => setAsk(null)}
      />
    </>
  );
}
