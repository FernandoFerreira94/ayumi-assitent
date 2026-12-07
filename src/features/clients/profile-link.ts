import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, lt, ne, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointments, clientProfileLinks, clients, profileLinkAttempts, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode } from "@/lib/log";
import {
  PROFILE_LINK_DAYS,
  PROFILE_MAX_TRIES,
  hourStart,
  isExpired,
  parseProfileInput,
  shouldAskProfile,
} from "./profile-link-rules";

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
export const hashProfileToken = sha;

const base = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
export const profileLinkUrl = (token: string) => `${base()}/c/${token}`;

/** Cria o link (vale 60 dias) e devolve o token; no banco fica só o SHA-256. Cliente de outro estúdio não entra (FK composta). */
export async function createProfileLink(tx: Tx, tenantId: string, clientId: string, now: Date): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx.insert(clientProfileLinks).values({
    tenantId,
    clientId,
    tokenHash: sha(token),
    expiresAt: new Date(now.getTime() + PROFILE_LINK_DAYS * 86_400_000),
  });
  return token;
}

/**
 * Link para a mensagem de agendamento, ou null (chave desligada, cliente já tem aniversário, não é o 1º agendamento,
 * sem telefone ou falha ao criar: a mensagem sai igual, sem o link).
 */
export async function profileUrlFor(
  tenantId: string,
  a: { clientId: string; appointmentId: string; hasBirthday: boolean; hasPhone: boolean },
  on: boolean,
  now: Date,
): Promise<string | null> {
  if (!on || a.hasBirthday || !a.hasPhone) return null;
  try {
    return await withTenant(tenantId, async (tx) => {
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(appointments)
        .where(and(eq(appointments.clientId, a.clientId), ne(appointments.id, a.appointmentId)));
      if (!shouldAskProfile({ on, hasBirthday: a.hasBirthday, otherAppointments: n, hasPhone: a.hasPhone })) return null;
      return profileLinkUrl(await createProfileLink(tx, tenantId, a.clientId, now));
    });
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "profile_link_failed", ...errCode(e) }));
    return null;
  }
}

type Found = { tenantId: string; clientId: string; expiresAt: Date };

/** Acha o link pelo hash (sem login: o token é a credencial). Cliente anonimizada = como se não existisse. */
async function findLink(token: string): Promise<Found | null> {
  if (!TOKEN.test(token)) return null;
  const [r] = await getDb()
    .select({ tenantId: clientProfileLinks.tenantId, clientId: clientProfileLinks.clientId, expiresAt: clientProfileLinks.expiresAt })
    .from(clientProfileLinks)
    .innerJoin(clients, and(eq(clients.id, clientProfileLinks.clientId), sql`${clients.anonymizedAt} is null`))
    .where(eq(clientProfileLinks.tokenHash, sha(token)));
  return r ?? null;
}

export type ProfileView =
  | { state: "invalid" }
  | { state: "expired"; salon: string }
  | { state: "open"; salon: string; name: string; birthday: string; saved: boolean };

/** O que a página pública mostra: nome do estabelecimento, nome já preenchido e o aniversário se já informado. */
export async function loadProfileView(token: string, now = new Date()): Promise<ProfileView> {
  const link = await findLink(token);
  if (!link) return { state: "invalid" };
  const [t] = await getDb().select({ name: tenants.name }).from(tenants).where(eq(tenants.id, link.tenantId));
  const salon = t?.name ?? "";
  if (isExpired(link.expiresAt, now)) return { state: "expired", salon };
  const [c] = await withTenant(link.tenantId, (tx) =>
    tx
      .select({ name: clients.name, day: clients.birthDay, month: clients.birthMonth })
      .from(clients)
      .where(eq(clients.id, link.clientId)),
  );
  if (!c) return { state: "invalid" };
  const birthday = c.day && c.month ? `${String(c.day).padStart(2, "0")}/${String(c.month).padStart(2, "0")}` : "";
  return { state: "open", salon, name: c.name, birthday, saved: !!birthday };
}

/** Conta a tentativa deste IP na hora (atômico) e diz se passou do limite. */
async function overLimit(ip: string, now: Date): Promise<boolean> {
  const db = getDb();
  const [r] = await db
    .insert(profileLinkAttempts)
    .values({ ipHash: sha(`ip:${ip}`), hourStart: hourStart(now) })
    .onConflictDoUpdate({
      target: [profileLinkAttempts.ipHash, profileLinkAttempts.hourStart],
      set: { tries: sql`${profileLinkAttempts.tries} + 1` },
    })
    .returning({ tries: profileLinkAttempts.tries });
  // Limpeza barata: horas de ontem para trás não servem mais
  await db.delete(profileLinkAttempts).where(lt(profileLinkAttempts.hourStart, new Date(now.getTime() - 86_400_000)));
  return r.tries > PROFILE_MAX_TRIES;
}

/**
 * A cliente completou o cadastro pela página pública: grava nome e aniversário e marca o link como usado.
 * O link continua abrindo para corrigir até vencer. Dado só por estúdio (RLS) a partir do tenant do link.
 */
export async function saveProfile(
  token: string,
  input: { name: string; birthday: string },
  ip: string,
  now = new Date(),
): Promise<ActionResult> {
  try {
    if (await overLimit(ip, now)) return fail("LINK_RATE_LIMITED");
    const p = parseProfileInput(input);
    if (!p.ok) return fail("VALIDATION", p.field);
    const link = await findLink(token);
    if (!link) return fail("NOT_FOUND");
    if (isExpired(link.expiresAt, now)) return fail("EXPIRED");
    await withTenant(link.tenantId, async (tx) => {
      await tx
        .update(clients)
        .set({ name: p.name, birthDay: p.birthday.day, birthMonth: p.birthday.month })
        .where(eq(clients.id, link.clientId));
      await tx
        .update(clientProfileLinks)
        .set({ usedAt: now })
        .where(and(eq(clientProfileLinks.tokenHash, sha(token)), sql`${clientProfileLinks.usedAt} is null`));
    });
    return ok();
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "profile_save_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}
