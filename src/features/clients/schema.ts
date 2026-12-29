import { z } from "zod";
import { toClientE164 } from "@/lib/phone";
import { parseBirthday } from "./birthday-rules";

export const clientInput = z.object({
  name: z.string().trim().min(2, "Informe o nome").max(80),
  // Opcional: vazio = sem telefone (marca pelo Instagram); preenchido precisa ser válido
  phone: z
    .string()
    .optional()
    .transform((v) => (v && v.replace(/\D/g, "") ? toClientE164(v) : undefined))
    .refine((v): v is string | undefined => v !== null, "Telefone inválido"),
  instagram: z
    .string()
    .optional()
    .transform((v) => normalizeInstagram(v ?? ""))
    .refine((v): v is string | undefined => v !== null, "Instagram inválido"),
  // "dd/mm"; vazio = sem aniversário
  birthday: z
    .string()
    .optional()
    .transform((v) => parseBirthday(v ?? ""))
    .refine((v) => v !== null, "Data inválida")
    .transform((v) => v ?? undefined),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => v === undefined || z.email().safeParse(v).success, "E-mail inválido"),
  notes: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || undefined),
});
export type ClientInput = {
  name: string;
  phone?: string;
  instagram?: string;
  /** Dia e mês; ausente = não mexe (na edição) / sem aniversário (no cadastro) */
  birthday?: { day: number; month: number };
  /** Edição com o campo apagado: tira o aniversário salvo */
  clearBirthday?: boolean;
  email?: string;
  notes?: string;
};

/**
 * @ do Instagram sem a arroba, em minúsculas. Aceita "@maria", "maria" e o link do perfil.
 * Vazio = undefined; formato que o Instagram não aceita = null.
 */
export function normalizeInstagram(raw: string): string | undefined | null {
  let v = raw.trim();
  if (!v) return undefined;
  const link = v.match(/instagram\.com\/([^/?#\s]+)/i);
  if (link) v = link[1];
  v = v.replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(v) ? v : null;
}

/** Até quantas clientes uma chamada de exclusão em lote aceita; a tela manda em partes desse tamanho. */
export const BULK_DELETE_MAX = 200;
