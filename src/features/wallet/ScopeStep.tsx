"use client";

import { Dot } from "@/features/team/Dot";
import type { Scope } from "./offer-scope";

/** Profissional ativa do salão, como as telas de Planos precisam dela. */
export type Pro = { id: string; name: string; color: string | null };

/** Dá para continuar: salão todo, ou pelo menos uma profissional marcada. */
export const scopeReady = (value: Scope) => value === null || value.length > 0;

const option =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-line bg-surface px-4 py-3 has-checked:border-primary has-checked:bg-soft";
const box = "size-5 shrink-0 accent-[var(--primary)]";

/**
 * Passo "Para quem?" de pacote e promoção: salão todo (null) ou as profissionais marcadas. Com uma profissional só
 * não há o que escolher e nada aparece.
 */
export function ScopeStep({
  professionals,
  value,
  onChange,
}: {
  professionals: Pro[];
  value: Scope;
  onChange: (value: Scope) => void;
}) {
  if (professionals.length < 2) return null;
  const toggle = (id: string) => {
    const cur = value ?? [];
    onChange(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  };
  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Para quem">
      <label className={option}>
        <input type="radio" name="scope" checked={value === null} onChange={() => onChange(null)} className={box} />
        <span>
          <b className="block">Salão todo</b>
          <span className="block text-sm font-semibold text-muted">Vale com qualquer profissional</span>
        </span>
      </label>
      <label className={option}>
        <input type="radio" name="scope" checked={value !== null} onChange={() => onChange([])} className={box} />
        <span>
          <b className="block">Profissionais escolhidas</b>
          <span className="block text-sm font-semibold text-muted">Vale só com quem você marcar</span>
        </span>
      </label>
      {value !== null ? (
        <ul className="grid gap-2 pl-2">
          {professionals.map((p) => (
            <li key={p.id}>
              <label className={option}>
                <input type="checkbox" checked={value.includes(p.id)} onChange={() => toggle(p.id)} className={box} />
                <Dot name={p.name} color={p.color} size="sm" />
                <span className="min-w-0 break-words font-bold">{p.name}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
