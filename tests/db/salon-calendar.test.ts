// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// O Google de verdade não entra: cada token tem a "agenda" dele em memória e as chamadas ficam anotadas.
type Ev = { summary: string; attendeeEmail?: string; startsAt: Date };
const cal: Record<string, Map<string, Ev>> = {};
const calls: { token: string; op: "create" | "update" | "delete"; id: string; summary?: string }[] = [];
let failing = new Set<string>();
let seq = 0;
vi.mock("@/features/google/calendar", async (orig) => ({
  ...(await orig<typeof import("@/features/google/calendar")>()),
  googleCalendar: (token: string) => {
    const mine = (cal[token] ??= new Map());
    const guard = () => {
      if (failing.has(token)) throw new Error("google fora do ar");
    };
    return {
      createEvent: async (e: Ev) => {
        guard();
        const id = `${token}-ev${++seq}`;
        mine.set(id, e);
        calls.push({ token, op: "create", id, summary: e.summary });
        return id;
      },
      updateEvent: async (id: string, e: Ev) => {
        guard();
        mine.set(id, e);
        calls.push({ token, op: "update", id, summary: e.summary });
      },
      deleteEvent: async (id: string) => {
        guard();
        mine.delete(id);
        calls.push({ token, op: "delete", id });
      },
    };
  },
  googleCalendarReader: (token: string) => ({
    listEvents: async () =>
      [...(cal[token] ?? new Map()).entries()].map(([id, e]) => ({
        id,
        title: e.summary,
        startsAt: e.startsAt,
        endsAt: new Date(e.startsAt.getTime() + 3_600_000),
      })),
  }),
}));

// Guarda contra conexão aninhada: com a transação do salão aberta, nada pode pegar outra conexão do pool (com 10
// sincronizações ao mesmo tempo o pool travaria). Contas e tokens são lidos antes de abrir a transação.
// Por fluxo assíncrono (AsyncLocalStorage): duas sincronizações em paralelo não se confundem.
const nested: string[] = [];
vi.mock("@/db/client", async (orig) => {
  const m = await orig<typeof import("@/db/client")>();
  const { AsyncLocalStorage } = await import("node:async_hooks");
  const inTx = new AsyncLocalStorage<boolean>();
  return {
    ...m,
    getDb: () => {
      if (inTx.getStore()) nested.push(new Error().stack ?? "getDb");
      return m.getDb();
    },
    withTenant: <T>(tenantId: string, fn: (tx: import("@/db/client").Tx) => Promise<T>) =>
      m.withTenant(tenantId, (tx) => inTx.run(true, () => fn(tx))),
  };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Calendário do salão (Task 9): o Google da dona recebe os atendimentos de todas as profissionais (título com o
 * nome dela), sem repetir a mesma conta. O salão de uma pessoa continua com um evento só em
 * `appointments.google_event_id`, como sempre.
 */
d("calendário do salão no Google e no link do iPhone (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, svc: string, cli: string, dona: string, bia: string, carla: string, solo: string;
  const sfx = Date.now();
  const users = { dona: `sc-dona-${sfx}`, bia: `sc-bia-${sfx}`, carla: `sc-carla-${sfx}`, solo: `sc-solo-${sfx}` };
  const tok = { dona: `tok-dona-${sfx}`, bia: `tok-bia-${sfx}`, carla: `tok-carla-${sfx}`, solo: `tok-solo-${sfx}` };
  let google: typeof import("@/features/google/server");
  let salon: typeof import("@/features/google/salon-calendar");
  let feed: typeof import("@/features/calendar-feed/server");
  let db: typeof import("@/db/client");
  let features: typeof import("@/features/salon/features");
  let hour = 8;

  const appt = async (tenant: string, professionalId: string, client = cli, service = svc) => {
    const starts = new Date(Date.UTC(2030, 4, 10, hour++));
    const [{ id }] =
      await admin`insert into appointments (tenant_id, professional_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${tenant}, ${professionalId}, ${client}, ${service}, ${starts}, ${new Date(starts.getTime() + 3_600_000)}, 8000, 'confirmed') returning id`;
    return id as string;
  };
  const eventOf = async (id: string) =>
    (await admin`select google_event_id from appointments where id = ${id}`)[0]!.google_event_id as string | null;
  const linksOf = async (id: string) =>
    (await admin`select account_user_id as "user", event_id as ev from google_event_links where appointment_id = ${id} order by account_user_id`) as {
      user: string;
      ev: string;
    }[];
  const inCal = (t: string) => [...(cal[t] ?? new Map()).values()].map((e) => e.summary).sort();

  beforeAll(async () => {
    google = await import("@/features/google/server");
    salon = await import("@/features/google/salon-calendar");
    feed = await import("@/features/calendar-feed/server");
    db = await import("@/db/client");
    features = await import("@/features/salon/features");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    for (const [k, id] of Object.entries(users))
      await admin`insert into "user" (id, name, email, "createdAt") values (${id}, ${k}, ${id + "@x.com"}, now())`;
    for (const k of Object.keys(users) as (keyof typeof users)[])
      await admin`insert into account (id, "accountId", "providerId", "userId", "accessToken", "accessTokenExpiresAt")
        values (${"acc-" + users[k]}, ${"gid-" + users[k]}, 'google', ${users[k]}, ${tok[k]}, now() + interval '1 hour')`;

    // Salão com equipe: a dona (que também atende), Bia e Carla
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Calendário " + sfx}) returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164,email) values (${T},'Maria Silva',${"+5511" + String(sfx).slice(-9)},'maria@x.com') returning id`;
    [{ id: dona }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Yumi',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    [{ id: carla }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Carla',2) returning id`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.dona}, ${T}, 'owner', ${dona})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.bia}, ${T}, 'professional', ${bia})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.carla}, ${T}, 'professional', ${carla})`;

    // Salão de uma pessoa só
    [{ id: S }] = await admin`insert into tenants (name) values (${"Salão Solo " + sfx}) returning id`;
    [{ id: solo }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${S},'Solo',0) returning id`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${users.solo}, ${S}, 'owner', ${solo})`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${S})`;
    for (const id of Object.values(users)) await admin`delete from "user" where id = ${id}`;
    await admin.end();
  });
  beforeEach(() => {
    calls.length = 0;
    failing = new Set();
    nested.length = 0;
  });
  afterEach(() => {
    // Nenhuma conexão do pool pedida com a transação do salão aberta (sincronizar, importar, link do iPhone)
    expect(nested).toEqual([]);
  });

  it("salão de uma pessoa: um evento só, no appointments.google_event_id, com a conta que o tem registrada", async () => {
    const [{ id: sSvc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${S},'Unha',60,5000) returning id`;
    const [{ id: sCli }] = await admin`insert into clients (tenant_id,name) values (${S},'Joana') returning id`;
    const a = await appt(S, solo, sCli, sSvc);
    expect(await google.syncAppointmentSafe(S, a)).toBe("synced");
    expect(calls).toEqual([{ token: tok.solo, op: "create", id: expect.any(String), summary: "Unha — Joana" }]);
    const ev = await eventOf(a);
    expect(ev).toBe(calls[0]!.id);
    expect(await linksOf(a)).toEqual([{ user: users.solo, ev }]);
    // remarcar atualiza o mesmo evento
    await admin`update appointments set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = ${a}`;
    expect(await google.syncAppointmentSafe(S, a)).toBe("synced");
    expect(calls[1]).toMatchObject({ token: tok.solo, op: "update", id: ev });
    expect(calls).toHaveLength(2);
    expect(await linksOf(a)).toEqual([{ user: users.solo, ev }]);
    // cancelar apaga o evento e o vínculo
    await admin`update appointments set status = 'cancelled' where id = ${a}`;
    expect(await google.syncAppointmentSafe(S, a)).toBe("synced");
    expect(calls[2]).toMatchObject({ token: tok.solo, op: "delete", id: ev });
    expect(await linksOf(a)).toEqual([]);
    await admin`update appointments set status = 'confirmed' where id = ${a}`;
    expect(await salon.salonCalendarTargets(S, a)).toEqual([{ userId: users.solo, professionalId: solo }]);
  });

  it("profissional desativada não faz equipe: o salão de uma pessoa segue no caminho de sempre", async () => {
    const [{ id: sSvc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${S},'Pé',60,5000) returning id`;
    const [{ id: sCli }] = await admin`insert into clients (tenant_id,name) values (${S},'Lia') returning id`;
    const [{ id: teste }] =
      await admin`insert into professionals (tenant_id, display_name, position, active) values (${S},'Teste',1,false) returning id`;
    try {
      // atendimento antigo da desativada: o caminho de sempre não acha Google para ela (nenhuma cópia na dona)
      const a = await appt(S, teste, sCli, sSvc);
      expect(await google.syncAppointmentSafe(S, a)).toBe("skipped");
      expect(calls).toEqual([]);
      // o da dona: um evento só, como sempre
      const b = await appt(S, solo, sCli, sSvc);
      expect(await google.syncAppointmentSafe(S, b)).toBe("synced");
      expect(calls).toEqual([{ token: tok.solo, op: "create", id: expect.any(String), summary: "Pé — Lia" }]);
    } finally {
      await admin`delete from appointments where professional_id = ${teste}`;
      await admin`delete from professionals where id = ${teste}`;
    }
  });

  it("atendimento da Bia: um evento no Google dela e um no da dona, com 'Bia · ' no título", async () => {
    const a = await appt(T, bia);
    expect(await salon.salonCalendarTargets(T, a)).toEqual([
      { userId: users.bia, professionalId: bia },
      { userId: users.dona, professionalId: dona },
    ]);
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    const mine = calls.find((c) => c.token === tok.bia)!;
    const owner = calls.find((c) => c.token === tok.dona)!;
    expect(mine).toMatchObject({ op: "create", summary: "Corte — Maria Silva" });
    expect(owner).toMatchObject({ op: "create", summary: "Bia · Corte — Maria Silva" });
    expect(await eventOf(a)).toBe(mine.id);
    expect(await linksOf(a)).toEqual(
      [
        { user: users.bia, ev: mine.id },
        { user: users.dona, ev: owner.id },
      ].sort((x, y) => x.user.localeCompare(y.user)),
    );
    // A cliente recebe o convite só do evento da profissional (a cópia da dona não convida)
    expect(cal[tok.bia]!.get(mine.id)!.attendeeEmail).toBe("maria@x.com");
    expect(cal[tok.dona]!.get(owner.id)!.attendeeEmail).toBeUndefined();
  });

  it("atendimento da própria dona: um evento só", async () => {
    const a = await appt(T, dona);
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls).toEqual([{ token: tok.dona, op: "create", id: expect.any(String), summary: "Corte — Maria Silva" }]);
    expect(await eventOf(a)).toBe(calls[0]!.id);
  });

  it("remarcar atualiza nos dois; cancelar apaga nos dois", async () => {
    const a = await appt(T, bia);
    await google.syncAppointmentSafe(T, a);
    calls.length = 0;
    await admin`update appointments set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour' where id = ${a}`;
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls.map((c) => [c.token, c.op]).sort()).toEqual(
      [
        [tok.bia, "update"],
        [tok.dona, "update"],
      ].sort(),
    );
    calls.length = 0;
    await admin`update appointments set status = 'cancelled' where id = ${a}`;
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls.map((c) => [c.token, c.op]).sort()).toEqual(
      [
        [tok.bia, "delete"],
        [tok.dona, "delete"],
      ].sort(),
    );
    expect(await eventOf(a)).toBeNull();
    expect(await linksOf(a)).toEqual([]);
  });

  it("Bia → Carla: sai do Google da Bia, entra no da Carla; no da dona só atualiza o nome", async () => {
    const a = await appt(T, bia);
    await google.syncAppointmentSafe(T, a);
    const ownerEv = (await linksOf(a)).find((l) => l.user === users.dona)!.ev;
    calls.length = 0;
    await admin`update appointments set professional_id = ${carla} where id = ${a}`;
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls.find((c) => c.token === tok.bia)).toMatchObject({ op: "delete" });
    const created = calls.find((c) => c.token === tok.carla)!;
    expect(created).toMatchObject({ op: "create", summary: "Corte — Maria Silva" });
    expect(calls.find((c) => c.token === tok.dona)).toMatchObject({
      op: "update",
      id: ownerEv,
      summary: "Carla · Corte — Maria Silva",
    });
    expect(calls).toHaveLength(3);
    expect(await eventOf(a)).toBe(created.id);
    expect((await linksOf(a)).map((l) => l.user).sort()).toEqual([users.carla, users.dona].sort());
  });

  it("erro no Google da dona não impede o evento da profissional (e tenta de novo depois)", async () => {
    const a = await appt(T, bia);
    failing = new Set([tok.dona]);
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls.map((c) => c.token)).toEqual([tok.bia]);
    expect(await eventOf(a)).toBe(calls[0]!.id);
    failing = new Set();
    calls.length = 0;
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls.map((c) => [c.token, c.op]).sort()).toEqual(
      [
        [tok.bia, "update"],
        [tok.dona, "create"],
      ].sort(),
    );
  });

  it("evento antigo da dona (vínculo da 0081) passado para a Bia: um evento só no Google da dona, o original", async () => {
    // Como a 0081 deixa: o evento está no Google da dona e o vínculo diz isso
    const a = await appt(T, dona);
    cal[tok.dona] ??= new Map();
    cal[tok.dona]!.set("legado-dona", { summary: "Corte — Maria Silva", startsAt: new Date() });
    await admin`update appointments set google_event_id = 'legado-dona' where id = ${a}`;
    await admin`insert into google_event_links (appointment_id, account_user_id, event_id) values (${a}, ${users.dona}, 'legado-dona')`;
    await admin`update appointments set professional_id = ${bia} where id = ${a}`;
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    // No Google da dona: o original atualizado com o nome da Bia, nenhuma cópia nova
    expect(calls.filter((c) => c.token === tok.dona)).toEqual([
      { token: tok.dona, op: "update", id: "legado-dona", summary: "Bia · Corte — Maria Silva" },
    ]);
    // A Bia ganha o evento dela, nunca um PUT no id da dona
    const created = calls.find((c) => c.token === tok.bia)!;
    expect(created).toMatchObject({ op: "create", summary: "Corte — Maria Silva" });
    expect(calls.some((c) => c.token === tok.bia && c.id === "legado-dona")).toBe(false);
    expect(await eventOf(a)).toBe(created.id);
    expect(await linksOf(a)).toEqual(
      [
        { user: users.bia, ev: created.id },
        { user: users.dona, ev: "legado-dona" },
      ].sort((x, y) => x.user.localeCompare(y.user)),
    );
  });

  it("salão de uma pessoa que vira equipe: o evento que a dona já tinha é atualizado, não duplicado", async () => {
    const u = `sc-vira-${sfx}`;
    const t = `tok-vira-${sfx}`;
    await admin`insert into "user" (id, name, email, "createdAt") values (${u}, 'vira', ${u + "@x.com"}, now())`;
    await admin`insert into account (id, "accountId", "providerId", "userId", "accessToken", "accessTokenExpiresAt")
      values (${"acc-" + u}, ${"gid-" + u}, 'google', ${u}, ${t}, now() + interval '1 hour')`;
    const [{ id: V }] = await admin`insert into tenants (name) values (${"Salão Vira " + sfx}) returning id`;
    try {
      const [{ id: vSvc }] =
        await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${V},'Unha',60,5000) returning id`;
      const [{ id: vCli }] = await admin`insert into clients (tenant_id,name) values (${V},'Joana') returning id`;
      const [{ id: vDona }] =
        await admin`insert into professionals (tenant_id, display_name, position) values (${V},'Dona',0) returning id`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${u}, ${V}, 'owner', ${vDona})`;
      const a = await appt(V, vDona, vCli, vSvc);
      // Ainda sozinha: caminho de sempre
      expect(await google.syncAppointmentSafe(V, a)).toBe("synced");
      const original = await eventOf(a);
      // Entra a Bia (sem Google) e a dona passa o atendimento para ela
      const [{ id: vBia }] =
        await admin`insert into professionals (tenant_id, display_name, position) values (${V},'Bia',1) returning id`;
      await admin`update appointments set professional_id = ${vBia} where id = ${a}`;
      calls.length = 0;
      expect(await google.syncAppointmentSafe(V, a)).toBe("skipped"); // a Bia não tem Google
      expect(calls).toEqual([{ token: t, op: "update", id: original, summary: "Bia · Unha — Joana" }]);
      expect([...cal[t]!.keys()]).toEqual([original]);
    } finally {
      await admin`delete from tenants where id = ${V}`;
      await admin`delete from "user" where id = ${u}`;
    }
  });

  it("erro de token no Google da dona ao cancelar: o vínculo fica e o evento não volta como bloqueio", async () => {
    const a = await appt(T, bia);
    await google.syncAppointmentSafe(T, a);
    const ownerEv = (await linksOf(a)).find((l) => l.user === users.dona)!.ev;
    const expire = (u: string) =>
      admin`update account set "accessTokenExpiresAt" = now() - interval '1 hour' where "userId" = ${u}`;
    const restore = (u: string) =>
      admin`update account set "accessTokenExpiresAt" = now() + interval '1 hour' where "userId" = ${u}`;
    await expire(users.dona); // sem refresh token: GoogleAuthError ao pegar o token
    try {
      await admin`update appointments set status = 'cancelled' where id = ${a}`;
      expect(await google.syncAppointmentSafe(T, a)).toBe("synced"); // a da Bia apagou
      expect(await linksOf(a)).toEqual([{ user: users.dona, ev: ownerEv }]);
    } finally {
      await restore(users.dona);
    }
    await google.importExternalEvents(T, true);
    const blocks =
      await admin`select reason from blocks where tenant_id = ${T} and source = 'google' and reason like 'Bia · %'`;
    expect(blocks).toEqual([]);
    // Com o token de volta, a próxima sincronização apaga o que ficou
    calls.length = 0;
    expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
    expect(calls).toEqual([{ token: tok.dona, op: "delete", id: ownerEv }]);
    expect(await linksOf(a)).toEqual([]);
  });

  it("erro de token no Google da profissional do atendimento: devolve 'auth' e não perde o vínculo", async () => {
    const a = await appt(T, bia);
    await google.syncAppointmentSafe(T, a);
    const biaEv = await eventOf(a);
    await admin`update account set "accessTokenExpiresAt" = now() - interval '1 hour' where "userId" = ${users.bia}`;
    try {
      await admin`update appointments set professional_id = ${carla} where id = ${a}`;
      expect(await google.syncAppointmentSafe(T, a)).toBe("synced"); // Carla criou; a Bia fica para depois
      expect((await linksOf(a)).find((l) => l.user === users.bia)?.ev).toBe(biaEv);
      await admin`update appointments set professional_id = ${bia} where id = ${a}`;
      expect(await google.syncAppointmentSafe(T, a)).toBe("auth");
    } finally {
      await admin`update account set "accessTokenExpiresAt" = now() + interval '1 hour' where "userId" = ${users.bia}`;
    }
  });

  it("duas sincronizações ao mesmo tempo do mesmo atendimento: um evento por conta (trava no atendimento)", async () => {
    const a = await appt(T, bia);
    await Promise.all([google.syncAppointmentSafe(T, a), google.syncAppointmentSafe(T, a)]);
    expect(
      calls
        .filter((c) => c.op === "create")
        .map((c) => c.token)
        .sort(),
    ).toEqual([tok.bia, tok.dona].sort());
    expect((await linksOf(a)).length).toBe(2);
  });

  it("Bia desativada (passar para a dona / cancelar) com o calendário do salão desligado: sai do Google da Bia", async () => {
    // Salão com equipe, calendário do salão desligado: o evento de cada atendimento da Bia só está no Google dela
    const u = { dona: `sc-vdona-${sfx}`, bia: `sc-vbia-${sfx}` };
    const tk = { dona: `tok-vdona-${sfx}`, bia: `tok-vbia-${sfx}` };
    for (const k of ["dona", "bia"] as const) {
      await admin`insert into "user" (id, name, email, "createdAt") values (${u[k]}, ${k}, ${u[k] + "@x.com"}, now())`;
      await admin`insert into account (id, "accountId", "providerId", "userId", "accessToken", "accessTokenExpiresAt")
        values (${"acc-" + u[k]}, ${"gid-" + u[k]}, 'google', ${u[k]}, ${tk[k]}, now() + interval '1 hour')`;
    }
    const [{ id: R }] = await admin`insert into tenants (name) values (${"Salão Volta " + sfx}) returning id`;
    try {
      const [{ id: rSvc }] =
        await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${R},'Corte',60,8000) returning id`;
      const [{ id: rCli }] = await admin`insert into clients (tenant_id,name) values (${R},'Rita') returning id`;
      const [{ id: rDona }] =
        await admin`insert into professionals (tenant_id, display_name, position) values (${R},'Dona',0) returning id`;
      const [{ id: rBia }] =
        await admin`insert into professionals (tenant_id, display_name, position) values (${R},'Bia',1) returning id`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${u.dona}, ${R}, 'owner', ${rDona})`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${u.bia}, ${R}, 'professional', ${rBia})`;
      await db.withTenant(R, (tx) => features.setFeatures(tx, { ownerCalendarAll: false }));
      const moved = await appt(R, rBia, rCli, rSvc);
      const dropped = await appt(R, rBia, rCli, rSvc);
      await google.syncAppointmentSafe(R, moved);
      await google.syncAppointmentSafe(R, dropped);
      const evMoved = await eventOf(moved);
      const evDropped = await eventOf(dropped);
      expect(await linksOf(moved)).toEqual([{ user: u.bia, ev: evMoved }]);

      // A dona desativa a Bia: um atendimento passa para ela, o outro é cancelado (só a dona fica ativa)
      await admin`update professionals set active = false where id = ${rBia}`;
      await admin`update appointments set professional_id = ${rDona} where id = ${moved}`;
      await admin`update appointments set status = 'cancelled' where id = ${dropped}`;
      calls.length = 0;

      expect(await google.syncAppointmentSafe(R, moved)).toBe("synced");
      const created = calls.find((c) => c.token === tk.dona && c.op === "create")!;
      expect(created).toMatchObject({ summary: "Corte — Rita" });
      expect(calls).toEqual(expect.arrayContaining([{ token: tk.bia, op: "delete", id: evMoved }]));
      // nunca o id da Bia no Google da dona
      expect(calls.some((c) => c.token === tk.dona && c.id === evMoved)).toBe(false);
      expect(await eventOf(moved)).toBe(created.id);
      expect(await linksOf(moved)).toEqual([{ user: u.dona, ev: created.id }]);

      calls.length = 0;
      expect(await google.syncAppointmentSafe(R, dropped)).not.toBe("failed");
      expect(calls).toEqual([{ token: tk.bia, op: "delete", id: evDropped }]);
      expect(await linksOf(dropped)).toEqual([]);
    } finally {
      await admin`delete from tenants where id = ${R}`;
      for (const id of Object.values(u)) await admin`delete from "user" where id = ${id}`;
    }
  });

  it("com o calendário do salão desligado, só a profissional recebe", async () => {
    await db.withTenant(T, (tx) => features.setFeatures(tx, { ownerCalendarAll: false }));
    try {
      const a = await appt(T, bia);
      expect(await salon.salonCalendarTargets(T, a)).toEqual([{ userId: users.bia, professionalId: bia }]);
      expect(await google.syncAppointmentSafe(T, a)).toBe("synced");
      expect(calls.map((c) => c.token)).toEqual([tok.bia]);
    } finally {
      await db.withTenant(T, (tx) => features.setFeatures(tx, { ownerCalendarAll: true }));
    }
  });

  it("ida e volta: os eventos que o Bubbly pôs no Google da dona não voltam como bloqueio dela", async () => {
    const a = await appt(T, carla);
    await google.syncAppointmentSafe(T, a);
    expect(inCal(tok.dona).some((s) => s.startsWith("Carla · "))).toBe(true);
    await google.importExternalEvents(T, true);
    const blocks = await admin`select reason from blocks where tenant_id = ${T} and source = 'google'`;
    expect(blocks).toEqual([]);
  });

  it("link do iPhone: o da dona traz as de todas (com o nome); o da Bia, só os dela", async () => {
    const now = new Date(Date.UTC(2030, 4, 1));
    const doFeed = (id: string) => feed.feedIcs({ id, tenantId: T, tenantName: "Salão", hideNames: false }, now);
    const owner = await doFeed(dona);
    expect(owner).toContain("SUMMARY:Bia · Maria · Corte");
    expect(owner).toContain("SUMMARY:Carla · Maria · Corte");
    expect(owner).toContain("SUMMARY:Maria · Corte");
    const b = await doFeed(bia);
    expect(b).toContain("SUMMARY:Maria · Corte");
    expect(b).not.toContain("Carla · ");
    expect(b).not.toContain("Bia · ");
    // desligado: o link da dona volta a trazer só os dela
    await db.withTenant(T, (tx) => features.setFeatures(tx, { ownerCalendarAll: false }));
    try {
      expect(await doFeed(dona)).not.toContain("Bia · ");
    } finally {
      await db.withTenant(T, (tx) => features.setFeatures(tx, { ownerCalendarAll: true }));
    }
  });
});
