import { WhatsAppAdminError, type WaState, type WhatsAppAdmin } from "./evolution-admin";
import { SEND_TIMEOUT_MS } from "./evolution";

type Config = {
  graphVersion: string;
  wabaId: string | null;
  phoneNumberId: string;
  accessToken: string;
  /** Apaga a conta do salão em `whatsapp_meta_accounts` (injetado: este arquivo não conhece o banco). */
  deleteAccount: () => Promise<void>;
  /** Salão que migrou do QR code e ainda tem a instância antiga na Evolution: sai junto ao desconectar. */
  legacyEvolution?: { admin: WhatsAppAdmin; instance: string };
};

/** Código da Meta: token de acesso inválido ou expirado. */
const TOKEN_EXPIRED_CODE = 190;

/**
 * Administração do WhatsApp oficial de um salão (estado, número, desconectar). `fetch` injetável.
 * Endpoints (docs da Meta, WhatsApp Cloud API): `GET /{phone-number-id}?fields=status,display_phone_number`
 * e `DELETE /{waba-id}/subscribed_apps`. O token só vai no cabeçalho, nunca em mensagem de erro.
 */
export function metaAdmin(cfg: Config, fetchImpl: typeof fetch = fetch) {
  const base = `https://graph.facebook.com/${cfg.graphVersion}`;

  async function call(method: "GET" | "DELETE", path: string): Promise<{ status: number; body: Record<string, unknown> | null }> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${cfg.accessToken}` },
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch (e) {
      throw new WhatsAppAdminError(`network: ${(e as Error)?.name === "TimeoutError" ? "timeout" : "fetch"} (${method} ${path.split("?")[0]})`);
    }
    let body: Record<string, unknown> | null = null;
    try {
      body = (await res.json()) as Record<string, unknown>;
    } catch {}
    return { status: res.status, body };
  }

  const tokenRejected = (r: { status: number; body: Record<string, unknown> | null }) =>
    r.status === 401 || (r.body?.error as { code?: number } | undefined)?.code === TOKEN_EXPIRED_CODE;

  const phoneFields = `/${encodeURIComponent(cfg.phoneNumberId)}?fields=status,display_phone_number`;

  return {
    async state(): Promise<WaState> {
      const r = await call("GET", phoneFields);
      if (tokenRejected(r)) return "close";
      return r.status === 200 && r.body?.status === "CONNECTED" ? "open" : "connecting";
    },
    async number(): Promise<string | null> {
      const r = await call("GET", phoneFields);
      if (r.status !== 200) return null;
      const digits = String(r.body?.display_phone_number ?? "").replace(/\D/g, "");
      return digits ? `+${digits}` : null;
    },
    async disconnect(): Promise<void> {
      if (cfg.legacyEvolution) {
        const { admin, instance } = cfg.legacyEvolution;
        // Evolution fora do ar não pode travar o encerramento do salão
        await admin.logout(instance).catch(() => undefined);
        await admin.remove(instance).catch(() => undefined);
      }
      if (cfg.wabaId) {
        const r = await call("DELETE", `/${encodeURIComponent(cfg.wabaId)}/subscribed_apps`);
        // 404 = já desinscrito; token recusado = a Meta não aceita mais nada por ele, e não adianta insistir
        if (r.status >= 400 && r.status !== 404 && !tokenRejected(r)) throw new WhatsAppAdminError(`subscribed_apps ${r.status}`);
      }
      await cfg.deleteAccount();
    },
  };
}
