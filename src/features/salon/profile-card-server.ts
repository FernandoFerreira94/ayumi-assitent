import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { salonWeek } from "@/features/public-booking/public";
import { hoursLines } from "@/features/public-booking/salon-info";
import { maskPhone } from "@/lib/phone";
import type { ProfileCard } from "./profile-card";
import type { Segment } from "./schema";

/** Lê o cartão de visita do estabelecimento de quem está logado. */
export async function loadProfileCard(tenantId: string): Promise<ProfileCard> {
  const [t] = await getDb()
    .select({
      ownerName: tenants.ownerName,
      name: tenants.name,
      segments: tenants.segments,
      phone: tenants.businessPhone,
      address: tenants.address,
      instagram: tenants.instagram,
      slug: tenants.publicSlug,
      on: tenants.publicBookingOn,
      readOnlySince: tenants.readOnlySince,
      closedAt: tenants.closedAt,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const week = await withTenant(tenantId, salonWeek);
  return {
    ownerName: t?.ownerName ?? null,
    name: t?.name ?? "",
    segments: (t?.segments ?? []) as Segment[],
    phone: t?.phone ? maskPhone(t.phone.replace(/^\+55/, "")) : null,
    address: t?.address ?? null,
    instagram: t?.instagram?.replace(/^@/, "") || null,
    hours: hoursLines(week),
    slug: t?.on && !t.readOnlySince && !t.closedAt ? t.slug : null,
  };
}
