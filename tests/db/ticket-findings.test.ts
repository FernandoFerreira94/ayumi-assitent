// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { FindingsDeps } from "@/features/chamados/agente/findings";
import type { TicketFacts } from "@/features/chamados/agente/rules";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("conferências de um chamado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/chamados/agente/findings");
  let store: typeof import("@/features/suporte-ia/store");
  let getDb: typeof import("@/db/client").getDb;
  let deps: FindingsDeps;
  let A = "";
  let B = "";
  let OWNER = "";
  let PRO = "";
  const services = new Map<string, string>();
  let hour = 0;
  let phones = 0;
  const now = new Date("2026-11-09T15:00:00Z");
  const PHONE = "+5512992183333";
  const HOUR = 3_600_000;

  const facts = (over: Partial<TicketFacts> = {}): TicketFacts => ({
    id: "00000000-0000-0000-0000-000000000001",
    number: 1042,
    tenantId: A,
    phone: PHONE,
    openedBy: null,
    source: "whatsapp",
    reason: null,
    title: "Dúvida",
    ...over,
  });

  type Appt = {
    tenant?: string;
    hoursAhead?: number;
    status?: string;
    reminded?: boolean;
    booked?: boolean;
    optedOut?: boolean;
    nudged?: boolean;
    noPhone?: boolean;
  };
  /** Cada horário numa hora diferente, para não bater na trava de sobreposição. */
  async function appointment(o: Appt = {}): Promise<string> {
    const tenant = o.tenant ?? A;
    const c = { id: await client(tenant, o) };
    const start = new Date(now.getTime() + (o.hoursAhead ?? 24 + ++hour * 2) * HOUR);
    const [a] = await admin`insert into appointments
      (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status,
       reminder_sent_at, booking_sent_at, nudge_sent_at)
      values (${tenant}, ${c.id}, ${services.get(tenant)!}, ${start}, ${new Date(start.getTime() + HOUR)},
        10000, ${o.status ?? "pending_confirmation"}, ${o.reminded ? now : null}, ${o.booked ? now : null},
        ${o.nudged ? now : null})
      returning id`;
    return a!.id as string;
  }

  async function client(tenant: string, o: Pick<Appt, "optedOut" | "noPhone"> = {}): Promise<string> {
    const phone = o.noPhone ? null : `+55119${String(70000000 + ++phones)}`;
    const [c] = await admin`insert into clients (tenant_id, name, phone_e164, opted_out_at)
      values (${tenant}, 'Bia', ${phone}, ${o.optedOut ? now : null}) returning id`;
    return c!.id as string;
  }

  async function salon(name: string): Promise<string> {
    const [t] = await admin`insert into tenants (name) values (${name}) returning id`;
    const [s] = await admin`insert into services (tenant_id, name, duration_min, price_cents)
      values (${t!.id}, 'Gel', 60, 10000) returning id`;
    services.set(t!.id, s!.id);
    return t!.id as string;
  }

  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR);

  const fail = (appointmentId: string, reason = "offline", kind = "booking", tenant = A, lastAt = now) =>
    admin`insert into message_send_failures (tenant_id, appointment_id, kind, reason, first_at, last_at)
      values (${tenant}, ${appointmentId}, ${kind}, ${reason}, ${lastAt}, ${lastAt})`;

  const resendable = () => mod.resendableBookings(getDb(), A, now);

  async function user(id: string, tenant: string, role: string, phone: string | null = null) {
    await admin`insert into "user" (id, name, email) values (${id}, 'Teste', ${`${id}@t.test`})`;
    const [p] = await admin`insert into professionals (tenant_id, display_name) values (${tenant}, 'Ana') returning id`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id, phone_e164)
      values (${id}, ${tenant}, ${role}, ${p!.id}, ${phone})`;
  }

  async function cleanup() {
    await admin`delete from bolha_contacts where right(phone, 8) = ${PHONE.slice(-8)}`;
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'tf-%'`;
  }

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    mod = await import("@/features/chamados/agente/findings");
    store = await import("@/features/suporte-ia/store");
    ({ getDb } = await import("@/db/client"));
    deps = { waState: async () => "open", account: store.dbToolDeps().account };
  });
  beforeEach(async () => {
    await cleanup();
    hour = 0;
    services.clear();
    A = await salon("Salão A");
    B = await salon("Salão B");
    OWNER = `tf-owner-${A}`;
    PRO = `tf-pro-${A}`;
    await user(OWNER, A, "owner");
    await user(PRO, A, "professional");
  });
  afterAll(async () => {
    await cleanup();
    await admin.end();
  });

  it("chamado sem salão não confere nada", async () => {
    expect(await mod.collectFindings(facts({ tenantId: null }), now, deps)).toBeNull();
  });

  it("falha do salão B não aparece no A: só conta em outros salões", async () => {
    await fail(await appointment({ tenant: B }), "offline", "booking", B);
    await fail(await appointment(), "quota", "reminder");
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    expect(r.failures).toMatchObject({ ok: true, items: [{ kind: "reminder", reason: "quota", count: 1 }] });
    expect(r.resendable).toEqual({ ok: true, count: 0 });
    expect(r.otherSalons).toEqual({ ok: true, failing24h: 1 });
  });

  it("a falha que já saiu não vale, menos o lembrete recusado", async () => {
    await fail(await appointment({ booked: true }), "offline", "booking");
    await fail(await appointment({ reminded: true }), "offline", "reminder");
    await fail(await appointment({ reminded: true }), "rejected", "reminder");
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    expect(r.failures).toMatchObject({ ok: true, items: [{ kind: "reminder", reason: "rejected", count: 1 }] });
  });

  it("falha parada há mais de 48 h fica de fora", async () => {
    await fail(await appointment(), "offline", "booking", A, ago(49));
    await fail(await appointment(), "transient", "reminder", A, ago(47));
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    expect(r.failures).toMatchObject({ ok: true, items: [{ kind: "reminder", reason: "transient", count: 1 }] });
  });

  it("o 2º aviso vale enquanto não saiu, ou se foi recusado", async () => {
    await fail(await appointment(), "transient", "nudge");
    await fail(await appointment({ nudged: true }), "offline", "nudge");
    await fail(await appointment({ nudged: true }), "rejected", "nudge");
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    const items = r.failures.ok ? r.failures.items.map((i) => `${i.kind}:${i.reason}:${i.count}`).sort() : [];
    expect(items).toEqual(["nudge:rejected:1", "nudge:transient:1"]);
  });

  it("outros salões: cada um conta uma vez, só desconexão e instabilidade das últimas 24 h", async () => {
    const C = await salon("Salão C");
    const D = await salon("Salão D");
    const of = async (tenant: string, reason: string, lastAt = now) =>
      fail(await appointment({ tenant }), reason, "booking", tenant, lastAt);
    await of(A, "offline");
    await of(B, "offline");
    await of(B, "transient");
    await of(C, "offline", ago(25));
    await of(D, "quota");
    await of(D, "rejected");
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    expect(r.otherSalons).toEqual({ ok: true, failing24h: 1 });
  });

  it("mensagens: só as que saíram deste salão nas últimas 48 h", async () => {
    const clientA = await client(A);
    const clientB = await client(B);
    const message = (delivery: string | null, o: { tenant?: string; direction?: string; hours?: number } = {}) => {
      const tenant = o.tenant ?? A;
      return admin`insert into messages (tenant_id, client_id, direction, kind, body, delivery, created_at)
        values (${tenant}, ${tenant === A ? clientA : clientB}, ${o.direction ?? "out"}, 'reminder', 'oi',
          ${delivery}, ${ago(o.hours ?? 1)})`;
    };
    for (const delivery of [null, "sent", "delivered", "read", "failed", "pending"]) await message(delivery);
    await message("delivered", { direction: "in" });
    await message("delivered", { hours: 49 });
    await message("delivered", { tenant: B });
    await message("failed", { tenant: B });
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    expect(r.messages48h).toEqual({ ok: true, sent: 4, delivered: 2, failed: 1 });
  });

  it("lembretes: os valores do salão do chamado", async () => {
    await admin`update tenants set first_reminder = false, reminder_hours = 12, second_reminder_hours = null,
      booking_notice = false where id = ${A}`;
    const r = (await mod.collectFindings(facts(), now, deps))!.findings;
    expect(r.reminders).toEqual({ ok: true, first: false, hours: 12, secondHours: null, bookingNotice: false });
  });

  it.each([
    ["lança", (): Promise<never> => Promise.reject(new Error("caiu"))],
    ["passa de 5 s", (): Promise<never> => new Promise<never>(() => {})],
  ])(
    "waState que %s vira não conferido e as outras conferências continuam",
    async (_, waState) => {
      const r = (await mod.collectFindings(facts(), now, { ...deps, waState }))!.findings;
      expect(r.whatsapp).toEqual({ ok: false });
      expect(r.reminders.ok && r.messages48h.ok && r.failures.ok && r.google.ok && r.otherSalons.ok).toBe(true);
    },
    15_000,
  );

  it("dona que abriu no app vê a conta", async () => {
    const r = (await mod.collectFindings(facts({ openedBy: OWNER, phone: null, source: "app" }), now, deps))!;
    expect(r.provenOwner).toBe(true);
    expect(r.findings.account).toMatchObject({ ok: true, status: "teste", readOnly: false, closed: false });
  });

  it("profissional que abriu recebe skipped, sem nenhum valor da assinatura", async () => {
    await admin`insert into bolha_contacts (phone, tenant_id, verified_email_at) values (${PHONE}, ${A}, ${now})`;
    const r = (await mod.collectFindings(facts({ openedBy: PRO, source: "app" }), now, deps))!;
    expect(r.provenOwner).toBe(false);
    expect(r.findings.account).toEqual({ ok: true, skipped: "nao_e_a_dona" });
  });

  it("telefone comercial igual ao do chamado não comprova a dona", async () => {
    await admin`update tenants set business_phone = ${PHONE} where id = ${A}`;
    const r = (await mod.collectFindings(facts(), now, deps))!;
    expect(r.provenOwner).toBe(false);
    expect(r.findings.account).toEqual({ ok: true, skipped: "nao_e_a_dona" });
  });

  it("telefone do login da dona comprova, mesmo sem o nono dígito", async () => {
    await admin`update memberships set phone_e164 = ${PHONE} where user_id = ${OWNER}`;
    expect((await mod.collectFindings(facts({ phone: "+551292183333" }), now, deps))!.provenOwner).toBe(true);
  });

  it("telefone do login de uma profissional não comprova", async () => {
    await admin`update memberships set phone_e164 = ${PHONE} where user_id = ${PRO}`;
    expect((await mod.collectFindings(facts(), now, deps))!.provenOwner).toBe(false);
  });

  it("contato que confirmou o e-mail da dona deste salão comprova", async () => {
    await admin`insert into bolha_contacts (phone, tenant_id, verified_email_at) values (${PHONE}, ${A}, ${now})`;
    expect((await mod.collectFindings(facts(), now, deps))!.provenOwner).toBe(true);
  });

  it("contato verificado para outro salão, ou sem verificação, não comprova", async () => {
    await admin`insert into bolha_contacts (phone, tenant_id, verified_email_at) values (${PHONE}, ${B}, ${now})`;
    expect((await mod.collectFindings(facts(), now, deps))!.provenOwner).toBe(false);
    await admin`update bolha_contacts set tenant_id = ${A}, verified_email_at = null where phone = ${PHONE}`;
    expect((await mod.collectFindings(facts(), now, deps))!.provenOwner).toBe(false);
  });

  it("trocar o salão do contato derruba a verificação; escolher o mesmo mantém", async () => {
    await admin`insert into bolha_contacts (phone, tenant_id, verified_email_at) values (${PHONE}, ${B}, ${now})`;
    await store.setContactTenant(PHONE, B);
    expect((await store.getContactLink(PHONE)).verified).toBe(true);
    await store.setContactTenant(PHONE, A);
    expect(await store.getContactLink(PHONE)).toEqual({ tenantId: A, verified: false });
    expect((await mod.collectFindings(facts(), now, deps))!.provenOwner).toBe(false);
  });

  it("Google: só a conexão da profissional ligada a quem abriu", async () => {
    await admin`insert into account (id, "accountId", "providerId", "userId", "refreshToken", "createdAt", "updatedAt")
      values (${`tf-acc-${A}`}, 'g', 'google', ${PRO}, 'cifrado', now(), now())`;
    await admin`update tenants set google_sync_error = 'reconnect' where id = ${A}`;
    const of = async (openedBy: string) =>
      (await mod.collectFindings(facts({ openedBy, source: "app" }), now, deps))!.findings.google;
    const mine = { ok: true, of: "quem_abriu", lastSyncAt: null };
    expect(await of(PRO)).toEqual({ ...mine, connected: true, error: "reconnect" });
    expect(await of(OWNER)).toEqual({ ...mine, connected: false, error: null });
  });

  it("reenvio aceita falha por desconexão, instabilidade e saldo, os 10 horários mais próximos", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const id = await appointment(i === 0 ? { status: "confirmed" } : {});
      await fail(id, ["offline", "transient", "quota"][i % 3]);
      ids.push(id);
    }
    expect(await resendable()).toEqual(ids.slice(0, 10));
  });

  it.each([
    ["horário passado", { hoursAhead: -2 }, "offline"],
    ["cancelado", { status: "cancelled" }, "offline"],
    ["número recusado", {}, "rejected"],
    ["já lembrado", { reminded: true }, "offline"],
    ["confirmação que já saiu", { booked: true }, "offline"],
    ["cliente com SAIR", { optedOut: true }, "offline"],
    ["cliente sem telefone", { noPhone: true }, "offline"],
  ] as const)("reenvio recusa %s", async (_, over, reason) => {
    await fail(await appointment(over), reason);
    expect(await resendable()).toEqual([]);
  });

  it.each(["booking_notice = false", "read_only_since = now()", "closed_at = now()"])(
    "reenvio recusa o salão com %s",
    async (change) => {
      await fail(await appointment());
      expect(await resendable()).toHaveLength(1);
      await admin.unsafe(`update tenants set ${change} where id = '${A}'`);
      expect(await resendable()).toEqual([]);
    },
  );
});
