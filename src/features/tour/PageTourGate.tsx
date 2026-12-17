import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getSession } from "@/lib/session";
import { PageTour } from "./PageTour";
import type { PageTourId } from "./pages";

/**
 * Monta o tour de uma página só na primeira visita, e só depois do tour do app. `quiet`: a pessoa chegou com um
 * objetivo (folha, busca ou filtro pelo link); o tour espera a próxima visita.
 */
export async function PageTourGate({ id, quiet = false }: { id: PageTourId; quiet?: boolean }) {
  if (quiet) return null;
  const session = await getSession();
  if (!session) return null;
  const rows = await getDb().execute<{ due: boolean }>(
    sql`select tour_done_at is not null and not (${id}::text = any(page_tours_seen)) as due
        from memberships where user_id = ${session.user.id} limit 1`,
  );
  return rows[0]?.due ? <PageTour id={id} /> : null;
}
