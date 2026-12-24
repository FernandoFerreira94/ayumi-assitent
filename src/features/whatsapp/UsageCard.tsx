"use client";

import Link from "next/link";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { WA_UNITS } from "@/features/billing/wa-balance";
import { useNativeShell } from "@/features/install/useNativeShell";
import { PAUSED_TEXT } from "./usage-text";
import type { UsageView } from "./usage-view";

const count = (n: number) => n.toLocaleString("pt-BR");
const monthName = (month: string) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
const dayMonth = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

// O número diz o mesmo que a cor: ela nunca é o único sinal
const TONE = {
  ok: { number: "text-fg", bar: "bg-primary" },
  warn: { number: "text-wait", bar: "bg-wait" },
  stop: { number: "text-fail", bar: "bg-fail" },
} as const;

function Used({ view }: { view: UsageView }) {
  const tone = TONE[view.level];
  const now = Math.min(view.used, view.limit);
  const width = view.limit > 0 ? (now / view.limit) * 100 : 100;
  return (
    <>
      <p className="text-muted">
        <b className={`text-4xl tabular-nums ${tone.number}`}>{count(view.used)}</b> de {count(view.limit)} usadas
      </p>
      <div
        role="progressbar"
        aria-label="Mensagens usadas"
        aria-valuemin={0}
        aria-valuemax={view.limit}
        aria-valuenow={now}
        className="h-2.5 overflow-hidden rounded-full bg-soft"
      >
        <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${width}%` }} />
      </div>
      {view.packCount > 0 && view.packLastDay ? (
        <p className="flex gap-2 text-sm font-semibold text-muted">
          <Icon name="ticket" size={18} className="mt-0.5 flex-none text-primary-text" />
          {view.packCount === 1
            ? `Inclui ${count(view.packLimit)} do pacote, que vale até ${dayMonth(view.packLastDay)}.`
            : `Inclui ${count(view.packLimit)} de pacotes. O primeiro vence em ${dayMonth(view.packLastDay)}.`}
        </p>
      ) : null}
    </>
  );
}

/**
 * Saldo de mensagens do mês em Ajustes > WhatsApp. O botão de comprar só aparece com `onBuy`, que abre a compra:
 * sem quem atenda o toque, não há botão.
 */
export function UsageCard({ view, paysPlan, onBuy }: { view: UsageView; paysPlan: boolean; onBuy?: () => void }) {
  const native = useNativeShell();
  return (
    <div className="glass grid gap-3 rounded-[1.75rem] px-5 py-4">
      <TileTitle icon="chat" tint="lavender">
        Mensagens de {monthName(view.month)}
      </TileTitle>
      {view.paused ? (
        <>
          <p className="font-bold">{PAUSED_TEXT[view.paused]}</p>
          {paysPlan && !native ? (
            <Link href="/ajustes/plano" className="flex min-h-11 items-center justify-center font-bold text-primary-text">
              Ver plano
            </Link>
          ) : null}
        </>
      ) : (
        <Used view={view} />
      )}
      <p className="text-muted">
        Lembrete, confirmação e resposta gastam {WA_UNITS.notice}.
        <span className="block">Divulgação e parabéns automático gastam {WA_UNITS.marketing}.</span>
      </p>
      {onBuy && view.canBuy && !native ? (
        <button
          type="button"
          onClick={onBuy}
          className={`min-h-13 rounded-full px-5 font-bold ${view.level === "ok" ? "btn-glass" : "btn-tint"}`}
        >
          Comprar mensagens
        </button>
      ) : null}
    </div>
  );
}
