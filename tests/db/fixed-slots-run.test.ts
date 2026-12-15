// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PushPayload, PushPort } from "@/features/push/port";

const synced = vi.hoisted(() => [] as string[]);
vi.mock("@/features/google/server", () => ({
  syncAppointmentSafe: async (_t: string, id: string) => {
    synced.push(id);
    return "off";
  },
}));

const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// createAppointment lê o filtro de profissional do cookie
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Domingo bem no futuro, mesmo calendário de fixed-slots.test.ts
const NOW = new Date("2031-12-14T12:00:00Z");

d("robô do horário fixo (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let run: typeof import("@/features/fixed-slots/run");
  let pk: typeof import("@/features/wallet/packages");
  let withTenant: typeof import("@/db/client").withTenant;
  let toInstant: typeof import("@/lib/dates").toInstant;
  let todayStr: typeof import("@/lib/dates").todayStr;
  let addDays: typeof import("@/lib/dates").addDays;
  let weekdayOf: typeof import("@/features/hours/slots").weekdayOf;
  let sent: { endpoint: string; payload: PushPayload }[];
  const port: PushPort = {
    send: async (sub, payload) => {
      sent.push({ endpoint: sub.endpoint, payload });
    },
  };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ toInstant, todayStr, addDays } = await import("@/lib/dates"));
    ({ weekdayOf } = await import("@/features/hours/slots"));
    run = await import("@/features/fixed-slots/run");
    pk = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(() => {
    sent = [];
    synced.length = 0;
  });
  afterAll(async () => admin.end());

  /** Estúdio novo com um horário fixo de sexta 18:00 (pacote de `sessions`) ainda sem nada marcado. */
  async function studio(sessions = 8, { today = "2031-12-14", weekday = 5 } = {}) {
    const [{ id: T }] = await admin`insert into tenants (name) values ('Studio Robô') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    const [{ id: C }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana Souza') returning id`;
    for (const open of [0, 1, 2, 3, 4, 5, 6])
      await admin`insert into working_hours (tenant_id, weekday, opens, closes) values (${T}, ${open}, '09:00', '20:00')`;
    const endpoint = `https://push.test/fixo-${T}`;
    await admin`insert into "user" (id, name, email) values (${endpoint}, 'Dono', ${`${T}@fixo.test`})`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},${endpoint},${endpoint},'k','a')`;
    const { pkg, templateId } = await withTenant(T!, async (tx) => {
      const templateId = (await pk.createTemplate(tx, T!, {
        kind: "sessions",
        name: `Pacote ${sessions}`,
        serviceIds: [S!],
        sessionsPaid: null,
        sessionsTotal: sessions,
        priceCents: sessions * 8000,
        startsOn: null,
        endsOn: null,
        maxClients: null,
      }))!;
      const r = await pk.sellPackage(tx, {
        tenantId: T!,
        clientId: C!,
        templateId,
        method: "pix",
        today,
      });
      if (!r.ok) throw new Error(r.reason);
      return { pkg: r.clientPackageId, templateId };
    });
    const [{ id: slot }] = await admin`insert into fixed_slots
      (tenant_id, client_id, client_package_id, service_ids, weekday, time, every_weeks, starts_on)
      values (${T}, ${C}, ${pkg}, ${[S!]}::uuid[], ${weekday}, '18:00', 1, ${today}) returning id`;
    const appts = async () =>
      (await admin`select id from appointments where fixed_slot_id = ${slot} order by starts_at`).map((r) => r.id);
    const pushes = () => sent.filter((s) => s.endpoint === endpoint).map((s) => s.payload);
    return { T: T!, S: S!, C: C!, pkg, templateId, slot: slot!, appts, pushes };
  }

  it("marca a janela, sincroniza o Google e pula estúdio só consulta ou encerrado", async () => {
    const a = await studio();
    const readOnly = await studio();
    const closed = await studio();
    await admin`update tenants set read_only_since = now() where id = ${readOnly.T}`;
    await admin`update tenants set closed_at = now() where id = ${closed.T}`;
    const out = await run.runFixedSlots(NOW, port);
    expect(out.created).toBeGreaterThanOrEqual(4);
    const ids = await a.appts();
    expect(ids).toHaveLength(4);
    expect(synced).toEqual(expect.arrayContaining(ids));
    expect(await readOnly.appts()).toHaveLength(0);
    expect(await closed.appts()).toHaveLength(0);
    expect(a.pushes()).toEqual([]);
  });

  it("erro num horário fixo conta em failed e não para os outros", async () => {
    const broken = await studio();
    await admin`update services set active = false where id = ${broken.S}`;
    const ok = await studio();
    const out = await run.runFixedSlots(NOW, port);
    expect(out.failed).toBeGreaterThanOrEqual(1);
    expect(await broken.appts()).toHaveLength(0);
    expect(await ok.appts()).toHaveLength(4);
  });

  it("avisa o dono uma vez por dia não marcado e uma vez quando o pacote acaba", async () => {
    const a = await studio(2);
    await admin`insert into blocks (tenant_id, starts_at, ends_at, reason)
      values (${a.T}, ${toInstant("2032-01-02", "17:00")}, ${toInstant("2032-01-02", "20:00")}, 'Folga')`;
    await run.runFixedSlots(NOW, port);
    expect(a.pushes()).toEqual([
      {
        title: "Horário fixo de Ana bateu",
        body: "Sex 02/01 18:00 está bloqueada (folga). Não marquei esse dia.",
        url: `/clientes?c=${a.C}&fixo=1`,
        tag: "fixo-miss",
      },
      {
        title: "Pacote de Ana acabou",
        body: expect.stringMatching(/^O horário fixo de sexta 18:00 continua\. As próximas entram como "a pagar", R\$\s100,00\.$/),
        url: `/clientes?c=${a.C}&renovar=${a.templateId}`,
        tag: "fixo-renovar",
      },
    ]);
    sent = [];
    await run.runFixedSlots(NOW, port);
    expect(a.pushes()).toEqual([]);
  });

  /**
   * Para vender de novo: datas perto de hoje (a validade do pacote novo conta do dia real). A série cai no dia da
   * semana de amanhã, então a janela tem sempre 4 datas.
   */
  const nearStudio = (sessions: number) => {
    const today = todayStr();
    return studio(sessions, { today, weekday: weekdayOf(addDays(today, 1)) });
  };

  /** Série toda marcada com um pacote de 2: os 2 últimos horários ficaram "a pagar". */
  async function spent() {
    const a = await nearStudio(2);
    await run.runFixedSlots(new Date(), null);
    session.tenantId = a.T;
    const linked = async () =>
      (await admin`select client_package_id from appointments where fixed_slot_id = ${a.slot} order by starts_at`).map(
        (r) => r.client_package_id,
      );
    expect(await linked()).toEqual([a.pkg, a.pkg, null, null]);
    return { ...a, linked };
  }

  it("renovar pela venda do pacote passa a série para o pacote novo", async () => {
    const a = await spent();
    const { sellPackageAction } = await import("@/features/wallet/actions");
    const r = await sellPackageAction({ clientId: a.C, templateId: a.templateId, method: "pix" });
    if (!r.ok) throw new Error(r.code);
    const fresh = r.data.clientPackageId;
    expect(await a.linked()).toEqual([a.pkg, a.pkg, fresh, fresh]);
    expect((await admin`select client_package_id from fixed_slots where id = ${a.slot}`)[0]!.client_package_id).toBe(fresh);
  });

  it("renovar vendendo dentro do agendar: o horário marcado leva a 1ª sessão e a série o resto", async () => {
    const a = await nearStudio(1);
    session.tenantId = a.T;
    await run.runFixedSlots(new Date(), null);
    const { createAppointment } = await import("@/features/appointments/actions");
    const [{ id: templateId }] = await admin`insert into package_templates
      (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents)
      select tenant_id, kind, 'Pacote 3', service_id, service_ids, 3, 24000 from package_templates where id = ${a.templateId}
      returning id`;
    const fd = new FormData();
    const fields = {
      clientId: a.C,
      serviceIds: a.S,
      date: addDays(todayStr(), 3),
      time: "10:00",
      packageSale: JSON.stringify({ templateId, mode: "full", via: "paid", method: "pix", priceCents: 24000 }),
    };
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    const r = await createAppointment(null, fd);
    if (!r.ok) throw new Error(r.code);
    const [booked] = await admin`select client_package_id from appointments where id = ${r.data.id}`;
    const fresh = booked!.client_package_id;
    expect(fresh).not.toBeNull();
    const series = await admin`select client_package_id from appointments where fixed_slot_id = ${a.slot} order by starts_at`;
    expect(series.map((x) => x.client_package_id)).toEqual([a.pkg, fresh, fresh, null]);
  });

  it("sem push configurado marca do mesmo jeito", async () => {
    const a = await studio(1);
    await run.runFixedSlots(NOW, null);
    expect(await a.appts()).toHaveLength(4);
  });
});
