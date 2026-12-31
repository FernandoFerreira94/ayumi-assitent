import "server-only";
import { agendaScope, type Me, issueDeviceToken, resolveDevice, revokeDeviceToken } from "@/features/atalhos/device-key";
import { allowIp } from "@/features/atalhos/rate";
import { clientIp, loadRows, markTokenUsed } from "@/features/atalhos/server";
import { bearerToken } from "@/features/atalhos/token";
import { membershipOf } from "@/features/team/membership";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { errInfo, log } from "@/lib/log";
import { buildWidgetPayload, type WidgetPayload } from "./core";

export const issueWidgetToken = (me: Me) => issueDeviceToken(me, "widget");
export const revokeWidgetToken = (me: Me, token: string) => revokeDeviceToken(me, "widget", token);

const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };
const json = (status: number, body: unknown) => Response.json(body, { status, headers: HEADERS });
const off = () => json(401, { erro: "desligado" });

async function twoDays(tenantId: string, professionalId?: string): Promise<WidgetPayload> {
  const now = new Date();
  const today = todayStr(now);
  const range: [Date, Date] = [dayRange(today)[0], dayRange(addDays(today, 1))[1]];
  return buildWidgetPayload(await loadRows(tenantId, range, professionalId), now);
}

/**
 * Cópia de hoje e amanhã que o app aberto guarda no aparelho para consultar sem internet (`features/offline`). Mesmos
 * dados e mesmo filtro do widget, mas pela sessão. 401 = sem sessão ou sem acesso: o aparelho apaga a cópia.
 */
export async function handleAgendaCopy(userId: string | null): Promise<Response> {
  try {
    const m = userId ? await membershipOf(userId) : null;
    const scope = m && (await agendaScope(m));
    if (!m || !scope) return off();
    return json(200, await twoDays(m.tenantId, scope.professionalId));
  } catch (e) {
    log("error", "agenda_copy_failed", errInfo(e));
    return json(500, { erro: "falha" });
  }
}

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
    const agenda = await twoDays(access.tenantId, access.professionalId);
    markTokenUsed(access.tokenId).catch((e) => log("warn", "widget_mark_failed", errInfo(e)));
    return json(200, agenda);
  } catch (e) {
    log("error", "widget_failed", errInfo(e));
    return json(500, { erro: "falha" });
  }
}
