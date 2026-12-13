import type { Bond } from "@/features/team/terms";
import { fail, ok, type ActionResult } from "@/lib/errors";

/**
 * Escopo de pacote e promoção por profissional (Empresa). Puro: roda no navegador e no servidor.
 * null = salão todo (o que existia antes da 0136).
 */
export type Scope = string[] | null;

export const inScope = (scope: Scope, professionalId: string) => scope === null || scope.includes(professionalId);

/** Chave "pode criar os próprios pacotes e promoções"; nunca mexida (null) segue o vínculo. */
export const canOwnOffers = (bond: Bond, flag: boolean | null) => flag ?? bond !== "employee";

/** "Bia", "Bia e Ana" ou "Bia e mais 2" (profissional que saiu do mapa não conta nome). */
export function scopeNames(scope: readonly string[], names: Record<string, string>): string {
  const [first = "profissional", ...rest] = scope.map((id) => names[id] ?? "profissional");
  if (!rest.length) return first;
  return rest.length === 1 ? `${first} e ${rest[0]}` : `${first} e mais ${rest.length}`;
}

/** Selo do cartão: "Salão todo", "Só com Bia", "Bia e Ana". */
export function scopeLabel(scope: Scope, names: Record<string, string>): string {
  if (scope === null) return "Salão todo";
  return scope.length === 1 ? `Só com ${scopeNames(scope, names)}` : scopeNames(scope, names);
}

/** Escopo que veio da tela: vazio = salão todo; id que não é de profissional ativa é recusado. */
export function normalizeScope(
  raw: readonly string[] | null | undefined,
  activeIds: readonly string[],
): ActionResult<Scope> {
  if (!raw?.length) return ok<Scope>(null);
  if (raw.some((id) => !activeIds.includes(id))) return fail("VALIDATION", "professionalIds");
  return ok<Scope>([...new Set(raw)].sort());
}
