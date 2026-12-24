import { z } from "zod";
import { isDateStr } from "@/lib/dates";
import { daysBetween, MAX_BLOCK_DAYS } from "./days";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const date = z.string().refine(isDateStr, "Data inválida");
const reason = z
  .string()
  .trim()
  .max(80)
  .optional()
  .transform((v) => v || undefined);

export const blockInput = z
  .object({
    date,
    start: z.string().regex(HHMM, "Horário inválido"),
    end: z.string().regex(HHMM, "Horário inválido"),
    reason,
  })
  .refine((v) => v.end > v.start, { path: ["end"], message: "O fim precisa ser depois do início" });
export type BlockInput = { date: string; start: string; end: string; reason?: string };

export const daysBlockInput = z
  .object({ date, endDate: date.optional(), reason })
  .transform((v) => ({ ...v, endDate: v.endDate ?? v.date }))
  .refine((v) => v.endDate >= v.date, { path: ["endDate"], message: "O último dia não pode ser antes do primeiro" })
  .refine((v) => daysBetween(v.date, v.endDate) <= MAX_BLOCK_DAYS, {
    path: ["endDate"],
    message: `Escolha no máximo ${MAX_BLOCK_DAYS} dias`,
  });
export type DaysBlockInput = { date: string; endDate: string; reason?: string };
