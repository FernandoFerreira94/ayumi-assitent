import type { GupshupAlert } from "@/features/admin/alerts-text";
import { errCode, log } from "@/lib/log";

// Quando avisar o dono sobre o que derruba a Gupshup de todos os salões de uma vez (token geral e carteira).

const DAY_MS = 24 * 3_600_000;
/** Dias antes do vencimento com aviso avulso; a partir de `DAILY_FROM_DAYS` é todo dia. */
const WARN_DAYS = [14, 7];
const DAILY_FROM_DAYS = 2;
const LOW_WALLET_USD = 20;
const WALLET_REPEAT_MS = DAY_MS;

/** Diário. Avisa com 14, 7 e 2 dias, e todo dia a partir daí. Token ilegível conta como vencido. */
export function tokenAlert(expiresAt: Date | null, now: Date): GupshupAlert | null {
  const daysLeft = expiresAt ? Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS)) : 0;
  return daysLeft <= DAILY_FROM_DAYS || WARN_DAYS.includes(daysLeft) ? { kind: "token", daysLeft } : null;
}

/** De hora em hora. Avisa abaixo de US$ 20, no máximo uma vez a cada 24h por processo. */
export function createWalletWatch(deps: {
  balance: () => Promise<number | null>;
  notify: (a: GupshupAlert) => Promise<boolean>;
}): (now: Date) => Promise<void> {
  let warnedAt: number | null = null;
  return async (now) => {
    if (warnedAt !== null && now.getTime() - warnedAt < WALLET_REPEAT_MS) return;
    // Saldo que não deu para ler não vira aviso: a próxima rodada tenta de novo
    let failure: ReturnType<typeof errCode> | undefined;
    const usd = await deps.balance().catch((e) => {
      failure = errCode(e);
      return null;
    });
    if (usd === null) return log("warn", "gupshup_wallet_unknown", failure);
    // Só o aviso que chegou segura os próximos
    if (usd < LOW_WALLET_USD && (await deps.notify({ kind: "wallet", usd }))) warnedAt = now.getTime();
  };
}
