// Vigia do número de suporte: sem conexão, a Bubbly para de responder e ninguém percebe.
import type { SupportWaAlertKind } from "@/features/admin/alerts-text";
import type { WaState } from "@/features/messaging/evolution-admin";

/** Uma conferência só pode ser a reconexão normal do WhatsApp; duas seguidas (5 em 5 min) já é queda. */
const FAILURES_TO_ALERT = 2;
/** De hora em hora, com 1 min de folga: o agendador não roda no segundo exato. */
const REPEAT_MS = 59 * 60_000;

type Deps = {
  state(): Promise<WaState>;
  /** true = chegou por algum canal; false = tenta de novo na próxima conferência. */
  notify(kind: SupportWaAlertKind): Promise<boolean>;
  timeoutMs?: number;
};

function rejectAfter(ms: number): { promise: Promise<never>; cancel(): void } {
  let id: ReturnType<typeof setTimeout>;
  const promise = new Promise<never>((_, reject) => {
    id = setTimeout(() => reject(new Error("timeout")), ms);
  });
  return { promise, cancel: () => clearTimeout(id) };
}

/**
 * Devolve a conferência periódica. O estado fica na memória do worker de propósito: se ele reiniciar durante uma
 * queda, o pior caso é repetir o aviso (e não sair o de "voltou").
 */
export function createSupportWatch({ state, notify, timeoutMs = 20_000 }: Deps) {
  let failures = 0;
  let alertedAt: number | null = null;

  return async function check(now: Date): Promise<SupportWaAlertKind | null> {
    const limit = rejectAfter(timeoutMs);
    const current = await Promise.race([state(), limit.promise]).catch(() => "unreachable" as const);
    limit.cancel();
    if (current === "open") {
      failures = 0;
      if (alertedAt === null || !(await notify("up"))) return null;
      alertedAt = null;
      return "up";
    }
    failures++;
    if (failures < FAILURES_TO_ALERT) return null;
    if (alertedAt !== null && now.getTime() - alertedAt < REPEAT_MS) return null;
    const kind = current === "unreachable" ? "unreachable" : "down";
    if (!(await notify(kind))) return null;
    alertedAt = now.getTime();
    return kind;
  };
}
