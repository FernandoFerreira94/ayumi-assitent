// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("multitenancy e agenda (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, svcA: string, cliA: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let schema: typeof import("@/db/schema");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    schema = await import("@/db/schema");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
    [{ id: svcA }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Alongamento',120,15000) returning id`;
    [{ id: cliA }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria','+5511999990000') returning id`;
  });
  afterAll(async () => admin.end());

  const appt = (start: string, end: string, status = "confirmed") => ({
    tenantId: A,
    clientId: cliA,
    serviceId: svcA,
    priceCents: 15000,
    startsAt: new Date(start),
    endsAt: new Date(end),
    status: status as "confirmed",
  });

  it("um estúdio não enxerga dados do outro", async () => {
    const asB = await withTenant(B, (tx) => tx.select().from(schema.clients));
    const asA = await withTenant(A, (tx) => tx.select().from(schema.clients));
    expect(asB).toHaveLength(0);
    expect(asA).toHaveLength(1);
  });

  it("toda tabela com tenant_id tem RLS forçada e policy por estúdio; memberships fora do alcance do app", async () => {
    // Trava para tabela nova: esquecer a RLS deixaria um salão ver o dado de outro
    const rows = await admin<{ table: string; rls: boolean; forced: boolean; policies: number }[]>`
      select c.relname as table, c.relrowsecurity as rls, c.relforcerowsecurity as forced,
             (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'memberships'
        and exists (select 1 from information_schema.columns k
                    where k.table_schema = 'public' and k.table_name = c.relname and k.column_name = 'tenant_id')`;
    expect(rows.length).toBeGreaterThan(20);
    // billing_*, wa_usage e wa_usage_alerts: só o dono do banco grava (webhook e worker); app_user no máximo lê, então a RLS não é forçada
    const isBilling = (t: string) => t.startsWith("billing_") || t === "wa_usage" || t === "wa_usage_alerts";
    expect(rows.filter((r) => !isBilling(r.table) && (!r.rls || !r.forced || r.policies === 0)).map((r) => r.table)).toEqual([]);
    const billing = rows.filter((r) => isBilling(r.table));
    expect(billing.length).toBeGreaterThan(0);
    expect(billing.filter((r) => !r.rls).map((r) => r.table)).toEqual([]);
    const writers = await admin<{ table_name: string }[]>`
      select distinct table_name from information_schema.role_table_grants
      where grantee = 'app_user' and (table_name like 'billing\_%' or table_name in ('wa_usage', 'wa_usage_alerts')) and privilege_type <> 'SELECT'`;
    expect(writers).toEqual([]);
    const [{ can }] = await admin`select has_table_privilege('app_user', 'memberships', 'select') as can`;
    expect(can).toBe(false);
  });

  it("sem estúdio ativo não retorna nada", async () => {
    const rows = await withTenant("00000000-0000-0000-0000-000000000000", (tx) => tx.select().from(schema.clients));
    expect(rows).toHaveLength(0);
  });

  it("não deixa gravar dado em nome de outro estúdio", async () => {
    await expect(
      withTenant(B, (tx) => tx.insert(schema.clients).values({ tenantId: A, name: "X", phoneE164: "+5511888880000" })),
    ).rejects.toThrow();
  });

  it("telefone duplicado no mesmo estúdio é recusado", async () => {
    await expect(
      withTenant(A, (tx) =>
        tx.insert(schema.clients).values({ tenantId: A, name: "Outra", phoneE164: "+5511999990000" }),
      ),
    ).rejects.toThrow();
  });

  it("impede agendamentos sobrepostos, mas permite colado e cancelado", async () => {
    await withTenant(A, (tx) =>
      tx.insert(schema.appointments).values(appt("2026-11-10T13:00:00Z", "2026-11-10T15:00:00Z")),
    );
    await expect(
      withTenant(A, (tx) =>
        tx.insert(schema.appointments).values(appt("2026-11-10T14:00:00Z", "2026-11-10T16:00:00Z")),
      ),
    ).rejects.toThrow();
    await withTenant(A, (tx) =>
      tx.insert(schema.appointments).values(appt("2026-11-10T15:00:00Z", "2026-11-10T16:00:00Z")),
    );
    await withTenant(A, (tx) =>
      tx.insert(schema.appointments).values(appt("2026-11-10T13:30:00Z", "2026-11-10T14:00:00Z", "cancelled")),
    );
  });
});

d("clientes (núcleo)", () => {
  it("cadastra, recusa telefone repetido e busca por nome/telefone", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertClient, searchClients } = await import("@/features/clients/core");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio C') returning id`;
    await admin.end();

    const a = await withTenant(T, (tx) => insertClient(tx, T, { name: "Ana Souza", phone: "+5511911112222" }));
    expect(a.ok).toBe(true);
    const dup = await withTenant(T, (tx) => insertClient(tx, T, { name: "Outra", phone: "+5511911112222" }));
    expect(dup).toMatchObject({ ok: false, code: "PHONE_EXISTS", field: "phone" });
    expect(await withTenant(T, (tx) => searchClients(tx, "ana"))).toHaveLength(1);
    expect(await withTenant(T, (tx) => searchClients(tx, "(11) 91111"))).toHaveLength(1);
    expect(await withTenant(T, (tx) => searchClients(tx, "zzz"))).toHaveLength(0);
  });

  it("conta só as clientes do salão, sem as anonimizadas", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertClient, countClients } = await import("@/features/clients/core");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    const [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
    await withTenant(A, (tx) => insertClient(tx, A, { name: "Ana", phone: "+5511911110001" }));
    const bia = await withTenant(A, (tx) => insertClient(tx, A, { name: "Bia", phone: "+5511911110002" }));
    await withTenant(B, (tx) => insertClient(tx, B, { name: "Cris", phone: "+5511911110003" }));
    if (!bia.ok) throw new Error("insert");
    await admin`update clients set anonymized_at = now() where id = ${bia.data.id}`;
    await admin.end();

    expect(await withTenant(A, (tx) => countClients(tx))).toBe(1);
    expect(await withTenant(B, (tx) => countClients(tx))).toBe(1);
  });
});

d("agendamentos (núcleo)", () => {
  it("cria, bloqueia horário ocupado, lista o dia e calcula o previsto", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertAppointment, listDay, forecastCents, setStatus } = await import("@/features/appointments/core");
    const { dayRange } = await import("@/lib/dates");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio D') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',90,12000) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511900001111') returning id`;
    await admin.end();

    const base = { clientId: C, serviceId: S, date: "2026-11-12" };
    const a = await withTenant(T, (tx) => insertAppointment(tx, T, { ...base, time: "09:00" }));
    expect(a.ok).toBe(true);
    const clash = await withTenant(T, (tx) => insertAppointment(tx, T, { ...base, time: "10:00" }));
    expect(clash).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    const b = await withTenant(T, (tx) => insertAppointment(tx, T, { ...base, time: "10:30" }));
    expect(b.ok).toBe(true);

    let rows = await withTenant(T, (tx) => listDay(tx, dayRange("2026-11-12")));
    expect(rows.map((r) => r.clientName)).toEqual(["Bia", "Bia"]);
    expect(forecastCents(rows)).toBe(24000);
    expect(await withTenant(T, (tx) => listDay(tx, dayRange("2026-11-13")))).toHaveLength(0);

    if (!a.ok) throw new Error("unreachable");
    await withTenant(T, (tx) => setStatus(tx, a.data.id, "cancelled"));
    rows = await withTenant(T, (tx) => listDay(tx, dayRange("2026-11-12")));
    expect(rows).toHaveLength(1);
    expect(forecastCents(rows)).toBe(12000);
  });
});

d("agendamento com vários serviços e desconto", () => {
  it("soma duração e valor, aplica o desconto e lista os nomes juntos", async () => {
    const { withTenant } = await import("@/db/client");
    const { editAppointment, insertAppointment, listDay } = await import("@/features/appointments/core");
    const { dayRange } = await import("@/lib/dates");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio M') returning id`;
    const [{ id: S1 }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,buffer_min) values (${T},'Escova',60,8000,10) returning id`;
    const [{ id: S2 }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,buffer_min) values (${T},'Hidratação',30,7000,15) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511900003333') returning id`;

    const a = await withTenant(T, (tx) =>
      insertAppointment(tx, T, {
        clientId: C,
        serviceIds: [S1, S2],
        date: "2026-11-12",
        time: "09:00",
        discount: { kind: "pct", value: 10 },
      }),
    );
    if (!a.ok) throw new Error(a.code);
    const [row] = await withTenant(T, (tx) => listDay(tx, dayRange("2026-11-12")));
    expect(row!.serviceName).toBe("Escova + Hidratação");
    expect(row!.priceCents).toBe(13500);
    expect((row!.endsAt.getTime() - row!.startsAt.getTime()) / 60_000).toBe(90);
    // Um intervalo só, o maior
    expect((row!.blockedUntil.getTime() - row!.endsAt.getTime()) / 60_000).toBe(15);
    const [saved] =
      await admin`select service_id, discount_kind, discount_value, discount_cents from appointments where id=${a.data.id}`;
    expect(saved).toMatchObject({ service_id: S1, discount_kind: "pct", discount_value: 10, discount_cents: 1500 });

    // Serviço pausado ou de outro estúdio não entra
    const bad = await withTenant(T, (tx) =>
      insertAppointment(tx, T, {
        clientId: C,
        serviceIds: [S1, "00000000-0000-4000-8000-000000000000"],
        date: "2026-11-13",
        time: "09:00",
      }),
    );
    expect(bad).toMatchObject({ ok: false, code: "VALIDATION" });

    // Escolher um serviço só na edição deixa só ele, com o valor cheio
    const e = await withTenant(T, (tx) =>
      editAppointment(tx, T, a.data.id, { date: "2026-11-12", time: "09:00", serviceId: S1, single: true }),
    );
    expect(e.ok).toBe(true);
    const [after] = await withTenant(T, (tx) => listDay(tx, dayRange("2026-11-12")));
    expect(after!.serviceName).toBe("Escova");
    expect(after!.priceCents).toBe(8000);
    await admin.end();
  });
});

d("expediente (núcleo)", () => {
  it("usa o padrão sem configuração e grava/lê o que foi salvo", async () => {
    const { withTenant } = await import("@/db/client");
    const { getHours, saveHours } = await import("@/features/hours/core");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio H') returning id`;
    await admin.end();

    const def = await withTenant(T, (tx) => getHours(tx));
    expect(def[0]).toBeNull();
    expect(def[1]).toEqual({ opens: "09:00", closes: "18:00" });

    const week = [
      null,
      { opens: "10:00", closes: "16:00", breakStart: null, breakEnd: null },
      { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" },
      null,
      null,
      null,
      null,
    ];
    await withTenant(T, (tx) => saveHours(tx, T, week));
    expect(await withTenant(T, (tx) => getHours(tx))).toEqual(week);
    await expect(
      withTenant(T, (tx) =>
        saveHours(tx, T, [null, { opens: "12:00", closes: "10:00" }, null, null, null, null, null]),
      ),
    ).rejects.toThrow();
  });
});

d("sincronização com o Google (porta simulada)", () => {
  it("cria, atualiza, apaga e não trava quando o Google falha", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertAppointment, setStatus } = await import("@/features/appointments/core");
    const { syncAppointment } = await import("@/features/google/sync");
    const { GoogleAuthError, GoogleApiError } = await import("@/features/google/calendar");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio G') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511900002222') returning id`;
    const eventOf = async (id: string) =>
      (await admin`select google_event_id as e from appointments where id=${id}`)[0].e;

    const calls: string[] = [];
    const port = {
      createEvent: async () => (calls.push("create"), "evt-1"),
      updateEvent: async (id: string) => void calls.push(`update:${id}`),
      deleteEvent: async (id: string) => void calls.push(`delete:${id}`),
    };
    const a = await withTenant(T, (tx) =>
      insertAppointment(tx, T, { clientId: C, serviceId: S, date: "2026-11-12", time: "09:00" }),
    );
    if (!a.ok) throw new Error("setup");
    const id = a.data.id;

    expect(await withTenant(T, (tx) => syncAppointment(tx, null, id))).toBe("skipped");
    expect(await withTenant(T, (tx) => syncAppointment(tx, port, id))).toBe("synced");
    expect(await eventOf(id)).toBe("evt-1");
    expect(await withTenant(T, (tx) => syncAppointment(tx, port, id))).toBe("synced");
    await withTenant(T, (tx) => setStatus(tx, id, "cancelled"));
    expect(await withTenant(T, (tx) => syncAppointment(tx, port, id))).toBe("synced");
    expect(await eventOf(id)).toBeNull();
    expect(calls).toEqual(["create", "update:evt-1", "delete:evt-1"]);

    await withTenant(T, (tx) => setStatus(tx, id, "confirmed"));
    const auth = {
      ...port,
      createEvent: async () => {
        throw new GoogleAuthError("401");
      },
    };
    const down = {
      ...port,
      createEvent: async () => {
        throw new GoogleApiError("500");
      },
    };
    expect(await withTenant(T, (tx) => syncAppointment(tx, auth, id))).toBe("auth");
    expect(await withTenant(T, (tx) => syncAppointment(tx, down, id))).toBe("failed");
    expect(await eventOf(id)).toBeNull();
    await admin.end();
  });
});

d("pendências (núcleo)", () => {
  it("separa o que fechar, confirmar e mandar ao Google", async () => {
    const { withTenant } = await import("@/db/client");
    const { listPendencias, countPendencias } = await import("@/features/appointments/pendencias");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio P') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511900003333') returning id`;
    const mk = (start: string, end: string, status: string, ev: string | null) =>
      admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,google_event_id) values (${T},${C},${S},${start},${end},10000,${status},${ev})`;
    const now = new Date("2026-11-10T15:00:00Z");
    await mk("2026-11-10T10:00:00Z", "2026-11-10T11:00:00Z", "confirmed", "e1"); // passou → fechar
    await mk("2026-11-10T12:00:00Z", "2026-11-10T13:00:00Z", "done", "e2"); // concluído → nada
    await mk("2026-11-11T10:00:00Z", "2026-11-11T11:00:00Z", "pending_confirmation", "e3"); // confirmar
    await mk("2026-11-12T10:00:00Z", "2026-11-12T11:00:00Z", "confirmed", null); // sem Google
    await mk("2026-11-13T10:00:00Z", "2026-11-13T11:00:00Z", "cancelled", null); // cancelado → nada
    const [{ professional_id: prof }] =
      await admin`select professional_id from appointments where tenant_id = ${T} limit 1`;
    await admin.end();

    const withG = await withTenant(T, (tx) => listPendencias(tx, now, [prof]));
    expect([withG.toClose.length, withG.toConfirm.length, withG.unsynced.length]).toEqual([1, 1, 1]);
    expect(countPendencias(withG)).toBe(3);
    const noG = await withTenant(T, (tx) => listPendencias(tx, now, []));
    expect(noG.unsynced).toHaveLength(0);
  });
});

d("bloqueios e pausas (núcleo)", () => {
  it("bloqueia vagas, recusa conflito nos dois sentidos e remove", async () => {
    const { withTenant } = await import("@/db/client");
    const { insertAppointment } = await import("@/features/appointments/core");
    const { insertBlock, listBlocks, removeBlock } = await import("@/features/blocks/core");
    const { dayRange } = await import("@/lib/dates");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio B2') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511900004444') returning id`;
    await admin.end();
    const date = "2026-11-12";

    const b = await withTenant(T, (tx) => insertBlock(tx, T, { date, start: "12:00", end: "13:00", reason: "Almoço" }));
    expect(b.ok).toBe(true);
    // agendar em cima do bloqueio é recusado; encostar é permitido
    expect(
      await withTenant(T, (tx) => insertAppointment(tx, T, { clientId: C, serviceId: S, date, time: "12:30" })),
    ).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(
      (await withTenant(T, (tx) => insertAppointment(tx, T, { clientId: C, serviceId: S, date, time: "13:00" }))).ok,
    ).toBe(true);
    // bloquear em cima de agendamento é recusado
    expect(await withTenant(T, (tx) => insertBlock(tx, T, { date, start: "13:30", end: "14:00" }))).toMatchObject({
      ok: false,
      code: "HAS_APPOINTMENTS",
    });

    expect(await withTenant(T, (tx) => listBlocks(tx, dayRange(date)))).toHaveLength(1);
    if (!b.ok) throw new Error("setup");
    expect((await withTenant(T, (tx) => removeBlock(tx, b.data.id))).ok).toBe(true);
    expect(await withTenant(T, (tx) => removeBlock(tx, b.data.id))).toMatchObject({ ok: false });
    expect(
      (await withTenant(T, (tx) => insertAppointment(tx, T, { clientId: C, serviceId: S, date, time: "12:00" }))).ok,
    ).toBe(true);
  });
});

d("lembretes (núcleo)", () => {
  it("manda uma vez, não repete, devolve à fila se falhar e para se estiver offline", async () => {
    const { withTenant } = await import("@/db/client");
    const { sendReminders } = await import("@/features/reminders/core");
    const { MessagingOfflineError, MessagingTransientError } = await import("@/features/messaging/port");
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio R') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511900005555') returning id`;
    const mk = (start: string, end: string, status: string) =>
      admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status) values (${T},${C},${S},${start},${end},10000,${status})`;
    const now = new Date("2026-11-10T15:00:00Z");
    await mk("2026-11-11T10:00:00Z", "2026-11-11T11:00:00Z", "confirmed"); // dentro de 24h → manda
    await mk("2026-11-13T10:00:00Z", "2026-11-13T11:00:00Z", "confirmed"); // longe → não
    await mk("2026-11-11T12:00:00Z", "2026-11-11T13:00:00Z", "cancelled"); // cancelado → não
    await mk("2026-11-10T10:00:00Z", "2026-11-10T11:00:00Z", "confirmed"); // já passou → não

    const sent: string[] = [];
    const ok = fakePort({
      sendText: async (to: string, t: string) => {
        sent.push(`${to}|${t}`);
        return { id: `m${sent.length}` };
      },
    });
    expect(await withTenant(T, (tx) => sendReminders(tx, ok, now))).toEqual({ sent: 1, failed: 0, offline: false });
    expect(sent[0]).toContain("+5511900005555|Oi! Passando para lembrar");
    // segunda rodada: nada novo
    expect(await withTenant(T, (tx) => sendReminders(tx, ok, now))).toEqual({ sent: 0, failed: 0, offline: false });

    // novo agendamento; falha temporária devolve à fila e a próxima rodada envia
    await mk("2026-11-11T14:00:00Z", "2026-11-11T15:00:00Z", "pending_confirmation");
    const flaky = fakePort({
      sendText: async () => {
        throw new MessagingTransientError("500");
      },
    });
    expect(await withTenant(T, (tx) => sendReminders(tx, flaky, now))).toEqual({ sent: 0, failed: 1, offline: false });
    expect(await withTenant(T, (tx) => sendReminders(tx, ok, now))).toMatchObject({ sent: 1, failed: 0 });

    // offline: marca e para
    await mk("2026-11-11T11:00:00Z", "2026-11-11T11:30:00Z", "confirmed");
    await mk("2026-11-11T13:00:00Z", "2026-11-11T14:00:00Z", "confirmed");
    const off = fakePort({
      sendText: async () => {
        throw new MessagingOfflineError("401");
      },
    });
    expect(await withTenant(T, (tx) => sendReminders(tx, off, now))).toEqual({ sent: 0, failed: 2, offline: true });
    expect(await withTenant(T, (tx) => sendReminders(tx, ok, now))).toMatchObject({ sent: 2 });
    await admin.end();
  });

  it("respeita a antecedência configurada pelo estúdio", async () => {
    const { withTenant } = await import("@/db/client");
    const { sendReminders, getReminderHours, saveMessageSettings } = await import("@/features/reminders/core");
    const texts = {
      first: true,
      fullName: false,
      bookingTemplate: null,
      reminderTemplate: null,
      secondTemplate: null,
      rescheduleOn: true,
      rescheduleOfferAuto: true,
      rescheduleTemplate: null,
      cancelTemplate: null,
      packageLine: true,
    };
    const admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    const [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio H') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511900006666') returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status) values (${T},${C},${S},'2026-11-11T10:00:00Z','2026-11-11T11:00:00Z',10000,'confirmed')`;
    const now = new Date("2026-11-10T15:00:00Z"); // faltam 19h
    const ok = fakePort({ sendText: async () => ({ id: null }) });

    expect(await withTenant(T, getReminderHours)).toBe(24);
    await withTenant(T, (tx) => saveMessageSettings(tx, T, { hours: 2, secondHours: 1, ...texts }));
    expect(await withTenant(T, getReminderHours)).toBe(2);
    expect(await withTenant(T, (tx) => sendReminders(tx, ok, now))).toMatchObject({ sent: 0 }); // 19h > 2h
    await withTenant(T, (tx) => saveMessageSettings(tx, T, { hours: 24, secondHours: 3, ...texts }));
    expect(await withTenant(T, (tx) => sendReminders(tx, ok, now))).toMatchObject({ sent: 1 });
    await admin.end();
  });
});
