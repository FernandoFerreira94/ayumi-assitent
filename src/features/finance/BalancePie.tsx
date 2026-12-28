"use client";

import { useId, useState } from "react";
import { formatBRL } from "@/lib/dates";
import { balancePie } from "./balance-pie";
import { EXPENSE, INCOME } from "./chart-colors";

const R = 58;
const C = 2 * Math.PI * R;
const GAP = 2.5;

type Part = "left" | "spent";

/** Pizza (anel) do cartão "Saldo do mês": quanto dos ganhos sobrou e quanto virou despesa. */
export function BalancePie({ receivedCents, spentCents }: { receivedCents: number; spentCents: number }) {
  const [picked, setPicked] = useState<Part | null>(null);
  const maskId = useId();
  const pie = balancePie(receivedCents, spentCents);
  const split = pie.state === "split";
  const selected = split ? picked : null;
  const toggle = (part: Part) => setPicked((p) => (p === part ? null : part));
  // Medida pela proporção real, não pela porcentagem arredondada
  const spentShare = pie.state === "over" ? 1 : split ? spentCents / receivedCents : 0;
  const gap = spentShare > 0 && spentShare < 1 ? GAP : 0;
  const slices = [
    {
      part: "left" as const,
      label: "Sobrou",
      cents: pie.leftCents,
      color: INCOME,
      share: split ? 1 - spentShare : 0,
      start: 0,
    },
    {
      part: "spent" as const,
      label: "Despesas",
      cents: spentCents,
      color: EXPENSE,
      share: spentShare,
      start: 1 - spentShare,
    },
  ];
  const center =
    pie.state === "empty"
      ? { big: "Sem movimento", small: "" }
      : pie.state === "over"
        ? { big: "Passou", small: "" }
        : selected === "spent"
          ? { big: `${pie.spentPct}%`, small: "despesas" }
          : { big: `${pie.leftPct}%`, small: "sobrou" };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center justify-center gap-4">
        <div className="relative size-[148px] shrink-0">
          <svg
            viewBox="0 0 148 148"
            className="size-full -rotate-90"
            role="img"
            aria-label={`Divisão dos ganhos: ${formatBRL(pie.leftCents)} sobrou, ${formatBRL(spentCents)} em despesas`}
          >
            {pie.state === "empty" ? (
              <circle cx="74" cy="74" r={R} fill="none" stroke="var(--soft)" strokeWidth="22" />
            ) : null}
            {/* Máscara que se desenha do topo no sentido do relógio; parada, mostra o anel inteiro */}
            {pie.state !== "empty" ? (
              <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="148" height="148">
                <circle
                  cx="74"
                  cy="74"
                  r={R}
                  fill="none"
                  stroke="#fff"
                  strokeWidth="24"
                  strokeDasharray={`${C} ${C}`}
                  className="pie-draw"
                />
              </mask>
            ) : null}
            <g mask={pie.state !== "empty" ? `url(#${maskId})` : undefined}>
              {slices.map((s) =>
                s.share > 0 ? (
                  <circle
                    key={s.part}
                    cx="74"
                    cy="74"
                    r={R}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="22"
                    strokeDasharray={`${Math.max(1, s.share * C - gap)} ${C}`}
                    strokeDashoffset={-s.start * C}
                    opacity={selected && selected !== s.part ? 0.35 : 1}
                    onClick={split ? () => toggle(s.part) : undefined}
                    className={`transition-opacity motion-reduce:transition-none ${split ? "cursor-pointer" : ""}`}
                  />
                ) : null,
              )}
            </g>
          </svg>
          {/* HTML por cima do SVG: "Sem movimento" quebra em duas linhas sozinho */}
          <p
            aria-live="polite"
            className="pointer-events-none absolute inset-0 grid place-content-center px-8 text-center leading-tight"
          >
            <span className={`font-bold ${split ? "text-2xl tabular-nums" : "text-base"}`}>{center.big}</span>
            {center.small ? <span className="text-xs font-bold text-muted">{center.small}</span> : null}
          </p>
        </div>
        <ul className="grid min-w-32 flex-1 gap-2">
          {slices.map((s) => {
            const content = (
              <>
                <span className="flex items-center gap-1.5 text-xs font-bold text-muted">
                  <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="block font-bold tabular-nums">{formatBRL(s.cents)}</span>
              </>
            );
            return (
              <li key={s.part}>
                {split ? (
                  <button
                    type="button"
                    aria-pressed={selected === s.part}
                    onClick={() => toggle(s.part)}
                    className="block min-h-11 w-full rounded-xl text-left"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="min-h-11">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {pie.state === "over" ? (
        <p className="text-sm font-semibold text-fail">
          As despesas passaram dos ganhos em {formatBRL(pie.overCents)}.
        </p>
      ) : null}
    </div>
  );
}
