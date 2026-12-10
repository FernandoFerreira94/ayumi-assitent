"use client";

import { useEffect, useRef, useState, useTransition } from "react";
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
import { PayoutChip } from "@/features/payments/ui/PayoutChip";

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
  onChanged,
}: {
  pkg: PackagePayInfo;
  clientFirstName: string;
  onChanged: () => void;
}) {
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"idle" | "edit" | "cancel">("idle");
  const [when, setWhen] = useState<LinkWhen | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Botão que abriu o bloco: o foco volta para ele ao fechar (o botão sai da árvore enquanto o bloco está aberto)
  const opener = useRef<string | null>(null);
  const editing = mode === "edit";
  const confirming = mode === "cancel";

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (mode !== "idle") el.querySelector<HTMLElement>("[data-block] button")?.focus();
    else if (opener.current) el.querySelector<HTMLElement>(`[data-act="${opener.current}"]`)?.focus();
    opener.current = null;
  }, [mode]);

  const open = (m: "edit" | "cancel") => {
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
    return (
      <div className="grid gap-1">
        <span className={`${pill} justify-self-start bg-ok-bg text-ok`}>Ativo</span>
        <p className="text-xs font-semibold text-muted">
          {formatBRL(pkg.paidCents ?? pkg.priceCents)} pago · {pkg.left} de {pkg.sessionsTotal} sessões · {expiryText(pkg.expiresOn)}
        </p>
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
            <button type="button" disabled={pending} onClick={back} className={btnGlass}>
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
            <button type="button" disabled={pending} onClick={back} className={btnGlass}>
              Voltar
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => cancelPackageSaleAction(pkg.id), "Venda cancelada")}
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
              <button type="button" disabled={pending} onClick={sendNow} className={btnTint}>
                Enviar agora
              </button>
              <button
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
              </button>
              <button type="button" disabled={pending} data-act="cancel" onClick={() => open("cancel")} className={btnGlass}>
                Cancelar
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={pending} onClick={resend} className={btnTint}>
                Reenviar link
              </button>
              <button type="button" disabled={pending} data-act="cancel" onClick={() => open("cancel")} className={btnGlass}>
                Cancelar venda
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
