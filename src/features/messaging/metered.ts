import type { WaKind } from "@/features/billing/wa-balance";
import { errCode, log } from "@/lib/log";
import {
  MessagingOfflineError,
  MessagingQuotaError,
  MessagingRejectedError,
  MessagingTransientError,
  type MessagingPort,
} from "./port";
import { TEMPLATES } from "./templates";

export type Reservation = { ok: true; id: string } | { ok: false; reason: "no_balance" | "paused" };
type Settlement = { status: "sent"; externalId: string | null } | { status: "released" };

/** Saldo de um salão: reserva antes do envio e acerta depois. */
export type UsageMeter = {
  reserve(kind: WaKind): Promise<Reservation>;
  settle(id: string, result: Settlement): Promise<void>;
};

/** Só devolve o saldo quando há certeza de que nada saiu; na dúvida (timeout, 5xx) a reserva continua contando. */
const surelyNotSent = (e: unknown) =>
  e instanceof MessagingRejectedError ||
  e instanceof MessagingOfflineError ||
  (e instanceof MessagingTransientError && e.notSent);

/** Envolve a porta para que todo envio confira o saldo. */
export function meteredPort(port: MessagingPort, meter: UsageMeter): MessagingPort {
  async function reserve(kind: WaKind): Promise<string> {
    let reservation: Reservation;
    try {
      reservation = await meter.reserve(kind);
    } catch (e) {
      log("warn", "wa_usage_reserve_failed", errCode(e));
      throw new MessagingTransientError("usage_reserve", true);
    }
    if (!reservation.ok) throw new MessagingQuotaError(reservation.reason);
    return reservation.id;
  }

  /** Nunca lança: com a mensagem já enviada, um erro aqui faria a fila mandar de novo. */
  async function settle(id: string, result: Settlement) {
    try {
      await meter.settle(id, result);
    } catch (e) {
      log("error", "wa_usage_settle_failed", { usageId: id, status: result.status, ...errCode(e) });
    }
  }

  async function charge(kind: WaKind, send: () => Promise<{ id: string | null }>) {
    const id = await reserve(kind);
    let sent: { id: string | null };
    try {
      sent = await send();
    } catch (e) {
      if (surelyNotSent(e)) await settle(id, { status: "released" });
      throw e;
    }
    await settle(id, { status: "sent", externalId: sent.id });
    return sent;
  }

  const { sendImage, sendVideo } = port;
  return {
    sendText: (to, text) => charge("notice", () => port.sendText(to, text)),
    sendNotice: (to, notice) =>
      charge(TEMPLATES[notice.kind].category === "MARKETING" ? "marketing" : "notice", () => port.sendNotice(to, notice)),
    sendPromo: (to, text) => charge("marketing", () => (port.sendPromo ? port.sendPromo(to, text) : port.sendText(to, text))),
    ...(sendImage && {
      sendImage: (to: string, base64: string, caption: string) => charge("notice", () => sendImage(to, base64, caption)),
    }),
    ...(sendVideo && {
      sendVideo: (to: string, url: string, caption: string) => charge("notice", () => sendVideo(to, url, caption)),
    }),
  };
}
