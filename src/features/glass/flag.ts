import { isPlatformAdmin } from "@/features/admin/access";

type Env = Record<string, string | undefined>;

/** Liquid Glass vale para todos, inclusive quem visita (login e link). `LIQUID_GLASS=off` volta ao visual antigo. */
export function glassForVisitors(env: Env = process.env): boolean {
  return env.LIQUID_GLASS !== "off";
}

export function glassEnabled(userId: string | null | undefined, env: Env = process.env): boolean {
  return !!userId && glassForVisitors(env);
}

/** Mudança de visual que o dono ainda não aprovou: só a conta WebCode vê, por cima do vidro que todos já têm. */
export function glassPreview(userId: string | null | undefined, env: Env = process.env): boolean {
  return glassEnabled(userId, env) && isPlatformAdmin(userId!, env.ADMIN_USER_IDS ?? "");
}
