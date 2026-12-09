"use client";

import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { formatBRL, todayStr } from "@/lib/dates";
import type { ActionResult } from "@/lib/errors";
import {
  cancelPackageSaleAction,
  resendPackageLinkAction,
  sendPackageLinkNowAction,
  setPackageLinkAtAction,
} from "../actions";
import { LinkWhenPicker, linkMoment, type LinkWhen } from "./package-link-when";

export type PackagePayInfo = {
  id: string;
  payState: "scheduled" | "awaiting" | "paid" | "cancelled";
  awaitingCents: number | null;
  /** Quando o link sai (agendado); ISO ou Date */
  linkAt: string | Date | null;
  priceCents: number;
  left: number;
  sessionsTotal: number;
  /** AAAA-MM-DD */
  expiresOn: string | null;
};

const pill = "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold";
const btnTint =
  "btn-tint inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold disabled:opacity-60";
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
  onChanged,
}: {
  pkg: PackagePayInfo;
  clientFirstName: string;
  onChanged: () => void;
}) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [when, setWhen] = useState<LinkWhen | null>(null);

  if (pkg.payState === "cancelled") return null;

  const charge = formatBRL(pkg.awaitingCents ?? pkg.priceCents);

  function run(call: () => Promise<ActionResult<unknown>>, done: string, retry?: () => void) {
    start(async () => {
      const r = await call().catch(() => null);
      if (!r?.ok) {
        notify.error(r ? r.code : "NETWORK", retry);
        return;
      }
      setEditing(false);
      setConfirming(false);
      notify.success(done);
      onChanged();
    });
  }

  if (pkg.payState === "paid") {
    return (
      <div className="grid gap-1">
        <span className={`${pill} justify-self-start bg-ok-bg text-ok`}>Ativo</span>
        <p className="text-xs font-semibold text-muted">
          {formatBRL(pkg.priceCents)} pago · {pkg.left} de {pkg.sessionsTotal} sessões · {expiryText(pkg.expiresOn)}
        </p>
      </div>
    );
  }

  const scheduled = pkg.payState === "scheduled";
  const at = scheduled && pkg.linkAt ? linkMoment(new Date(pkg.linkAt)) : null;
  const sendNow = () => run(() => sendPackageLinkNowAction(pkg.id), `Link enviado para ${clientFirstName}`, sendNow);
  const resend = () => run(() => resendPackageLinkAction(pkg.id), `Link reenviado para ${clientFirstName}`, resend);

  return (
    <div className="grid gap-2" aria-busy={pending}>
      <div className="grid gap-1">
        <span className={`${pill} justify-self-start bg-wait-bg text-wait`}>
          {scheduled ? "🕘 Link agendado" : "Aguardando pagamento"}
        </span>
        <p className="text-xs font-semibold text-muted">
          {scheduled && at
            ? `${charge} · sai ${at.day} às ${at.time} pelo WhatsApp`
            : `${charge} · sessões liberam quando ela pagar`}
        </p>
      </div>
      {editing ? (
        <div className="grid gap-2">
          <LinkWhenPicker value={when} onChange={setWhen} />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={pending} onClick={() => setEditing(false)} className={btnGlass}>
              Voltar
            </button>
            <button
              type="button"
              disabled={pending || !when}
              onClick={() =>
                when && run(() => setPackageLinkAtAction(pkg.id, when.date, when.time), "Novo horário para o link")
              }
              className={btnTint}
            >
              {pending ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </div>
      ) : confirming ? (
        <div className="grid gap-2 rounded-2xl bg-fail-bg px-3 py-3 text-fail" role="alert">
          <p className="text-sm font-bold">Cancelar essa venda? O link deixa de valer.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={btnGlass}>
              Voltar
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => cancelPackageSaleAction(pkg.id), "Venda cancelada")}
              className={btnTint}
            >
              {pending ? "Cancelando…" : "Sim, cancelar"}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {scheduled ? (
            <>
              <button type="button" disabled={pending} onClick={sendNow} className={btnTint}>
                Enviar agora
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setWhen(null);
                  setEditing(true);
                }}
                className={btnGlass}
              >
                Mudar horário
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirming(true)} className={btnGlass}>
                Cancelar
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={pending} onClick={resend} className={btnTint}>
                Reenviar link
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirming(true)} className={btnGlass}>
                Cancelar venda
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
