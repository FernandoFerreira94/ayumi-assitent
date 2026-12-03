// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Sino "não respondeu" e Painel "Para chamar": a profissional vê só os atendimentos dela (`ownAgendaId`);
 * dona e gerente, o salão todo como antes.
 */
d("não respondeu e Para chamar por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let listNoReplies: typeof import("@/features/reminders/no-reply").listNoReplies;
  let loadDashboard: typeof import("@/features/dashboard/data").loadDashboard;
  const now = new Date();
  const iso = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();
  const ymd = (days: number) => iso(days).slice(0, 10);

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ listNoReplies } = await import("@/features/reminders/no-reply"));
    ({ loadDashboard } = await import("@/features/dashboard/data"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Chamar " + Date.now()}) returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,return_days) values (${T},'Unha',60,5000,15) returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    const tail = String(Date.now()).slice(-7);
    const client = async (name: string, n: number) =>
      (
        await admin`insert into clients (tenant_id,name,phone_e164) values (${T},${name},${`+55119${tail}${n}`}) returning id`
      )[0].id as string;
    const appt = (
      cli: string,
      prof: string,
      startDays: number,
      status: string,
      extra: { due?: string; noReply?: boolean } = {},
    ) =>
      admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status,return_due_on,no_reply_at,reminder_sent_at)
        values (${T},${cli},${svc},${prof},${iso(startDays)},${iso(startDays)}::timestamptz + interval '1 hour',5000,${status},
          ${extra.due ?? null},${extra.noReply ? iso(-0.1) : null},${extra.noReply ? iso(-0.2) : null})`;
    // Não respondeu: uma da Ana e uma da Bia, amanhã
    await appt(await client("Sem resposta Ana", 1), ana, 1, "pending_confirmation", { noReply: true });
    await appt(await client("Sem resposta Bia", 2), bia, 1.1, "pending_confirmation", { noReply: true });
    // Para chamar: última visita concluída com a Ana e com a Bia, retorno vencendo
    await appt(await client("Retorno Ana", 3), ana, -20, "done", { due: ymd(-2) });
    await appt(await client("Retorno Bia", 4), bia, -20.1, "done", { due: ymd(-1) });
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const names = (rows: { clientName?: string; name?: string }[]) => rows.map((r) => r.clientName ?? r.name).sort();

  it("sino: Ana só a dela; sem profissional (dona e gerente), as duas", async () => {
    expect(names(await withTenant(T, (tx) => listNoReplies(tx, now, ana)))).toEqual(["Sem resposta Ana"]);
    expect(names(await withTenant(T, (tx) => listNoReplies(tx, now)))).toEqual([
      "Sem resposta Ana",
      "Sem resposta Bia",
    ]);
  });

  it("Painel Para chamar: Bia só a dela; dona e gerente, as duas", async () => {
    const today = ymd(0);
    expect(names((await loadDashboard(T, today, bia)).due)).toEqual(["Retorno Bia"]);
    expect(names((await loadDashboard(T, today)).due)).toEqual(["Retorno Ana", "Retorno Bia"]);
    expect(names((await loadDashboard(T, today, undefined, false)).due)).toEqual(["Retorno Ana", "Retorno Bia"]);
  });
});
