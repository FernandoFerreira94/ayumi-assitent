/* eslint-disable react-hooks/rules-of-hooks -- `use` aqui é o callback de fixture do Playwright, não um hook do React */
import { createHmac, randomUUID } from "node:crypto";
import { test as base, expect } from "@playwright/test";
import postgres from "postgres";
import { perfilCompleto } from "./perfil-salao";

// Cria usuário + sessão direto no banco e injeta o cookie assinado do Better Auth.
export const test = base.extend<{
  tourDone: boolean;
  entradaFeita: boolean;
  perfilSalao: boolean;
  studioAddress: string;
  billing: "" | "empresa" | "read_only" | "closed";
}>({
  // A maioria dos testes já entra com a entrada e o tour vistos; o spec do tour liga com test.use({ tourDone: false })
  tourDone: [true, { option: true }],
  // Entrada (Horários/avisos) concluída e dados do salão preenchidos; primeiro-acesso.spec.ts desliga para testar a entrada
  entradaFeita: [true, { option: true }],
  perfilSalao: [true, { option: true }],
  // Endereço do estúdio (Ajustes > Mensagens): a prévia troca {mapa} por um link longo do Google Maps
  studioAddress: ["", { option: true }],
  // Estado de cobrança gravado direto no banco (só vale com BILLING_ENABLED=true, ver playwright.billing.config.ts):
  // "empresa" = assinatura ativa; "read_only" = cancelada há 1 dia, só consulta; "closed" = conta encerrada
  billing: ["", { option: true }],
  context: async ({ context, tourDone, entradaFeita, perfilSalao, studioAddress, billing }, use) => {
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    const uid = randomUUID();
    const token = randomUUID().replace(/-/g, "");
    await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'E2E', ${uid + "@e2e.test"}, true)`;
    await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${uid})`;
    const p = perfilSalao ? perfilCompleto("E2E") : { ownerName: null, businessPhone: null, segments: [] };
    const [{ id: tid }] = studioAddress
      ? await sql`insert into tenants (name, owner_name, business_phone, segments, address)
          values ('Estúdio E2E', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, ${studioAddress}) returning id`
      : await sql`insert into tenants (name, owner_name, business_phone, segments)
          values ('Estúdio E2E', ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
    await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at)
      values (${uid}, ${tid}, ${tourDone ? new Date() : null}, ${entradaFeita ? new Date() : null})`;
    if (billing === "empresa") {
      await sql`insert into billing_subscriptions
          (tenant_id, plan_id, interval, payment_method, status, amount_cents, current_period_end, next_payment_at)
        values (${tid}, 'empresa_2_3', 'month', 'card', 'active', 12990, now() + interval '30 days', now() + interval '30 days')`;
    } else if (billing === "read_only") {
      await sql`insert into billing_subscriptions
          (tenant_id, plan_id, interval, payment_method, status, amount_cents, canceled_at, current_period_end)
        values (${tid}, 'empresa_2_3', 'month', 'card', 'canceled', 12990, now() - interval '31 days', now() - interval '1 day')`;
      await sql`update tenants set read_only_since = now() - interval '1 day', purge_at = now() + interval '89 days' where id = ${tid}`;
    } else if (billing === "closed") {
      await sql`update tenants set closed_at = now() where id = ${tid}`;
    }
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
