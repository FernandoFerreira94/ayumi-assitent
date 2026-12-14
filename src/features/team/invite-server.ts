import "server-only";
import { sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { INVITE_COOKIE, hashInviteToken, isInviteToken, type InviteState } from "./invite";
import type { Bond } from "./terms";

export type InvitePreview = {
  salon: string;
  role: "admin" | "professional" | "reception";
  professionalName: string | null;
  /** E-mail para o qual o convite foi feito (null = qualquer conta) */
  email: string | null;
  profession: string | null;
  bond: Bond | null;
  state: Exclude<InviteState, "invalid">;
};

/**
 * O que a página pública do convite mostra. Roda sem salão ativo (a pessoa nem tem conta): lê pela função
 * `team_invite_preview` (SECURITY DEFINER), que devolve só nome do salão, papel, nome da profissional e estado.
 */
export async function teamInvitePreview(token: string): Promise<InvitePreview | null> {
  if (!isInviteToken(token)) return null;
  const rows = await getDb().execute<{
    tenant_name: string;
    role: InvitePreview["role"];
    professional_name: string | null;
    state: InvitePreview["state"];
    email: string | null;
    profession: string | null;
    bond: Bond | null;
  }>(sql`select * from team_invite_preview(${hashInviteToken(token)})`);
  const r = rows[0];
  if (!r) return null;
  const { role, state, email, profession, bond } = r;
  return { salon: r.tenant_name, role, professionalName: r.professional_name, state, email, profession, bond };
}

/** Token do convite guardado no cookie (com o formato certo); null se não há. */
export async function inviteFromCookie(): Promise<string | null> {
  const v = (await cookies()).get(INVITE_COOKIE)?.value;
  return v && isInviteToken(v) ? v : null;
}
