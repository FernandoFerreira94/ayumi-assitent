"use server";

import { isEmailAllowed } from "@/lib/allowed-emails";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireSession } from "@/lib/session";
import { createOwnStudio } from "./invite-accept";
import { hasMembershipRow, membershipOf } from "./membership";

/**
 * Botão "Criar meu estabelecimento" de /sem-acesso. Só para login sem vínculo nenhum: profissional desativado continua
 * ligado ao estabelecimento (uma pessoa, um vínculo) e volta quando for reativado. Nunca apaga a conta.
 */
export async function startOwnStudio(): Promise<ActionResult<{ to: string }>> {
  const { user } = await requireSession();
  try {
    if (await membershipOf(user.id)) return ok({ to: "/agenda" });
    if ((await hasMembershipRow(user.id)) || !isEmailAllowed(user.email)) return fail("NOT_ALLOWED");
    await createOwnStudio({ id: user.id, name: user.name });
    return ok({ to: "/entrar" });
  } catch {
    return fail("UNKNOWN");
  }
}
