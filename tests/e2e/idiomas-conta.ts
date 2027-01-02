import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { PAGE_TOURS } from "../../src/features/tour/pages";
import { perfilCompleto } from "./perfil-salao";

/** Contas fixas (estão em ADMIN_USER_IDS no playwright.config): só elas têm a chave dos idiomas nos testes. */
export async function entrarComo(
  context: BrowserContext,
  uid: string,
  { locale = null, entradaFeita = true }: { locale?: string | null; entradaFeita?: boolean } = {},
) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  const p = perfilCompleto("E2E");
  await sql`delete from "user" where id = ${uid}`;
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'E2E', ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${uid})`;
  const [tenant] = await sql`insert into tenants (name, owner_name, business_phone, segments)
    values ('Estúdio Idioma', ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
  const done = entradaFeita ? new Date() : null;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen, locale)
    values (${uid}, ${tenant!.id}, ${done}, ${done}, ${Object.keys(PAGE_TOURS)}, ${locale})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
}

export const cookieIdioma = (context: BrowserContext, value: string) =>
  context.addCookies([{ name: "bubbly_lang", value, url: "http://localhost:3100" }]);
