import { isPlatformAdmin } from "@/features/admin/access";

type Env = Record<string, string | undefined>;

/** Liquid Glass: hoje só a conta admin vê. LIQUID_GLASS=off desliga; all abre para quem está logado. */
export function glassEnabled(userId: string | null | undefined, env: Env = process.env): boolean {
  if (!userId || env.LIQUID_GLASS === "off") return false;
  if (env.LIQUID_GLASS === "all") return true;
  return isPlatformAdmin(userId, env.ADMIN_USER_IDS ?? "");
}
