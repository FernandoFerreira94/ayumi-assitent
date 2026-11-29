import { firstName } from "@/lib/names";

export { firstName };

/** Nome da dona do salão: um campo no banco (`tenants.owner_name`), dois na entrada. */

/** Parte o nome completo em nome e sobrenome. O primeiro token é o nome; o resto, o sobrenome. */
export function splitOwnerName(name: string | null | undefined): { first: string; last: string } {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0]!, last: "" };
  return { first: parts[0]!, last: parts.slice(1).join(" ") };
}

/** Junta nome e sobrenome no campo único salvo em `tenants.owner_name`. */
export function joinOwnerName(first: string, last: string): string {
  return `${first.trim()} ${last.trim()}`.trim().replace(/\s+/g, " ");
}

/** Tem nome e sobrenome (pelo menos duas palavras). */
export function hasFullOwnerName(name: string | null | undefined): boolean {
  const { first, last } = splitOwnerName(name);
  return first.length > 0 && last.length > 0;
}
