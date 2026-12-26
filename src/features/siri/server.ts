import "server-only";
import { withTenant } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import {
  type Dia,
  dayOf,
  falaAgenda,
  falaLivres,
  falaPendentes,
  falaProxima,
  falaResumo,
  livresDoDia,
} from "@/features/atalhos/core";
import { type DeviceAccess, resolveDevice } from "@/features/atalhos/device-key";
import { allowIp } from "@/features/atalhos/rate";
import { clientIp, markTokenUsed } from "@/features/atalhos/server";
import { bearerToken } from "@/features/atalhos/token";
import { listBlocks } from "@/features/blocks/core";
import { getHours } from "@/features/hours/core";
import { weekdayOf } from "@/features/hours/slots";
import { listProfessionals } from "@/features/team/core";
import { canAs } from "@/features/team/permissions";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { errInfo, log } from "@/lib/log";

type Command = (access: DeviceAccess, now: Date) => Promise<string>;

/** Atendimentos (sem cancelados) do primeiro ao último dia pedido, na agenda que o login pode ver. */
function load({ tenantId, professionalId }: DeviceAccess, first: string, last = first) {
  return withTenant(tenantId, (tx) => listDay(tx, [dayRange(first)[0], dayRange(last)[1]], professionalId));
}

const agenda =
  (dia: Dia): Command =>
  async (access, now) =>
    falaAgenda(dia, await load(access, dayOf(dia, now)), now);

const proximo: Command = async (access, now) => {
  const today = todayStr(now);
  return falaProxima(await load(access, today, addDays(today, 7)), now);
};

const confirmar: Command = async (access, now) => {
  const today = todayStr(now);
  const tomorrow = addDays(today, 1);
  const rows = await load(access, today, tomorrow);
  const of = (date: string) => rows.filter((r) => todayStr(r.startsAt) === date);
  return falaPendentes(of(today), of(tomorrow), now);
};

const livres =
  (dia: Dia): Command =>
  async ({ tenantId, professionalId }, now) => {
    const date = dayOf(dia, now);
    return withTenant(tenantId, async (tx) => {
      let prof = professionalId;
      if (!prof) {
        const active = (await listProfessionals(tx)).filter((p) => p.active);
        // Somar as agendas não diz quando alguém está livre
        if (active.length > 1)
          return "Você tem mais de um profissional na equipe. Abra o Bubbly para ver os horários de cada um.";
        prof = active[0]?.id;
      }
      const range = dayRange(date);
      const day = (await getHours(tx, prof))[weekdayOf(date)] ?? null;
      const appts = (await listDay(tx, range, prof)).filter((r) => r.status !== "no_show");
      const busy = [
        ...appts.map((r) => ({ startsAt: r.startsAt, endsAt: r.blockedUntil })),
        ...(await listBlocks(tx, range, prof)),
      ];
      return falaLivres(dia, date, day, livresDoDia(date, day, busy, now));
    });
  };

const resumo: Command = async (access, now) => {
  const { actor, professionalId } = access;
  const values = canAs(actor, professionalId ? "finance.own" : "finance.salon", professionalId);
  let rows = await load(access, todayStr(now));
  // No salão todo, o dinheiro de quem aluga é dela: o atendimento conta, o valor não
  if (!professionalId) rows = rows.map((r) => (r.rentBond ? { ...r, priceCents: 0 } : r));
  return falaResumo("hoje", rows, values);
};

const COMMANDS: Record<string, Command> = {
  "agenda-hoje": agenda("hoje"),
  "agenda-amanha": agenda("amanha"),
  proximo,
  confirmar,
  "livres-hoje": livres("hoje"),
  "livres-amanha": livres("amanha"),
  resumo,
};

const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };
const say = (status: number, fala: string) => Response.json({ fala }, { status, headers: HEADERS });
const busyNow = () => say(429, "Muitas consultas seguidas. Tenta de novo daqui a um minuto.");
const off = () => say(401, "Abra o Bubbly e entre na sua conta para eu ver sua agenda.");

/**
 * GET dos comandos de voz: limite por IP → comando conhecido (antes da chave, para o 404 não dizer se ela vale) →
 * chave (Bearer, escopo `siri`) → limite por chave → vínculo atual do login → frase. Nunca loga chave nem nome.
 */
export async function handleSiri(req: Request, comando: string): Promise<Response> {
  if (!allowIp(clientIp(req))) return busyNow();
  if (!Object.hasOwn(COMMANDS, comando)) return say(404, "Não conheço esse comando.");
  const token = bearerToken(req.headers.get("authorization"));
  if (!token) return off();
  try {
    const access = await resolveDevice(token, "siri");
    if (access === "limite") return busyNow();
    if (!access) return off();
    const fala = await COMMANDS[comando]!(access, new Date());
    markTokenUsed(access.tokenId).catch((e) => log("warn", "siri_mark_failed", errInfo(e)));
    return say(200, fala);
  } catch (e) {
    log("error", "siri_failed", errInfo(e));
    return say(500, "Não consegui ver sua agenda agora. Tenta de novo em instantes.");
  }
}
