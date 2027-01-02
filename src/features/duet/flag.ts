import { isPlatformAdmin } from "@/features/admin/access";

type Env = Record<string, string | undefined>;

/**
 * Casca do Duet (topo com mascote, barra com conversa, menu que empurra a página).
 * `DUET=on` vale para todos, `off` para ninguém, uma lista de ids só para eles; sem a variável, as contas da plataforma.
 */
export function duetEnabled(userId: string | null | undefined, env: Env = process.env): boolean {
  const chave = env.DUET?.trim();
  if (!userId || chave === "off") return false;
  if (chave === "on") return true;
  // Mesma leitura de lista das contas da plataforma: ids separados por vírgula
  return isPlatformAdmin(userId, chave || (env.ADMIN_USER_IDS ?? ""));
}
