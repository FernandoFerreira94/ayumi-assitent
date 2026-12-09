// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { PaymentGateway } from "@/features/payments/gateway";
import { fakePort } from "../fake-port";

// Sessão do Better Auth substituída: quem está logado é escolhido aqui, o vínculo vem da tabela memberships
const session = { userId: "u-ro-A" };
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user: { id: session.userId, name: "Dona", email: "dona@teste.local" } }),
  getSession: async () => ({ user: { id: session.userId, name: "Dona", email: "dona@teste.local" } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/features/google/server", () => ({ syncAppointmentSafe: vi.fn(), revokeGoogleOfUser: vi.fn() }));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
}));
// Avisos do dono: só importa para quais estabelecimentos a rodada chama o núcleo
const noticeCalls = vi.hoisted(() => [] as string[]);
vi.mock("@/features/owner-notices/core", async (orig) => ({
  ...(await orig<typeof import("@/features/owner-notices/core")>()),
  runTenantNotices: async (_tx: unknown, tenantId: string) => {
    noticeCalls.push(tenantId);
    return { sent: 0, removed: 0, failed: 0, kinds: [] };
  },
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T15:00:00Z");

d("conta só para consulta: guarda de escrita e automações paradas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let RO: string; // em só consulta
  let OK: string; // normal
  const svc: Record<string, string> = {};
  const cli: Record<string, string> = {};

  const appt = async (t: string, startsAt: Date, status: string) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${t},${cli[t]},${svc[t]},${startsAt.toISOString()},${new Date(startsAt.getTime() + 3_600_000).toISOString()},8000,${status})
      returning id`
    )[0].id as string;
  const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-ro-%'`;
    [{ id: RO }] = await admin`insert into tenants (name, whatsapp_instance, read_only_since, purge_at)
      values ('Estúdio Consulta', 'inst-ro', ${new Date(now.getTime() - 86_400_000).toISOString()}, ${new Date(now.getTime() + 89 * 86_400_000).toISOString()}) returning id`;
    [{ id: OK }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio Normal', 'inst-ok') returning id`;
    for (const [t, tag, phone] of [
      [RO, "A", "+5511977770001"],
      [OK, "B", "+5511977770002"],
    ] as const) {
      await admin`insert into "user" (id, name, email) values (${"u-ro-" + tag}, ${tag}, ${`ro-${tag}@teste.local`})`;
      await admin`insert into memberships (user_id, tenant_id, role) values (${"u-ro-" + tag}, ${t}, 'owner')`;
      [{ id: svc[t] }] =
        await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${t},'Corte',60,8000) returning id`;
      [{ id: cli[t] }] =
        await admin`insert into clients (tenant_id,name,phone_e164) values (${t},'Bia Souza',${phone}) returning id`;
    }
  });
  afterAll(async () => admin.end());
  // Os estúdios são os mesmos em todos os testes; só o que cada um cria é apagado
  beforeEach(async () => {
    noticeCalls.length = 0;
    await admin`delete from client_ledger`;
    await admin`delete from payments_online`;
    await admin`delete from messages`;
    await admin`delete from expenses`;
    await admin`delete from recurring_expenses`;
    await admin`delete from appointments`;
    await admin`update tenants set closed_at = null, ai_enabled = false where id in ${admin([RO, OK])}`;
    await admin`update tenants set read_only_since = ${new Date(now.getTime() - 86_400_000).toISOString()} where id = ${RO}`;
  });

  it("escrita é barrada com ACCOUNT_READ_ONLY e a leitura continua; o estabelecimento normal escreve", async () => {
    const { requireWritableTenant, requireTenant, isTenantReadOnly } = await import("@/lib/tenant");
    const { createAppointment } = await import("@/features/appointments/actions");
    const { loadClientCard, createClient } = await import("@/features/clients/actions");

    session.userId = "u-ro-A";
    expect(await isTenantReadOnly(RO)).toBe(true);
    await expect(requireWritableTenant()).rejects.toMatchObject({
      code: "ACCOUNT_READ_ONLY",
      message: "Sua conta está só para consulta. Reative o plano para voltar a agendar.",
    });
    // a action devolve o erro do catálogo (a tela mostra o texto), não lança
    expect(await createAppointment(null, new FormData())).toEqual({ ok: false, code: "ACCOUNT_READ_ONLY" });
    expect(await createClient(null, new FormData())).toMatchObject({ ok: false, code: "ACCOUNT_READ_ONLY" });
    // leitura: agenda e clientes funcionam
    expect(await requireTenant()).toMatchObject({ tenantId: RO });
    expect(await loadClientCard(cli[RO])).toMatchObject({ ok: true });

    session.userId = "u-ro-B";
    expect(await isTenantReadOnly(OK)).toBe(false);
    expect((await requireWritableTenant()).tenantId).toBe(OK);
    // chega à validação do formulário (não foi barrado antes)
    expect(await createAppointment(null, new FormData())).toMatchObject({ ok: false });
  });

  it("conta encerrada (closed_at) também é só leitura", async () => {
    const { isTenantReadOnly } = await import("@/lib/tenant");
    await admin`update tenants set read_only_since = null, closed_at = now() where id = ${RO}`;
    expect(await isTenantReadOnly(RO)).toBe(true);
  });

  it("mensagem recebida no WhatsApp não gera resposta, IA nem registro", async () => {
    const { handleInbound } = await import("@/features/messaging/inbound");
    await admin`update tenants set ai_enabled = true where id = ${RO}`;
    await appt(RO, hours(20), "pending_confirmation");
    await admin`update appointments set reminder_sent_at = ${now.toISOString()} where tenant_id = ${RO}`;
    const sendText = vi.fn(async () => ({ id: "x" }));
    const classify = vi.fn(async () => null);
    const deps = { portFor: async () => fakePort({ sendText }), push: null, classify, now };
    const msg = { tenantId: RO, externalId: "m1", fromMe: false, phoneDigits: "5511977770001", text: "1" };

    expect(await handleInbound(msg, deps)).toEqual({ handled: false, reason: "tenant" });
    expect(sendText).not.toHaveBeenCalled();
    expect(classify).not.toHaveBeenCalled();
    expect((await admin`select count(*)::int as n from messages where tenant_id = ${RO}`)[0].n).toBe(0);
    expect((await admin`select status from appointments where tenant_id = ${RO}`)[0].status).toBe("pending_confirmation");

    // controle: o estabelecimento normal, com o mesmo cenário, responde
    await appt(OK, hours(20), "pending_confirmation");
    await admin`update appointments set reminder_sent_at = ${now.toISOString()} where tenant_id = ${OK}`;
    const r = await handleInbound({ ...msg, tenantId: OK, externalId: "m2", phoneDigits: "5511977770002" }, deps);
    expect(r).toMatchObject({ handled: true, intent: "confirm" });
    expect(sendText).toHaveBeenCalled();
  });

  it("abrir a agenda e o financeiro não escreve na conta só consulta", async () => {
    const { concludePastOnOpen } = await import("@/features/appointments/auto-done-run");
    const { launchRecurringOnOpen } = await import("@/features/finance/recurring-run");
    const rec = await import("@/features/finance/recurring");
    const { withTenant } = await import("@/db/client");
    const roAppt = await appt(RO, hours(-3), "confirmed");
    const okAppt = await appt(OK, hours(-3), "confirmed");
    await concludePastOnOpen(RO, now);
    await concludePastOnOpen(OK, now);
    expect((await admin`select status from appointments where id = ${roAppt}`)[0].status).toBe("confirmed");
    expect((await admin`select status from appointments where id = ${okAppt}`)[0].status).toBe("done");

    for (const t of [RO, OK])
      await withTenant(t, (tx) =>
        rec.createRecurring(
          tx,
          t,
          rec.recurringInput.parse({ name: "Aluguel", amount: "100,00", category: "aluguel", dueDay: 5 }),
          "2030-03",
        ),
      );
    await launchRecurringOnOpen(RO, now);
    await launchRecurringOnOpen(OK, now);
    const count = async (t: string) =>
      (await admin`select count(*)::int as n from expenses where tenant_id = ${t} and spent_on >= '2030-04-01'`)[0].n;
    expect(await count(OK)).toBe(1);
    expect(await count(RO)).toBe(0);
  });

  it("lembretes saem só para o estabelecimento normal", async () => {
    const { runReminders } = await import("@/features/reminders/run");
    await appt(RO, hours(5), "pending_confirmation");
    await appt(OK, hours(5), "pending_confirmation");
    const sentTo: string[] = [];
    const portFor = async (t: { instance: string | null }) => (fakePort({
      sendText: async (to: string) => (sentTo.push(`${t.instance}|${to}`), { id: `r${sentTo.length}` }),
    }));
    await runReminders(portFor, now, null);
    expect(sentTo.length).toBeGreaterThan(0);
    expect(sentTo.every((s) => s.startsWith("inst-ok|"))).toBe(true);
    expect((await admin`select count(*)::int as n from messages where tenant_id = ${RO}`)[0].n).toBe(0);
  });

  it("avisos ao dono não rodam para a conta só consulta", async () => {
    const { runOwnerNotices } = await import("@/features/owner-notices/run");
    await runOwnerNotices({ send: async () => undefined } as never, now);
    expect(noticeCalls).toEqual([OK]);
  });

  it("conclusão automática e despesas fixas pulam a conta só consulta", async () => {
    const { runAutoDone } = await import("@/features/appointments/auto-done-run");
    const { runRecurringExpenses } = await import("@/features/finance/recurring-run");
    const rec = await import("@/features/finance/recurring");
    const { withTenant } = await import("@/db/client");

    const roAppt = await appt(RO, hours(-3), "confirmed");
    const okAppt = await appt(OK, hours(-3), "confirmed");
    await runAutoDone(now);
    expect((await admin`select status from appointments where id = ${roAppt}`)[0].status).toBe("confirmed");
    expect((await admin`select status from appointments where id = ${okAppt}`)[0].status).toBe("done");

    for (const t of [RO, OK])
      await withTenant(t, (tx) =>
        rec.createRecurring(
          tx,
          t,
          rec.recurringInput.parse({ name: "Aluguel", amount: "100,00", category: "aluguel", dueDay: 5 }),
          "2030-03",
        ),
      );
    await runRecurringExpenses(now); // abril
    const count = async (t: string) =>
      (await admin`select count(*)::int as n from expenses where tenant_id = ${t} and spent_on >= '2030-04-01'`)[0].n;
    expect(await count(OK)).toBe(1);
    expect(await count(RO)).toBe(0);
  });

  it("sincronia de sinal ignora a conta só consulta e o link /p/[token] dá 404", async () => {
    const { runPaymentsSync } = await import("@/features/payments/sync-run");
    const ch = await import("@/features/payments/charges");
    const pp = await import("@/features/payments/pay-page");
    const { withTenant } = await import("@/db/client");

    const tokens: Record<string, string> = {};
    for (const t of [RO, OK]) {
      await admin`update tenants set deposit_mode = 'mercadopago' where id = ${t}`;
      await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
        values (${t},${"mp" + t.slice(0, 6)},'TEST-token','TG-r','TEST-pk',false,${new Date(now.getTime() + 100 * 86_400_000).toISOString()})`;
      const a = await appt(t, new Date("2030-04-10T17:00:00Z"), "pending_confirmation");
      await admin`update appointments set deposit_requested_cents = 3000 where id = ${a}`;
      tokens[t] = (await withTenant(t, (tx) => ch.openCharge(tx, a, now)))!.linkToken;
    }
    process.env.MP_ENABLED = "true";
    expect(await pp.loadPayView(tokens[OK], now)).not.toBeNull();
    expect(await pp.loadPayView(tokens[RO], now)).toBeNull();

    await runPaymentsSync({} as PaymentGateway, new Date("2030-04-05T12:00:00Z"));
    const status = async (t: string) =>
      (await admin`select status from payments_online where tenant_id = ${t}`)[0].status;
    expect(await status(OK)).toBe("expired");
    expect(await status(RO)).toBe("open");
    delete process.env.MP_ENABLED;
  });
});
