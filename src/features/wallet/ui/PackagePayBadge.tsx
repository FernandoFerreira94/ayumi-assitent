"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { formatBRL, todayStr } from "@/lib/dates";
import type { ActionResult } from "@/lib/errors";
import { confirmIdentity } from "@/features/native/lock";
import {
  cancelPackageSaleAction,
  packageBalanceAction,
  resendPackageLinkAction,
  sendPackageLinkNowAction,
  setPackageLinkAtAction,
} from "../actions";
import { LinkWhenPicker, linkMoment, type LinkWhen } from "./package-link-when";
import { METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "@/features/appointments/payment";
import { chip } from "@/features/appointments/booking-ui";
import { PayoutChip, usePayout } from "@/features/payments/ui/PayoutChip";

export type PackagePayInfo = {
  id: string;
  payState: "scheduled" | "awaiting" | "paid" | "cancelled";
  awaitingCents: number | null;
  /** Quando o link sai (agendado); ISO ou Date */
  linkAt: string | Date | null;
  /** Aguardando e o link venceu (48 h) sem outro aberto: o selo diz "Link vencido" */
  linkExpired?: boolean;
  priceCents: number;
  /** O que entrou de fato pelo pacote; sem o campo usa o preço */
  paidCents?: number;
  left: number;
  sessionsTotal: number;
  /** AAAA-MM-DD */
  expiresOn: string | null;
  /** Venda com sinal: restante a receber (nulo ou 0 = sem restante) */
  balanceCents?: number | null;
  /** Quando o link do restante sai (agendado) */
  balanceLinkAt?: string | Date | null;
  /** O link do restante venceu sem outro aberto */
  balanceLinkExpired?: boolean;
};

const pill = "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold";
const btnTint =
  "btn-tint inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold disabled:opacity-60";
const btnDanger =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-fail px-4 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring disabled:opacity-60";
const btnGlass =
  "btn-glass inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold disabled:opacity-60";

/** "vence em 90 dias": quanto falta para o pacote vencer (dias corridos). */
function expiryText(expiresOn: string | null): string {
  if (!expiresOn) return "sem validade";
  const n = Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${todayStr()}T00:00:00Z`)) / 86_400_000);
  if (n < 0) return "venceu";
  if (n === 0) return "vence hoje";
  return n === 1 ? "vence em 1 dia" : `vence em ${n} dias`;
}

/**
 * Selo de pagamento do pacote na carteira: pago ("Ativo"), link agendado ou aguardando pagamento, com as ações de
 * cada fase. Cancelado não aparece (a lista já o oculta).
 */
export function PackagePayBadge({
  pkg,
  clientFirstName,
  clientHasPhone = false,
  onChanged,
  canCancel = true,
}: {
  pkg: PackagePayInfo;
  clientFirstName: string;
  /** O link do restante vai pelo WhatsApp: sem telefone o botão não aparece */
  clientHasPhone?: boolean;
  onChanged: () => void;
  /** Cancelar a venda é só da dona */
  canCancel?: boolean;
}) {
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"idle" | "edit" | "cancel" | "received">("idle");
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const due = pkg.payState === "paid" && (pkg.balanceCents ?? 0) > 0 ? (pkg.balanceCents ?? 0) : 0;
  // Só pede a busca da forma de receber quando há restante (o chip do pacote já a pede nos outros estados)
  const payout = usePayout(due === 0);
  const [when, setWhen] = useState<LinkWhen | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Botão que abriu o bloco: o foco volta para ele ao fechar (o botão sai da árvore enquanto o bloco está aberto)
  const opener = useRef<string | null>(null);
  const editing = mode === "edit";
  const confirming = mode === "cancel";
  const receiving = mode === "received";

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (mode !== "idle") el.querySelector<HTMLElement>("[data-block] button")?.focus();
    else if (opener.current) el.querySelector<HTMLElement>(`[data-act="${opener.current}"]`)?.focus();
    opener.current = null;
  }, [mode]);

  const open = (m: "edit" | "cancel" | "received") => {
    opener.current = m;
    setMode(m);
  };
  const back = () => {
    opener.current = mode;
    setMode("idle");
  };

  if (pkg.payState === "cancelled") return null;

  const charge = formatBRL(pkg.awaitingCents ?? pkg.priceCents);

  function run(call: () => Promise<ActionResult<unknown>>, done: string, retry?: () => void) {
    start(async () => {
      const r = await call().catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK", retry);
        return;
      }
      setMode("idle");
      notify.success(done);
      onChanged();
    });
  }

  if (pkg.payState === "paid") {
    const paidLine = (
      <div className="grid gap-1">
        <span className={`${pill} justify-self-start bg-ok-bg text-ok`}>Ativo</span>
        <p className="text-xs font-semibold text-muted">
          {formatBRL(pkg.paidCents ?? pkg.priceCents)} pago · {pkg.left} de {pkg.sessionsTotal} sessões · {expiryText(pkg.expiresOn)}
        </p>
      </div>
    );
    if (!due) return paidLine;
    // `balance_link_at` é limpo quando o link sai: se está preenchido, o link ainda vai sair
    const at = pkg.balanceLinkAt ? linkMoment(new Date(pkg.balanceLinkAt)) : null;
    const canSend = payout?.kind === "mercadopago" && clientHasPhone;
    const send = () =>
      run(
        () => packageBalanceAction({ id: pkg.id, op: "send" }),
        `Link do restante enviado para ${clientFirstName}`,
        send,
      );
    const received = () =>
      method &&
      run(() => packageBalanceAction({ id: pkg.id, op: "received", method }), "Restante recebido", received);
    return (
      <div ref={root} className="grid gap-2" aria-busy={pending}>
        {paidLine}
        <div className="grid gap-0.5">
          <p className="text-sm font-bold text-wait">{formatBRL(due)} a receber</p>
          {pkg.balanceLinkExpired ? (
            <p className="text-xs font-semibold text-muted">Link do restante vencido</p>
          ) : at ? (
            <p className="text-xs font-semibold text-muted">
              Link do restante sai {at.day} às {at.time} pelo WhatsApp
            </p>
          ) : null}
        </div>
        {receiving ? (
          <div
            data-block
            role="group"
            aria-label="Confirmar restante recebido"
            className="grid gap-2 rounded-2xl bg-soft px-3 py-3"
          >
            <p className="text-sm font-bold">Como {clientFirstName} pagou {formatBRL(due)}?</p>
            <div className="flex gap-2" role="group" aria-label="Forma de pagamento">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  disabled={pending}
                  onClick={() => setMethod(m)}
                  className={`${chip} flex-1`}
                >
                  {METHOD_LABEL[m]}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Botao type="button" disabled={pending} onClick={back} className={btnGlass}>
                Voltar
              </Botao>
              <Botao data-ajuda="confirmar-recebido" type="button" disabled={pending || !method} onClick={received} className={btnTint}>
                {pending ? "Salvando…" : "Confirmar"}
              </Botao>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <PayoutChip payout={payout} className="basis-full" />
            {canSend ? (
              <Botao type="button" disabled={pending} onClick={send} className={btnTint}>
                {pending ? "Enviando…" : "Mandar link do restante"}
              </Botao>
            ) : null}
            <Botao
              type="button"
              disabled={pending}
              data-act="received"
              onClick={() => {
                setMethod(null);
                open("received");
              }}
              className={btnGlass}
            >
              Restante recebido
            </Botao>
          </div>
        )}
      </div>
    );
  }

  const scheduled = pkg.payState === "scheduled";
  const at = scheduled && pkg.linkAt ? linkMoment(new Date(pkg.linkAt)) : null;
  const sendNow = () => run(() => sendPackageLinkNowAction(pkg.id), `Link enviado para ${clientFirstName}`, sendNow);
  const resend = () => run(() => resendPackageLinkAction(pkg.id), `Link reenviado para ${clientFirstName}`, resend);

  return (
    <div ref={root} className="grid gap-2" aria-busy={pending}>
      <div className="grid gap-1">
        <span className={`${pill} justify-self-start bg-wait-bg text-wait`}>
          {scheduled ? "🕘 Link agendado" : pkg.linkExpired ? "Link vencido" : "Aguardando pagamento"}
        </span>
        <p className="text-xs font-semibold text-muted">
          {scheduled && at
            ? `${charge} · sai ${at.day} às ${at.time} pelo WhatsApp`
            : pkg.linkExpired
              ? `${charge} · o link venceu sem pagamento. Reenvie ou cancele a venda`
              : `${charge} · sessões liberam quando ela pagar`}
        </p>
      </div>
      {editing ? (
        <div data-block className="grid gap-2">
          <LinkWhenPicker value={when} onChange={setWhen} />
          <div className="grid grid-cols-2 gap-2">
            <Botao type="button" disabled={pending} onClick={back} className={btnGlass}>
              Voltar
            </Botao>
            <Botao
              type="button"
              disabled={pending || !when}
              onClick={() =>
                when && run(() => setPackageLinkAtAction(pkg.id, when.date, when.time), "Novo horário para o link")
              }
              className={btnTint}
            >
              {pending ? "Salvando…" : "Salvar"}
            </Botao>
          </div>
        </div>
      ) : confirming ? (
        <div
          data-block
          role="group"
          aria-label="Confirmar cancelamento da venda"
          className="grid gap-2 rounded-2xl bg-fail-bg px-3 py-3 text-fail"
        >
          <p className="text-sm font-bold">
            {scheduled
              ? "Cancelar essa venda? O link agendado não será enviado."
              : "Cancelar essa venda? O link já enviado deixa de valer."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Botao type="button" disabled={pending} onClick={back} className={btnGlass}>
              Voltar
            </Botao>
            <button
              type="button"
              disabled={pending}
              onClick={async () => {
                if (!(await confirmIdentity("Cancelar a venda"))) return;
                run(() => cancelPackageSaleAction(pkg.id), "Venda cancelada");
              }}
              className={btnDanger}
            >
              {pending ? "Cancelando…" : "Sim, cancelar"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <PayoutChip className="basis-full" />
          {scheduled ? (
            <>
              <Botao type="button" disabled={pending} onClick={sendNow} className={btnTint}>
                Enviar agora
              </Botao>
              <Botao
                type="button"
                disabled={pending}
                data-act="edit"
                onClick={() => {
                  // Abre com o horário atual marcado
                  if (pkg.linkAt) {
                    const at = new Date(pkg.linkAt);
                    setWhen({ date: todayStr(at), time: linkMoment(at).time });
                  } else setWhen(null);
                  open("edit");
                }}
                className={btnGlass}
              >
                Mudar horário
              </Botao>
              {canCancel ? (
                <Botao type="button" disabled={pending} data-act="cancel" onClick={() => open("cancel")} className={btnGlass}>
                  Cancelar
                </Botao>
              ) : null}
            </>
          ) : (
            <>
              <Botao type="button" disabled={pending} onClick={resend} className={btnTint}>
                Reenviar link
              </Botao>
              {canCancel ? (
                <Botao type="button" disabled={pending} data-act="cancel" onClick={() => open("cancel")} className={btnGlass}>
                  Cancelar venda
                </Botao>
              ) : null}
            </>
          )}
        </div>
      )}
    </div>
  );
}
