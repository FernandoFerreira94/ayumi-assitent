// O que o sistema vai perguntar ao cliente antes de gravar. Regras puras: sem banco, sem modelo.
import { z } from "zod";
import { slotLabel } from "@/features/reminders/text";
import { formatBRL, toInstant } from "@/lib/dates";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const id = z.string().uuid();

export const proposalSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("book"),
    serviceIds: z.array(id).min(1).max(3),
    professionalId: id,
    date,
    time,
    priceCents: z.number().int().min(0),
    name: z.string().trim().min(1).max(80).optional(),
  }),
  z.object({ kind: z.literal("move"), appointmentId: id, from: z.string().datetime(), date, time }),
  z.object({ kind: z.literal("cancel"), appointmentId: id, from: z.string().datetime() }),
]);
export type Proposal = z.infer<typeof proposalSchema>;

/** Nomes que o sistema escreve: o modelo nunca redige a confirmação. */
export type ProposalNames = { services: string; professional?: string | null };

const joined = (names: ProposalNames) => (names.professional ? `${names.services} com ${names.professional}` : names.services);

export function proposalText(p: Proposal, names: ProposalNames, now: Date): string {
  if (p.kind === "book") {
    const price = p.priceCents > 0 ? `, por ${formatBRL(p.priceCents)}` : "";
    return `Ficou assim: ${joined(names)}, ${slotLabel(toInstant(p.date, p.time), now)}${price}. Posso confirmar?`;
  }
  const from = slotLabel(new Date(p.from), now);
  if (p.kind === "move")
    return `Trocar ${joined(names)} de ${from} para ${slotLabel(toInstant(p.date, p.time), now)}. Posso confirmar?`;
  return `Cancelar ${joined(names)} de ${from}. Posso confirmar?`;
}
