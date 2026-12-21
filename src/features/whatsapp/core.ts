import { toE164 } from "@/lib/phone";
import { WhatsAppAdminError, type WaState, type WhatsAppAdmin } from "@/features/messaging/evolution-admin";

/** Nome da instância deste estúdio na Evolution: estável e único. */
export const instanceName = (tenantId: string) => `studio-${tenantId.replace(/-/g, "").slice(0, 16)}`;

export type PairResult =
  { ok: true; instance: string; pairingCode: string; qr: string | null } | { ok: false; reason: "phone" | "open" };

export type RenewOptions = {
  /** Código que está na tela (só serve para comparar: o novo tem que ser outro). */
  previous?: string | null;
  sleep?: (ms: number) => Promise<void>;
  /** Quanto esperar a instância sair de "connecting" depois do logout. */
  settleMs?: number;
  /** Quanto esperar a Evolution entregar um código diferente do anterior. */
  freshMs?: number;
  stepMs?: number;
};

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Cria a instância (se preciso) e devolve um código de pareamento NOVO de fato para o número informado.
 * Na Evolution 2.3.7, `/instance/connect` com a instância em "connecting" devolve o código guardado (não
 * pede outro, nem para outro número). Por isso: logout da instância (encerra a
 * sessão de pareamento e apaga as credenciais provisórias), espera ela fechar e conecta de novo, que
 * cria um socket novo e pede outro código. Logo depois do connect a Evolution ainda pode devolver o
 * código antigo guardado na memória; então repete até vir um código diferente (ou desiste com erro).
 * O nome da instância é decidido pelo servidor (nunca vem do cliente).
 */
export async function pairInstance(
  admin: WhatsAppAdmin,
  instance: string,
  phoneRaw: string,
  opts: RenewOptions = {},
): Promise<PairResult> {
  const { sleep = wait, settleMs = 6000, freshMs = 10_000, stepMs = 1000 } = opts;
  const phone = toE164(phoneRaw);
  if (!phone) return { ok: false, reason: "phone" };
  const stale = new Set<string>();
  if (opts.previous) stale.add(opts.previous);

  const state = await admin.state(instance);
  if (state === "open") return { ok: false, reason: "open" };
  if (state === "connecting") {
    // O código guardado agora também não serve (pode ter sido trocado sozinho depois do que está na tela)
    const current = await admin.pair(instance, phone).catch(() => null);
    if (current?.pairingCode) stale.add(current.pairingCode);
    await admin.logout(instance);
    for (let waited = 0; waited < settleMs; waited += stepMs) {
      if ((await admin.state(instance)) !== "connecting") break;
      await sleep(stepMs);
    }
  }

  await admin.create(instance);
  for (let waited = 0; ; waited += stepMs) {
    const { pairingCode, qr } = await admin.pair(instance, phone);
    if (!stale.has(pairingCode)) return { ok: true, instance, pairingCode, qr };
    if (waited >= freshMs) throw new WhatsAppAdminError("código não renovou");
    await sleep(stepMs);
  }
}

/** Pareamento da instância do estúdio (a do suporte da Bubbly usa `pairInstance` direto). */
export const renewPairing = (admin: WhatsAppAdmin, tenantId: string, phoneRaw: string, opts: RenewOptions = {}) =>
  pairInstance(admin, instanceName(tenantId), phoneRaw, opts);

/** Evita duas renovações ao mesmo tempo para a mesma instância: a segunda espera e recebe o resultado da primeira. */
const inFlight = new Map<string, Promise<PairResult>>();
export function renewOnce(key: string, run: () => Promise<PairResult>): Promise<PairResult> {
  const running = inFlight.get(key);
  if (running) return running;
  const p = run().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

export async function currentState(admin: WhatsAppAdmin, instance: string | null): Promise<WaState> {
  return instance ? admin.state(instance) : "none";
}
