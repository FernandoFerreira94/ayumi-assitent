import { z } from "zod";
import { isDateStr } from "@/lib/dates";
import { PAYMENT_METHODS, type PaymentMethod } from "@/features/appointments/payment";

/**
 * Venda do pacote feita junto com o agendamento (regras puras, sem banco). `priceCents` é o preço do pacote já com
 * desconto; o servidor confere 0 < preço ≤ preço do modelo em `sellPackage`.
 * - full: cobra tudo agora (`paid` = a dona recebeu; `link` = manda o link na hora)
 * - later: link do valor todo, agendado para `linkDate`/`linkTime`
 * - split: sinal agora (`depositCents`) e o restante depois; `restDate`/`restTime` agendam o link do restante
 *   (sem eles o restante fica "a receber", sem link)
 */
export type PackageSalePlan = {
  templateId: string;
  mode: "full" | "later" | "split";
  via: "link" | "paid";
  method: PaymentMethod | null;
  priceCents: number;
  depositCents: number | null;
  linkDate: string | null;
  linkTime: string | null;
  restDate: string | null;
  restTime: string | null;
};

const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const DATE = z.string().refine(isDateStr);
const opt = <T extends z.ZodTypeAny>(s: T) => s.nullish().transform((v) => v ?? null);

const schema = z
  .object({
    templateId: z.string().uuid(),
    mode: z.enum(["full", "later", "split"]),
    via: z.enum(["link", "paid"]),
    method: opt(z.enum(PAYMENT_METHODS)),
    priceCents: z.number().int().positive(),
    depositCents: opt(z.number().int().positive()),
    linkDate: opt(DATE),
    linkTime: opt(TIME),
    restDate: opt(DATE),
    restTime: opt(TIME),
  })
  .refine((p) => p.via !== "paid" || p.method !== null)
  .refine((p) => (p.mode === "split") === (p.depositCents !== null))
  .refine((p) => p.depositCents === null || p.depositCents < p.priceCents)
  .refine((p) => p.mode !== "later" || (p.via === "link" && p.linkDate !== null && p.linkTime !== null))
  .refine((p) => p.mode === "later" || (p.linkDate === null && p.linkTime === null))
  .refine((p) => (p.restDate === null) === (p.restTime === null))
  .refine((p) => p.mode === "split" || p.restDate === null)
  .transform((p): PackageSalePlan => ({ ...p, method: p.via === "link" ? null : p.method }));

/** Lê o campo `packageSale` (JSON) do formulário. null = campo ausente; "invalid" = não fecha. */
export function parsePackageSale(raw: unknown): PackageSalePlan | "invalid" | null {
  if (raw === null || raw === undefined || raw === "") return null;
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return "invalid";
    }
  }
  const p = schema.safeParse(value);
  return p.success ? p.data : "invalid";
}
