import { z } from "zod";
import { BUFFER_OPTIONS, RETURN_MAX_DAYS, SERVICE_COLORS, type ServiceColor } from "./catalog";

// Checkbox de formulário: presente = "on", ausente = desligado
const flag = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const serviceInput = z.object({
  name: z.string().trim().min(2, "Informe o nome").max(60),
  // de 15 em 15 min, como no seletor
  durationMin: z.coerce.number().int().min(15).max(480).multipleOf(15),
  // aceita "150" ou "150,50"; vazio não vale (0 vale, para cortesia)
  price: z
    .string()
    .trim()
    .min(1)
    .transform((v) => Number(v.replace(/\./g, "").replace(",", ".")))
    .refine((n) => Number.isFinite(n) && n >= 0 && n < 100000, "Valor inválido")
    .transform((n) => Math.round(n * 100)),
  priceFrom: flag,
  bufferMin: z.coerce
    .number()
    .int()
    .refine((n) => (BUFFER_OPTIONS as readonly number[]).includes(n)),
  color: z.enum(Object.keys(SERVICE_COLORS) as [ServiceColor, ...ServiceColor[]]),
  notes: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(300).nullable()),
  bookable: flag,
  showInSlots: flag,
  // vazio = sem retorno
  returnDays: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.coerce.number().int().min(1).max(RETURN_MAX_DAYS).nullable(),
  ),
});
export type ServiceInput = z.infer<typeof serviceInput>;

export const assignInput = z.object({
  all: z.boolean(),
  pros: z
    .array(
      z.object({
        id: z.string().uuid(),
        // null = igual ao serviço; 0 = cortesia
        priceCents: z.number().int().min(0).max(9999999).nullable(),
        durationMin: z.number().int().min(15).max(480).multipleOf(15).nullable(),
      }),
    )
    .max(50),
});
export type AssignInput = z.infer<typeof assignInput>;

/** Campo `assign` do formulário (JSON). Ausente = Todas, como era antes de existir quem faz. */
export const assignField = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return { all: true, pros: [] };
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v; // texto quebrado: o objeto recusa
  }
}, assignInput);
