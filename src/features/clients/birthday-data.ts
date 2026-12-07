import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { phoneLabel } from "@/lib/phone";
import { listBirthdays } from "./birthday";
import { giftTextResolver, type Gift } from "./birthday-gift";
import { congratsText } from "./birthday-text";

/** Quantos dias à frente o chip do Painel mostra (hoje + os seguintes). */
export const BIRTHDAY_DAYS = 7;

export type BirthdayItem = {
  id: string;
  name: string;
  /** Formatado para a conversa; "" = sem telefone (aparece sem botão de parabéns) */
  phone: string;
  date: string;
  /** Texto pronto; null = sem telefone */
  congrats: string | null;
  /** Presente que o parabéns oferece (oferta ligada e ainda livre); null = sem presente */
  gift: Gift | null;
};

/** Aniversariantes de hoje e dos próximos dias, já com o parabéns pronto para quem tem WhatsApp. */
export async function loadBirthdays(tenantId: string, today: string): Promise<BirthdayItem[]> {
  const [{ list, giftFor }, [salon]] = await Promise.all([
    withTenant(tenantId, async (tx) => ({
      list: await listBirthdays(tx, today, BIRTHDAY_DAYS),
      giftFor: await giftTextResolver(tx, tenantId, today),
    })),
    getDb().select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)),
  ]);
  return list.map((b) => {
    const gift = b.phoneE164 ? giftFor(b.id) : null;
    return {
      id: b.id,
      name: b.name,
      phone: phoneLabel(b.phoneE164),
      date: b.date,
      congrats: b.phoneE164 ? congratsText(b.name, salon?.name ?? "", gift ?? undefined) : null,
      gift,
    };
  });
}
