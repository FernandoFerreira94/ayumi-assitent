import "server-only";
import { and, asc, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients } from "@/db/schema";
import { clientScope, scopeFor } from "@/features/clients/scope";
import { formatDuration, normalizeName } from "@/features/services/catalog";
import { listServices } from "@/features/services/core";
import { servicesForProfessional } from "@/features/services/team-core";
import { canOpenPath } from "@/features/team/access";
import type { Actor } from "@/features/team/permissions";
import { formatBRL } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";

/** Um cliente ou serviço achado pela lupa: o que a linha mostra e a tela que ela abre. */
export type Found = { id: string; title: string; subtitle: string; href: string };
export type FoundData = { clients: Found[]; services: Found[] };

/** Com texto, só os melhores de cada; sem texto (a pessoa tocou no filtro), o começo da lista. */
const TYPED = 8;
const LISTED = 20;

const ACCENTS = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const PLAIN = "aaaaaeeeeiiiiooooouuuucn";
/** Nome sem acento e sem maiúscula, como `normalizeName` faz com o que foi digitado. */
const plainName: SQL = sql`translate(lower(${clients.name}), ${ACCENTS}, ${PLAIN})`;

async function findClients(tx: Tx, me: Actor, q: string): Promise<Found[]> {
  const term = q.replace(/[%_\\]/g, "\\$&");
  const digits = q.replace(/\D/g, "");
  const rows = await tx
    .select({ id: clients.id, name: clients.name, phone: clients.phoneE164, instagram: clients.instagram })
    .from(clients)
    .where(
      and(
        isNull(clients.anonymizedAt),
        // Profissional: só as dela, como na lista de Clientes
        clientScope(await scopeFor(tx, me)),
        q
          ? or(
              sql`${plainName} like ${`%${term}%`}`,
              digits.length >= 3 ? sql`${clients.phoneE164} like ${`%${digits}%`}` : undefined,
              sql`lower(${clients.instagram}) like ${`%${term.replace(/^@/, "")}%`}`,
            )
          : undefined,
      ),
    )
    // Quem começa com o que foi escrito vem antes de quem só contém
    .orderBy(sql`case when ${plainName} like ${`${term}%`} then 0 else 1 end`, asc(clients.name))
    .limit(q ? TYPED : LISTED);
  return rows.map((c) => ({
    id: c.id,
    title: c.name,
    subtitle: phoneLabel(c.phone) || (c.instagram ? `@${c.instagram}` : "Sem WhatsApp"),
    href: `/clientes?c=${c.id}`,
  }));
}

async function findServices(tx: Tx, me: Actor, q: string): Promise<Found[]> {
  const own = me.role === "professional";
  if (!canOpenPath(me.role, own ? "/meus-servicos" : "/servicos")) return [];
  // Profissional: o que ela faz, com o preço dela
  const all = own ? (me.professionalId ? await servicesForProfessional(tx, me.professionalId) : []) : await listServices(tx);
  return all
    .filter((s) => !q || normalizeName(s.name).includes(q))
    .slice(0, q ? TYPED : LISTED)
    .map((s) => ({
      id: s.id,
      title: s.name,
      subtitle: `${formatDuration(s.durationMin)} · ${s.priceFrom ? "a partir de " : ""}${formatBRL(s.priceCents)}`,
      href: own ? "/meus-servicos" : `/servicos?q=${encodeURIComponent(s.name)}`,
    }));
}

/** Clientes e serviços que a lupa mostra para quem está logado. O texto procurado não é guardado nem vai para o log. */
export async function searchData(tx: Tx, me: Actor, query: string): Promise<FoundData> {
  const q = normalizeName(query);
  return { clients: await findClients(tx, me, q), services: await findServices(tx, me, q) };
}
