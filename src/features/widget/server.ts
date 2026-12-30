import "server-only";
import { type Me, issueDeviceToken, resolveDevice, revokeDeviceToken } from "@/features/atalhos/device-key";
import { withTenant } from "@/db/client";
import { loadLivres } from "@/features/atalhos/livres";
import { allowIp } from "@/features/atalhos/rate";
import { clientIp, loadRows, markTokenUsed } from "@/features/atalhos/server";
import { bearerToken } from "@/features/atalhos/token";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { errInfo, log } from "@/lib/log";
import { buildWidgetPayload } from "./core";

export const issueWidgetToken = (me: Me) => issueDeviceToken(me, "widget");
export const revokeWidgetToken = (me: Me, token: string) => revokeDeviceToken(me, "widget", token);

const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };
const json = (status: number, body: unknown) => Response.json(body, { status, headers: HEADERS });
const off = () => json(401, { erro: "desligado" });

/**
 * GET da agenda do widget: limite por IP → chave (Bearer, escopo `widget`) → limite por chave → vínculo atual do
 * login (desligado se saiu do estúdio ou a profissional foi desativada) → hoje e amanhã. Nunca loga chave nem nome.
 */
export async function handleWidget(req: Request): Promise<Response> {
  if (!allowIp(clientIp(req))) return json(429, { erro: "limite" });
  const token = bearerToken(req.headers.get("authorization"));
  if (!token) return off();
  try {
    const access = await resolveDevice(token, "widget");
    if (access === "limite") return json(429, { erro: "limite" });
    if (!access) return off();
    const now = new Date();
    const today = todayStr(now);
    const range: [Date, Date] = [dayRange(today)[0], dayRange(addDays(today, 1))[1]];
    const tomorrow = addDays(today, 1);
    const [rows, turnos] = await Promise.all([
      loadRows(access.tenantId, range, access.professionalId),
      // Dia inteiro (instante zero = nada passou): o aparelho corta pelo relógio, mesmo sem internet
      withTenant(access.tenantId, async (tx) => [
        await loadLivres(tx, today, access.professionalId, new Date(0)),
        await loadLivres(tx, tomorrow, access.professionalId, new Date(0)),
      ]),
    ]);
    markTokenUsed(access.tokenId).catch((e) => log("warn", "widget_mark_failed", errInfo(e)));
    return json(200, buildWidgetPayload(rows, now, turnos));
  } catch (e) {
    log("error", "widget_failed", errInfo(e));
    return json(500, { erro: "falha" });
  }
}
