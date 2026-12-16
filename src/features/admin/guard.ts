import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/session";
import { isPlatformAdmin } from "./access";

/**
 * Porta única do painel: toda leitura, action e rota de /admin passa por aqui. Quem não é admin vê 404.
 * `cache` evita repetir a sessão quando várias leituras rodam na mesma requisição.
 */
export const requireAdmin = cache(async (): Promise<{ userId: string; sessionId: string }> => {
  const session = await requireSession();
  if (!isPlatformAdmin(session.user.id)) notFound();
  return { userId: session.user.id, sessionId: session.session.id };
});
