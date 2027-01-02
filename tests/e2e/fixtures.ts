/* eslint-disable react-hooks/rules-of-hooks -- `use` aqui é o callback de fixture do Playwright, não um hook do React */
import { createHmac, randomUUID } from "node:crypto";
import { test as base, expect } from "@playwright/test";
import postgres from "postgres";
import { PAGE_TOURS } from "../../src/features/tour/pages";
import { perfilCompleto } from "./perfil-salao";
import { semPilula } from "./sem-pilula";

/** Para os logins criados direto no banco que abrem uma página com tour. */
export const PAGE_TOUR_IDS = Object.keys(PAGE_TOURS);

// Cria usuário + sessão direto no banco e injeta o cookie assinado do Better Auth.
export const test = base.extend<{
  tourDone: boolean;
  pageToursDone: boolean;
  entradaFeita: boolean;
  perfilSalao: boolean;
  pilula: boolean;
  studioAddress: string;
  plano: "individual" | "empresa";
  conta: string;
}>({
  // A maioria dos testes já entra com a entrada e o tour vistos; o spec do tour liga com test.use({ tourDone: false })
  tourDone: [true, { option: true }],
  // Tours das páginas já vistos; tour-paginas.spec.ts desliga
  pageToursDone: [true, { option: true }],
  // Entrada (Horários/avisos) concluída e dados do salão preenchidos; primeiro-acesso.spec.ts desliga para testar a entrada
  entradaFeita: [true, { option: true }],
  perfilSalao: [true, { option: true }],
  // Pílula "Últimas ações" desligada (ver sem-pilula.ts); o spec dela liga com test.use({ pilula: true })
  pilula: [false, { option: true }],
  // Endereço do estúdio (Ajustes > Mensagens): a prévia troca {mapa} por um link longo do Google Maps
  studioAddress: ["", { option: true }],
  // A vaga segue o plano da conta (Individual = 1 pessoa): os testes de equipe partem do Empresa; equipe.spec testa o Individual
  plano: ["empresa", { option: true }],
  // Login de id fixo (contas com chave, como DUET): recomeça do zero a cada teste; o arquivo roda um teste por vez
  conta: ["", { option: true }],
  context: async ({ context, conta, tourDone, pageToursDone, entradaFeita, perfilSalao, pilula, studioAddress, plano }, use) => {
    if (!pilula) await semPilula(context);
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    const uid = conta || randomUUID();
    const token = randomUUID().replace(/-/g, "");
    await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'E2E', ${uid + "@e2e.test"}, true) on conflict (id) do nothing`;
    if (conta) await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${uid})`;
    await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${uid})`;
    const p = perfilSalao ? perfilCompleto("E2E") : { ownerName: null, businessPhone: null, segments: [] };
    const [{ id: tid }] = studioAddress
      ? await sql`insert into tenants (name, owner_name, business_phone, segments, address)
          values ('Estúdio E2E', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, ${studioAddress}) returning id`
      : await sql`insert into tenants (name, owner_name, business_phone, segments)
          values ('Estúdio E2E', ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
    await sql`update tenants set plan = ${plano} where id = ${tid}`;
    const seen = pageToursDone ? PAGE_TOUR_IDS : [];
    await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
      values (${uid}, ${tid}, ${tourDone ? new Date() : null}, ${entradaFeita ? new Date() : null}, ${seen})`;
    await sql.end();
    const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
    await context.addCookies([
      {
        name: "better-auth.session_token",
        value: encodeURIComponent(`${token}.${sig}`),
        domain: "localhost",
        path: "/",
      },
    ]);
    // CSP em vigor: qualquer violação acusada pelo navegador derruba o teste (recurso externo fora da lista)
    const cspViolations: string[] = [];
    context.on("console", (m) => {
      if (m.text().includes("Content Security Policy")) cspViolations.push(m.text());
    });
    await use(context);
    expect(cspViolations, "violação de CSP (next.config.ts)").toEqual([]);
  },
});
export { expect };
