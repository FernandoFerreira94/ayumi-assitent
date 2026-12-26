"use client";

import { useState } from "react";
import { Dot } from "@/features/team/Dot";
import { formatBRL } from "@/lib/dates";
import { maskMoney, parseMoney } from "@/lib/money";
import type { ProLite, ServiceLink } from "./by-professional";
import { formatDuration } from "./catalog";
import { Aba, Abas } from "@/components/ui/Abas";

/** `price` vazio e `durationMin` null = igual ao serviço. */
type Own = { price: string; durationMin: number | null };
export type WhoDoes = { all: boolean; checked: string[]; own: Record<string, Own> };

const eligible = (pros: ProLite[]) => pros.filter((p) => p.active && p.bond !== "rent");
const hasOwn = (o?: Own) => !!o && (o.price !== "" || o.durationMin !== null);

export function initialWho(
  pros: ProLite[],
  links: ServiceLink[],
  service?: { id: string; assignAll?: boolean },
): WhoDoes {
  const all = service?.assignAll ?? true;
  const mine = links.filter((l) => l.serviceId === service?.id);
  const own = Object.fromEntries(
    mine.map((l) => [
      l.professionalId,
      { price: l.priceCents === null ? "" : maskMoney(String(l.priceCents)) || "0", durationMin: l.durationMin },
    ]),
  );
  const checked = eligible(pros)
    .filter((p) => all || mine.some((l) => l.professionalId === p.id))
    .map((p) => p.id);
  return { all, checked, own };
}

/** O que vai no campo `assign`: com "Todas", só quem tem preço ou tempo próprio. */
export function assignValue(who: WhoDoes, pros: ProLite[]): string {
  const list = eligible(pros).filter((p) => (who.all ? hasOwn(who.own[p.id]) : who.checked.includes(p.id)));
  return JSON.stringify({
    all: who.all,
    pros: list.map((p) => ({
      id: p.id,
      priceCents: who.own[p.id]?.price ? parseMoney(who.own[p.id].price) : null,
      durationMin: who.own[p.id]?.durationMin ?? null,
    })),
  });
}

// `maskMoney` apaga o zero; aqui "0" é cortesia e precisa ficar no campo.
const maskOwnPrice = (v: string) => {
  const digits = v.replace(/\D/g, "");
  return digits && Number(digits) === 0 ? "0" : maskMoney(v);
};

const field =
  "min-h-12 w-full rounded-2xl border-[1.5px] border-line bg-surface px-3.5 text-base font-semibold text-fg outline-none focus:border-primary";
const segment = "min-h-11 rounded-full text-sm font-bold aria-pressed:bg-primary aria-pressed:text-on-primary";

export function WhoDoesSection({
  pros,
  base,
  value,
  error,
  onChange,
}: {
  /** Todas as profissionais do salão */
  pros: ProLite[];
  base: { priceCents: number; durationMin: number };
  value: WhoDoes;
  error?: string | null;
  onChange: (v: WhoDoes) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const team = pros.filter((p) => p.active);
  // Com "Todas" a lista só aparece se alguém tem valor próprio: nada fica escondido.
  const showList = !value.all || team.some((p) => p.bond !== "rent" && hasOwn(value.own[p.id]));
  const setOwn = (id: string, patch: Partial<Own>) =>
    onChange({ ...value, own: { ...value.own, [id]: { ...(value.own[id] ?? { price: "", durationMin: null }), ...patch } } });
  const toggle = (id: string) =>
    onChange({
      ...value,
      checked: value.checked.includes(id) ? value.checked.filter((x) => x !== id) : [...value.checked, id],
    });

  return (
    <div className="grid gap-2">
      <span id="svc-who" className="text-xs font-bold uppercase tracking-wide text-muted">
        Quem faz
      </span>
      <Abas
        papel="group"
        labelledBy="svc-who"
        value={String(value.all)}
        antes="grid grid-cols-2 gap-1 rounded-full border border-line bg-surface p-1"
        className="grid grid-cols-2"
      >
        <Aba
          on={value.all}
          aria-pressed={value.all}
          onClick={() => onChange({ ...value, all: true })}
          antes={segment}
          className="text-sm"
        >
          Todas
        </Aba>
        <Aba
          on={!value.all}
          aria-pressed={!value.all}
          onClick={() => onChange({ ...value, all: false })}
          antes={segment}
          className="text-sm"
        >
          Escolher
        </Aba>
      </Abas>
      {showList ? (
        <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
          {team.map((p) => {
            const rent = p.bond === "rent";
            const on = !rent && (value.all || value.checked.includes(p.id));
            const own = value.own[p.id];
            const price = own?.price ? (parseMoney(own.price) ?? base.priceCents) : base.priceCents;
            return (
              <li key={p.id} className="grid gap-2 border-t border-line px-3 py-2 first:border-t-0">
                <div className="flex min-h-11 items-center gap-2.5">
                  <input
                    type="checkbox"
                    aria-label={p.name}
                    checked={on}
                    disabled={rent || value.all}
                    onChange={() => toggle(p.id)}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <Dot name={p.name} color={p.color} size="sm" />
                  <span className={`min-w-0 flex-1 text-sm font-bold ${rent ? "text-muted" : ""}`}>
                    {p.name}
                    <small className="block text-xs font-semibold text-muted">
                      {rent
                        ? "Aluga o espaço: tem serviços próprios"
                        : `${formatBRL(price)} · ${formatDuration(own?.durationMin ?? base.durationMin)} · ${hasOwn(own) ? "só dela" : "do serviço"}`}
                    </small>
                  </span>
                  {on ? (
                    <button
                      type="button"
                      aria-label={`Ajustar ${p.name}`}
                      aria-expanded={open === p.id}
                      onClick={() => setOpen(open === p.id ? null : p.id)}
                      className="min-h-11 rounded-full bg-soft px-3 text-xs font-bold text-primary-text"
                    >
                      Ajustar
                    </button>
                  ) : null}
                </div>
                {on && open === p.id ? (
                  <div className="grid grid-cols-2 gap-2 pb-1">
                    <label className="grid gap-1 text-xs font-bold text-muted">
                      Preço dela
                      <input
                        inputMode="numeric"
                        placeholder={maskMoney(String(base.priceCents)) || "0"}
                        value={own?.price ?? ""}
                        onChange={(e) => setOwn(p.id, { price: maskOwnPrice(e.target.value) })}
                        className={field}
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-bold text-muted">
                      Tempo dela
                      <select
                        value={own?.durationMin ?? ""}
                        onChange={(e) => setOwn(p.id, { durationMin: e.target.value ? Number(e.target.value) : null })}
                        className={field}
                      >
                        <option value="">{formatDuration(base.durationMin)} (do serviço)</option>
                        {Array.from({ length: 32 }, (_, i) => (i + 1) * 15).map((m) => (
                          <option key={m} value={m}>
                            {formatDuration(m)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="col-span-2 text-xs font-semibold text-muted">Vazio = igual ao serviço</p>
                    {hasOwn(own) ? (
                      <button
                        type="button"
                        onClick={() => setOwn(p.id, { price: "", durationMin: null })}
                        className="col-span-2 min-h-11 rounded-full text-xs font-bold text-primary-text"
                      >
                        Voltar ao do serviço
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs font-semibold text-fail">
          {error}
        </span>
      ) : null}
    </div>
  );
}
