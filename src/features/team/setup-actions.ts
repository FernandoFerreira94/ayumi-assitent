"use server";

/** Primeiro acesso do profissional: tudo vale só para a agenda ligada ao login de quem chama. */
import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { professionals } from "@/db/schema";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { writableOrReadOnly } from "@/lib/writable";
import { phoneTaken } from "./core";
import { isSalonPhone } from "./invite-send";
import { membersOf } from "./membership";
import { ownAgendaId } from "./permissions";
import { cleanFullName, mobileE164, validateMyProfile, validatePix, type MyProfileInput, type Pix } from "./profile";

async function professional() {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const id = ownAgendaId(me);
  return id ? ok({ tenantId: me.tenantId, id }) : fail("FORBIDDEN");
}

/** Avisa a dona no celular. Falha no aviso não desfaz o que foi salvo. */
async function tellOwner(tenantId: string, title: string) {
  const push = pushFromEnv();
  if (!push) return;
  try {
    const owners = new Set((await membersOf(tenantId)).filter((m) => m.role === "owner").map((m) => m.userId));
    await withTenant(tenantId, (tx) => sendToAll(tx, push, { title, body: "", url: "/equipe", tag: "equipe" }, owners));
  } catch (e) {
    log("warn", "team_setup_push_failed", errCode(e));
  }
}

export async function saveMyProfile(input: MyProfileInput): Promise<ActionResult> {
  const who = await professional();
  if (!who.ok) return who;
  const valid = validateMyProfile(input, todayStr());
  if (!valid.ok) return valid;
  const { tenantId, id } = who.data;
  try {
    const rows = await withTenant(tenantId, (tx) =>
      tx.update(professionals).set(valid.data).where(eq(professionals.id, id)).returning({ id: professionals.id }),
    );
    return rows.length ? ok() : fail("NOT_FOUND");
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Meu perfil: a profissional corrige o próprio nome e telefone. O telefone tem de ser de gente: não pode ser o de
 * outra pessoa da equipe nem o do estabelecimento (o convite e os avisos vão por ele).
 */
export async function saveMyContact(input: { fullName: string; phone: string }): Promise<ActionResult> {
  const who = await professional();
  if (!who.ok) return who;
  const fullName = cleanFullName(input.fullName);
  if (!fullName) return fail("VALIDATION", "fullName");
  const phone = mobileE164(input.phone);
  if (!phone) return fail("VALIDATION", "phone");
  const { tenantId, id } = who.data;
  try {
    if (await isSalonPhone(tenantId, phone)) return fail("PHONE_IS_SALON", "phone");
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult> => {
      if (await phoneTaken(tx, phone, id)) return fail("PHONE_IN_TEAM", "phone");
      const rows = await tx
        .update(professionals)
        .set({ fullName, phoneE164: phone })
        .where(eq(professionals.id, id))
        .returning({ id: professionals.id });
      return rows.length ? ok() : fail("NOT_FOUND");
    });
    if (!res.ok) return res;
    revalidatePath("/perfil");
    revalidatePath("/equipe");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function saveMyPix(input: Pix): Promise<ActionResult> {
  const who = await professional();
  if (!who.ok) return who;
  const valid = validatePix(input);
  if (!valid.ok) return valid;
  const { type, key, holder } = valid.data;
  const { tenantId, id } = who.data;
  try {
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult<{ changed: boolean; name: string }>> => {
      const [before] = await tx
        .select({ name: professionals.displayName, method: professionals.payoutMethod, key: professionals.payoutDetails })
        .from(professionals)
        .where(eq(professionals.id, id))
        .for("update");
      if (!before) return fail("NOT_FOUND");
      await tx
        .update(professionals)
        .set({ payoutMethod: "pix", payoutDetails: key, pixKeyType: type, payoutHolder: holder })
        .where(eq(professionals.id, id));
      return ok({ changed: before.method !== "pix" || before.key !== key, name: before.name });
    });
    if (!res.ok) return res;
    if (res.data.changed) await tellOwner(tenantId, `${res.data.name} atualizou a chave Pix`);
    revalidatePath("/equipe");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function finishSetup(): Promise<ActionResult> {
  const who = await professional();
  if (!who.ok) return who;
  const { tenantId, id } = who.data;
  try {
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult<{ joined: string | null }>> => {
      const [done] = await tx
        .update(professionals)
        .set({ setupDoneAt: new Date() })
        .where(and(eq(professionals.id, id), isNull(professionals.setupDoneAt)))
        .returning({ name: professionals.displayName });
      if (done) return ok({ joined: done.name });
      const [mine] = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.id, id));
      return mine ? ok({ joined: null }) : fail("NOT_FOUND");
    });
    if (!res.ok) return res;
    if (res.data.joined) await tellOwner(tenantId, `${res.data.joined} entrou na equipe`);
    revalidatePath("/", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
