import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * WhatsApp falso do e2e: o servidor de teste (playwright.config.ts) recebe este caminho em E2E_FAKE_WHATSAPP_FILE
 * e, em vez de enviar, anota cada mensagem aqui (src/features/public-booking/e2e-fake.ts; só liga em Postgres local _test).
 */
export const FAKE_WHATSAPP_FILE = join(tmpdir(), "bubbly-e2e-whatsapp.jsonl");

/** Último código de 6 dígitos enviado para o telefone (E.164), ou null se nada chegou ainda. */
export function lastCodeSentTo(phoneE164: string): string | null {
  if (!existsSync(FAKE_WHATSAPP_FILE)) return null;
  const lines = readFileSync(FAKE_WHATSAPP_FILE, "utf8").trim().split("\n").filter(Boolean).reverse();
  for (const line of lines) {
    const m = JSON.parse(line) as { to: string; text: string };
    const code = m.to === phoneE164 ? /(?:: |\*)(\d{6})[.*]/.exec(m.text)?.[1] : null;
    if (code) return code;
  }
  return null;
}
