import { appendFileSync } from "node:fs";
import type { MessagingPort } from "@/features/messaging/port";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Arquivo onde o WhatsApp falso do e2e anota as mensagens, ou null (o normal).
 * Só liga com as DUAS condições: `E2E_FAKE_WHATSAPP_FILE` definido e `DATABASE_URL` num Postgres local cujo nome
 * termina em `_test` (a mesma regra de `tests/db-guard.ts`). Em produção o banco nunca é assim, então o código
 * de confirmação jamais sai do WhatsApp real. `next start` força NODE_ENV=production, por isso NODE_ENV não serve de trava.
 */
export function e2eFakeWhatsappFile(env: Record<string, string | undefined> = process.env): string | null {
  const file = env.E2E_FAKE_WHATSAPP_FILE;
  if (!file || !env.DATABASE_URL) return null;
  try {
    const url = new URL(env.DATABASE_URL);
    if (!LOCAL_HOSTS.has(url.hostname) || !/_test$/.test(url.pathname.replace(/^\//, ""))) return null;
  } catch {
    return null;
  }
  return file;
}

/** Porta que, em vez de enviar, anota `{ to, text }` (uma linha de JSON) no arquivo, para o teste ler o código. */
export function e2eFakePort(file: string): MessagingPort {
  return {
    sendText: async (to, text) => {
      appendFileSync(file, `${JSON.stringify({ to, text })}\n`);
      return { id: null };
    },
  };
}
