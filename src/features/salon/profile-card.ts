/** Cartão de visita do Meu perfil: o que vai na tela, sem banco. */
import { SEGMENTS, type Segment } from "./schema";

export type ProfileCard = {
  ownerName: string | null;
  name: string;
  segments: Segment[];
  /** Já mascarado */
  phone: string | null;
  address: string | null;
  /** Sem a arroba */
  instagram: string | null;
  hours: { days: string; time: string }[];
  /** null = não dá para compartilhar (link desligado ou conta parada) */
  slug: string | null;
};

const SHOWN = 3;

/** "Nail designer e designer de sobrancelhas"; do quarto em diante, "e mais N". */
export function segmentsLine(ids: readonly Segment[]): string {
  const names = ids
    .map((id) => SEGMENTS.find(([v]) => v === id)?.[1].split(/ \(| \/ /)[0])
    .filter((n): n is string => !!n)
    .map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  if (names.length > SHOWN) return `${names.slice(0, SHOWN).join(", ")} e mais ${names.length - SHOWN}`;
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? "");
}
