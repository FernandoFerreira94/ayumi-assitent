import "server-only";
import { requireWritableTenant } from "./tenant";

/**
 * Para server actions que devolvem `ActionResult`: em vez de lançar, devolve `{ ok: false }` quando a conta está
 * só para consulta, e a ação responde `fail("ACCOUNT_READ_ONLY")` (a tela mostra o texto do catálogo).
 * Qualquer outro erro continua subindo.
 */
export async function writableOrReadOnly() {
  try {
    return { ok: true as const, ...(await requireWritableTenant()) };
  } catch (e) {
    if ((e as { code?: string } | null)?.code === "ACCOUNT_READ_ONLY") return { ok: false as const };
    throw e;
  }
}
