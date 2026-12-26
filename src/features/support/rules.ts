// Regras puras do suporte e dos avisos do dono (testáveis sem banco).
import { z } from "zod";

/** Mensagens que um salão pode mandar por hora (protege o celular do dono de enxurrada). */
export const SUPPORT_MAX_PER_HOUR = 10;
export const SUPPORT_MAX_LEN = 2000;

export const supportBody = z
  .string()
  .transform((s) => s.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim())
  .pipe(z.string().min(1).max(SUPPORT_MAX_LEN));

export const noticeInput = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(400),
  tone: z.enum(["info", "important"]).default("info"),
  /** Dias até sair sozinho; vazio = fica até encerrar. */
  days: z.union([z.literal(""), z.coerce.number().int().min(1).max(60)]).optional(),
});
export type NoticeInput = z.infer<typeof noticeInput>;

export type PlatformNotice = {
  id: string;
  title: string;
  body: string;
  tone: "info" | "important";
  endsAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  /** Quem está vendo já curtiu; só no Painel */
  liked?: boolean;
};

/** Aviso aparece no Painel enquanto não foi encerrado nem passou da data. */
export function isNoticeLive(n: Pick<PlatformNotice, "endsAt" | "endedAt">, now: Date): boolean {
  return !n.endedAt && (!n.endsAt || n.endsAt > now);
}

export function noticeEndsAt(days: number | "" | undefined, now: Date): Date | null {
  return typeof days === "number" ? new Date(now.getTime() + days * 86_400_000) : null;
}

/** Uma linha só (título do chamado), cortada sem quebrar palavra no meio. */
export function preview(body: string, max = 90): string {
  const one = body.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  const cut = one.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
