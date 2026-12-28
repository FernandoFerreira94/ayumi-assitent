// Regras puras do adicional Agenda automática dado pelo admin: validação, prazo e texto.
import { z } from "zod";

export type TermUnit = "days" | "months";
const MAX: Record<TermUnit, number> = { days: 730, months: 24 };

export const agentAddonSchema = z
  .object({
    tenantId: z.string().uuid(),
    on: z.boolean(),
    /** Sem `amount` = sem prazo */
    amount: z.number().int().positive().optional(),
    unit: z.enum(["days", "months"]).default("days"),
  })
  .refine((v) => v.amount === undefined || v.amount <= MAX[v.unit], { path: ["amount"] });

/** Fim do prazo contado de `now`; mês de calendário, sem estourar para o mês seguinte (31/01 + 1 = 28/02). */
export function addonEndsAt(now: Date, amount: number, unit: TermUnit): Date {
  if (unit === "days") return new Date(now.getTime() + amount * 86_400_000);
  const end = new Date(now);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + amount);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return end;
}
