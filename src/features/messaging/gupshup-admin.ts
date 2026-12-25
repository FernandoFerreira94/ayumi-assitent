import { WhatsAppAdminError, type WaState, type WhatsAppAdmin } from "./evolution-admin";
import { gupshupCall, GupshupError } from "./gupshup-api";
import type { TenantWaAdmin } from "./provider";

type Config = {
  appId: string;
  /** Pede o token do app só quando for usar; null = não há como falar com a Gupshup. */
  token: () => Promise<string | null>;
  /** Marca o salão como desconectado (injetado: este arquivo não conhece o banco). */
  markOff: () => Promise<void>;
  /** Salão que veio do QR code e ainda tem a instância antiga na Evolution: sai junto ao desconectar. */
  legacyEvolution?: { admin: WhatsAppAdmin; instance: string };
};

/** Respostas do cancelamento que querem dizer "não há mais o que cancelar": insistir não adianta. */
const ALREADY_GONE = new Set([401, 403, 404]);

/**
 * Administração do WhatsApp de um salão na Gupshup. `fetch` injetável.
 * Nunca chama `/onboarding/deregister`: ele tira o número do WhatsApp e derrubaria o celular da dona.
 */
export function gupshupAdmin(cfg: Config, fetchImpl: typeof fetch = fetch): TenantWaAdmin {
  const base = `/partner/app/${encodeURIComponent(cfg.appId)}`;
  const call = <T>(method: "GET" | "DELETE", path: string, token: string) =>
    gupshupCall<T | null>({ method, path: `${base}${path}`, token }, fetchImpl);

  return {
    async state(): Promise<WaState> {
      const token = await cfg.token();
      // Sem token não há o que responder: quem chama mostra "não conferido", nunca um estado inventado
      if (!token) throw new WhatsAppAdminError("gupshup_no_token");
      try {
        const reply = await call<{ healthy?: string }>("GET", "/health", token);
        return reply?.healthy === "true" ? "open" : "connecting";
      } catch (e) {
        if (!(e instanceof GupshupError)) throw e;
        return e.status === 401 ? "close" : "connecting";
      }
    },
    async number(): Promise<string | null> {
      const token = await cfg.token();
      if (!token) return null;
      try {
        const reply = await call<{ phone?: unknown; wabaInfo?: { phone?: unknown } }>("GET", "/waba/info", token);
        const digits = String(reply?.wabaInfo?.phone ?? reply?.phone ?? "").replace(/\D/g, "");
        return digits ? `+${digits}` : null;
      } catch (e) {
        if (!(e instanceof GupshupError)) throw e;
        return null;
      }
    },
    async disconnect(): Promise<void> {
      if (cfg.legacyEvolution) {
        const { admin, instance } = cfg.legacyEvolution;
        // Evolution fora do ar não pode travar o encerramento do salão
        await admin.logout(instance).catch(() => undefined);
        await admin.remove(instance).catch(() => undefined);
      }
      // Só depois da limpeza: exclusão de conta engole a falha do token e apaga o salão, sem outra chance
      const token = await cfg.token();
      if (token) {
        try {
          await call("DELETE", "/subscription", token);
        } catch (e) {
          if (!(e instanceof GupshupError)) throw e;
          if (!ALREADY_GONE.has(e.status)) throw new WhatsAppAdminError(e.message);
        }
      }
      await cfg.markOff();
    },
  };
}
