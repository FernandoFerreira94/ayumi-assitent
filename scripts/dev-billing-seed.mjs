// Só para o banco LOCAL: põe uma conta num estado da cobrança para ver as telas sem passar pelo Mercado Pago.
// Uso: node scripts/dev-billing-seed.mjs <email> <estado>
// Estados: individual | empresa_2_3 | empresa_4_6 | empresa_7_10 | read_only | closed | reset
// O app precisa subir com BILLING_ENABLED=true para as telas aparecerem.
import { readFileSync } from "node:fs";
import postgres from "postgres";

const [email, state] = process.argv.slice(2);
const STATES = ["individual", "empresa_2_3", "empresa_4_6", "empresa_7_10", "read_only", "closed", "reset"];
if (!email || !STATES.includes(state)) {
  console.error(`uso: node scripts/dev-billing-seed.mjs <email> <${STATES.join("|")}>`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não configurada");
// Nunca em produção: só aceita banco na própria máquina
const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  throw new Error(`recusado: ${host} não é um banco local`);
}

const plans = JSON.parse(readFileSync(new URL("../src/features/billing/plans.json", import.meta.url), "utf8")).plans;
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const [row] = await sql`
    select m.tenant_id from "user" u join memberships m on m.user_id = u.id where lower(u.email) = lower(${email}) limit 1`;
  if (!row) throw new Error(`nenhuma conta local com o e-mail ${email}`);
  const tid = row.tenant_id;

  await sql.begin(async (tx) => {
    // Sempre recomeça do zero: sem assinatura e sem pós-cancelamento
    await tx`delete from billing_courtesy_grants where tenant_id = ${tid}`;
    await tx`delete from billing_payments where tenant_id = ${tid}`;
    await tx`delete from billing_subscriptions where tenant_id = ${tid}`;
    await tx`update tenants set read_only_since = null, purge_at = null, purge_warned_at = null, closed_at = null where id = ${tid}`;

    const plan = plans.find((p) => p.id === state);
    if (plan) {
      await tx`insert into billing_subscriptions
          (tenant_id, plan_id, interval, payment_method, status, amount_cents, current_period_end, next_payment_at)
        values (${tid}, ${plan.id}, 'month', 'card', 'active', ${plan.monthCents},
          now() + interval '30 days', now() + interval '30 days')`;
    } else if (state === "read_only") {
      await tx`insert into billing_subscriptions
          (tenant_id, plan_id, interval, payment_method, status, amount_cents, current_period_end, canceled_at)
        values (${tid}, 'individual', 'month', 'card', 'canceled', ${plans[0].monthCents},
          now() - interval '1 day', now() - interval '20 days')`;
      await tx`update tenants set read_only_since = now() - interval '1 day', purge_at = now() + interval '89 days' where id = ${tid}`;
    } else if (state === "closed") {
      await tx`update tenants set closed_at = now() where id = ${tid}`;
    }
  });
  console.log(`ok: ${email} agora está em "${state}"`);
} finally {
  await sql.end();
}
