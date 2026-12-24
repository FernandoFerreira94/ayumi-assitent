// Saldo único de mensagens do WhatsApp pago pela Bubbly. Regra pura e sem `server-only`: a tela lê os pesos.
import { todayStr, toInstant } from "@/lib/dates";

export type WaKind = "notice" | "marketing";
export const WA_UNITS: Readonly<Record<WaKind, number>> = { notice: 1, marketing: 10 };

/** `month` = "2026-12"; `franchise` é a do plano naquele mês. */
export type MonthUsage = { month: string; used: number; franchise: number };
export type PaidPack = { id: string; messages: number; paidAt: Date; validUntil: Date };
export type WaBalance = {
  limit: number;
  used: number;
  planLeft: number;
  packLeft: number;
  remaining: number;
  /** Parte de `limit` que veio de pacotes */
  packLimit: number;
  /** Pacotes com saldo no começo do mês */
  packCount: number;
  /** Vencimento (exclusivo) do primeiro pacote com saldo no começo do mês */
  packUntil: Date | null;
};
export type WaLevel = "ok" | "warn" | "stop";

/** `stop` = acabou; `warn` = 80% do limite usados. */
export function waLevel(b: Pick<WaBalance, "limit" | "used" | "remaining">): WaLevel {
  if (b.remaining <= 0) return "stop";
  return b.used >= b.limit * 0.8 ? "warn" : "ok";
}

/** Mês civil de Brasília. */
export function waMonth(at: Date): string {
  return todayStr(at).slice(0, 7);
}

/**
 * O excedente de cada mês sobre a franquia sai dos pacotes que valiam naquele mês, do que vence antes
 * para o que vence depois. `past` são os meses anteriores a `current`.
 */
export function computeBalance(i: {
  current: MonthUsage;
  past: MonthUsage[];
  packs: PaidPack[];
  now: Date;
}): WaBalance {
  const queue = [...i.packs]
    .sort((a, b) => a.validUntil.getTime() - b.validUntil.getTime() || a.paidAt.getTime() - b.paidAt.getTime())
    .map((p) => ({ ...p, left: p.messages }));

  const spendExcess = ({ month, used, franchise }: MonthUsage) => {
    const monthStart = toInstant(`${month}-01`, "00:00");
    let excess = Math.max(0, used - franchise);
    for (const p of queue) {
      if (waMonth(p.paidAt) > month || p.validUntil <= monthStart) continue;
      const spent = Math.min(p.left, excess);
      p.left -= spent;
      excess -= spent;
    }
  };
  const validLeft = () => queue.reduce((sum, p) => (p.validUntil > i.now ? sum + p.left : sum), 0);

  [...i.past].sort((a, b) => a.month.localeCompare(b.month)).forEach(spendExcess);
  const { used, franchise } = i.current;
  const withBalance = queue.filter((p) => p.validUntil > i.now && p.left > 0);
  const packLimit = validLeft();
  const packCount = withBalance.length;
  const packUntil = withBalance[0]?.validUntil ?? null;
  spendExcess(i.current);

  const planLeft = Math.max(0, franchise - used);
  const packLeft = validLeft();
  return {
    limit: franchise + packLimit,
    used,
    planLeft,
    packLeft,
    remaining: planLeft + packLeft,
    packLimit,
    packCount,
    packUntil,
  };
}
