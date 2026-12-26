"use client";

import { Dot } from "@/features/team/Dot";
import { inScope, type Scope } from "./offer-scope";
import type { Pro } from "./ScopeStep";

/** "all", "salon" (salão todo) ou o id de uma profissional. */
export type ScopeFilterValue = string;

/** A oferta aparece no filtro escolhido? Filtrando por profissional, entram as só dela e as que a incluem. */
export function matchesScopeFilter(scope: Scope, value: ScopeFilterValue): boolean {
  if (value === "all") return true;
  if (value === "salon") return scope === null;
  return scope !== null && inScope(scope, value);
}

const chip =
  "escolha inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-bold aria-pressed:border-primary aria-pressed:bg-soft aria-pressed:text-primary-text";

/** Filtro por profissional da lista de Planos (só a dona, com 2 ou mais profissionais). */
export function ScopeFilter({
  professionals,
  value,
  onChange,
}: {
  professionals: Pro[];
  value: ScopeFilterValue;
  onChange: (value: ScopeFilterValue) => void;
}) {
  if (professionals.length < 2) return null;
  const options: { id: string; name: string; color?: string | null }[] = [
    { id: "all", name: "Todas" },
    { id: "salon", name: "Salão todo" },
    ...professionals,
  ];
  return (
    <div role="group" aria-label="Filtrar por profissional" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)} className={chip}>
          {o.color !== undefined ? <Dot name={o.name} color={o.color} size="sm" /> : null}
          {o.name}
        </button>
      ))}
    </div>
  );
}
