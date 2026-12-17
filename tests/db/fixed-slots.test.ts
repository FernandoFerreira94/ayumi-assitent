// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Domingo, bem no futuro: "horário futuro" continua futuro e a janela atravessa o ano
const TODAY = "2031-12-14";
const FRIDAYS = ["2031-12-19", "2031-12-26", "2032-01-02", "2032-01-09"];
const RULE = { weekday: 5, time: "18:00", everyWeeks: 1 as const, startsOn: TODAY };

d("horário fixo no banco (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  let core: typeof import("@/features/fixed-slots/core");
  let pk: typeof import("@/features/wallet/packages");
  let withTenant: typeof import("@/db/client").withTenant;
  let toInstant: typeof import("@/lib/dates").toInstant;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ toInstant } = await import("@/lib/dates"));
    core = await import("@/features/fixed-slots/core");
    pk = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
  });
  // Um estúdio novo por caso: cada teste só enxerga o que ele mesmo gravou
  beforeEach(async () => {
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Fixo') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: C }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana Souza') returning id`;
    for (const weekday of [1, 2, 3, 4, 5, 6])
      await admin`insert into working_hours (tenant_id, weekday, opens, closes) values (${T}, ${weekday}, '09:00', '20:00')`;
  });
  afterAll(async () => {
    await admin.end();
  });

  const run = <V>(fn: Parameters<typeof withTenant<V>>[1]) => withTenant(T, fn);

  const sell = (sessions: number) =>
    run(async (tx) => {
      const templateId = (await pk.createTemplate(tx, T, {
        kind: "sessions",
        name: `Pacote ${sessions}`,
        serviceIds: [S],
        sessionsPaid: null,
        sessionsTotal: sessions,
        priceCents: sessions * 8000,
        startsOn: null,
        endsOn: null,
        maxClients: null,
      }))!;
      const r = await pk.sellPackage(tx, { tenantId: T, clientId: C, templateId, method: "pix", today: TODAY });
      if (!r.ok) throw new Error(r.reason);
      return r.clientPackageId;
    });

  const create = (clientPackageId: string, rule: typeof RULE = RULE) =>
    run((tx) => core.createFixedSlot(tx, T, { clientId: C, clientPackageId, serviceIds: [S], rule, createdBy: null }));
  const created = async (sessions = 4) => {
    const pkg = await sell(sessions);
    const r = await create(pkg);
    if (!r.ok) throw new Error(r.code);
    return { pkg, ...r.data };
  };
  const fill = (id: string, today = TODAY) => run((tx) => core.fillWindow(tx, T, id, today));
  const bookFridays = (clientPackageId: string) =>
    run((tx) =>
      core.bookAll(tx, T, {
        clientId: C,
        clientPackageId,
        serviceIds: [S],
        items: FRIDAYS.map((date) => ({ date, time: "18:00" })),
        createdBy: null,
      }),
    );

  const series = async (id: string) =>
    (
      await admin`select id, fixed_date::text as day, status, price_cents, client_package_id, paid_at
        from appointments where fixed_slot_id = ${id} order by fixed_date`
    ).map((r) => ({ ...r }));
  const total = async () => (await admin`select count(*)::int n from appointments where tenant_id = ${T}`)[0]!.n;
  const manual = (date: string, time: string) =>
    admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents)
      values (${T}, ${C}, ${S}, ${toInstant(date, time)}, ${new Date(toInstant(date, time).getTime() + 3_600_000)}, 10000)`;
  const block = (date: string) =>
    admin`insert into blocks (tenant_id, starts_at, ends_at, reason) values (${T}, ${toInstant(date, "17:00")}, ${toInstant(date, "20:00")}, 'Folga')`;

  it("cria as 4 próximas semanas com sessão do pacote", async () => {
    const r = await created();
    expect(r.created).toEqual(FRIDAYS);
    expect(r.missed).toEqual([]);
    const rows = await series(r.id);
    expect(rows.map((a) => a.day)).toEqual(FRIDAYS);
    expect(rows.every((a) => a.client_package_id === r.pkg && a.price_cents === 8000)).toBe(true);
  });

  it("em equipe, a série fica com quem atende a cliente, não com a primeira da equipe", async () => {
    await manual("2031-12-10", "10:00"); // cria a profissional padrão do salão
    const [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T}, 'Bia', 5) returning id`;
    await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes)
      select tenant_id, ${bia}, weekday, opens, closes from working_hours where tenant_id = ${T}`;
    await admin`update appointments set professional_id = ${bia} where tenant_id = ${T}`;
    const r = await created();
    const who = await admin`select distinct professional_id from appointments where fixed_slot_id = ${r.id}`;
    expect(who.map((x) => x.professional_id)).toEqual([bia]);
  });

  it("rodar de novo no mesmo dia não duplica", async () => {
    const r = await created();
    expect(await fill(r.id)).toMatchObject({ created: [], missed: [] });
    expect(await series(r.id)).toHaveLength(4);
  });

  it("duas rodadas ao mesmo tempo não duplicam", async () => {
    const r = await created();
    const runs = await Promise.all([fill(r.id, "2031-12-20"), fill(r.id, "2031-12-20")]);
    expect(runs.flatMap((x) => x.created)).toEqual(["2032-01-16"]);
  });

  it("dia cancelado ou remarcado só aquele não volta", async () => {
    const r = await created();
    const [a, b] = await series(r.id);
    await admin`update appointments set status = 'cancelled' where id = ${a!.id}`;
    await admin`update appointments set starts_at = ${toInstant("2031-12-27", "10:00")}, ends_at = ${toInstant("2031-12-27", "11:00")} where id = ${b!.id}`;
    expect(await fill(r.id)).toMatchObject({ created: [], missed: [] });
    expect(await series(r.id)).toHaveLength(4);
  });

  it("data bloqueada, ocupada ou fora do expediente não é marcada e avisa uma vez", async () => {
    await block("2032-01-02");
    await manual("2031-12-26", "18:30");
    const pkg = await sell(4);
    const r = await create(pkg);
    if (!r.ok) throw new Error(r.code);
    expect(r.data.created).toEqual(["2031-12-19", "2032-01-09"]);
    expect(r.data.missed).toEqual([
      { date: "2031-12-26", reason: "busy" },
      { date: "2032-01-02", reason: "blocked" },
    ]);
    expect(await fill(r.data.id)).toMatchObject({ created: [], missed: [] });
    await admin`update working_hours set closes = '17:00' where tenant_id = ${T} and weekday = 5`;
    expect((await fill(r.data.id, "2031-12-20")).missed).toEqual([{ date: "2032-01-16", reason: "closed" }]);
  });

  it("feriado é marcado pelo robô", async () => {
    // 25/12/2031 é quinta
    const r = await create(await sell(1), { ...RULE, weekday: 4 });
    if (!r.ok) throw new Error(r.code);
    expect(r.data.created).toContain("2031-12-25");
  });

  it("pacote acabou: segue marcando a pagar e avisa uma vez só", async () => {
    const r = await created(2);
    const rows = await series(r.id);
    expect(rows.map((a) => a.client_package_id)).toEqual([r.pkg, r.pkg, null, null]);
    expect(rows[2]).toMatchObject({ price_cents: 10000, paid_at: null });
    expect(await fill(r.id)).toMatchObject({ packageEnded: true });
    expect(await fill(r.id)).toMatchObject({ packageEnded: false });
    expect(await fill(r.id, "2031-12-20")).toMatchObject({ created: ["2032-01-16"], packageEnded: false });
  });

  it("com sessão sobrando não avisa que acabou", async () => {
    const r = await created(8);
    expect(await fill(r.id)).toMatchObject({ packageEnded: false });
  });

  it("um horário fixo ativo por pacote", async () => {
    const r = await created();
    expect(await create(r.pkg)).toMatchObject({ ok: false, code: "VALIDATION", field: "clientPackageId" });
  });

  it("serviço pausado: criar recusa sem gravar; o robô levanta erro", async () => {
    const r = await created(8);
    const pkg = await sell(4);
    await admin`update services set active = false where id = ${S}`;
    expect(await create(pkg)).toMatchObject({ ok: false, code: "VALIDATION", field: "serviceIds" });
    expect((await admin`select count(*)::int n from fixed_slots where tenant_id = ${T}`)[0]!.n).toBe(1);
    await expect(fill(r.id, "2031-12-20")).rejects.toThrow(/VALIDATION/);
  });

  it("cliente excluído (anonimizado) encerra o horário fixo", async () => {
    const r = await created(8);
    await admin`update clients set phone_e164 = ${"anon:" + C} where id = ${C}`;
    expect(await fill(r.id, "2031-12-20")).toMatchObject({ created: [], missed: [] });
    expect((await admin`select ended_at from fixed_slots where id = ${r.id}`)[0]!.ended_at).not.toBeNull();
  });

  it("previewDates: situação de cada data com sugestões", async () => {
    await manual("2031-12-19", "18:00");
    const out = await run((tx) =>
      core.previewDates(tx, {
        clientId: C,
        serviceIds: [S],
        dates: [
          { date: "2031-12-19", time: "18:00" },
          { date: "2031-12-26", time: "18:00" },
          { date: "2031-12-21", time: "18:00" },
          { date: "2031-12-25", time: "18:00" },
        ],
      }),
    );
    expect(out.map((x) => x.check)).toEqual(["busy", "free", "closed", "holiday"]);
    expect(out[0]!.suggestions).toEqual(["19:00", "17:00", "16:30"]);
    expect(out[1]!.suggestions).toEqual([]);
    expect(out[2]!.suggestions).toEqual(["2031-12-22 18:00"]);
    expect(out[3]!.suggestions).toEqual([]);
  });

  it("freeTimes: horários livres do dia, sem o ocupado e vazio no dia fechado", async () => {
    await manual("2031-12-19", "18:00");
    const out = await run((tx) =>
      core.freeTimes(tx, { clientId: C, serviceIds: [S], dates: ["2031-12-19", "2031-12-21"] }),
    );
    expect(out.map((x) => x.date)).toEqual(["2031-12-19", "2031-12-21"]);
    expect(out[0]!.times).toContain("09:00");
    expect(out[0]!.times).not.toContain("18:00");
    expect(out[0]!.times).not.toContain("17:30");
    expect(out[1]!.times).toEqual([]);
  });

  it("freeTimes: mudando o horário fixo, o horário da própria série continua livre", async () => {
    const r = await created();
    const dates = [FRIDAYS[0]!];
    const others = await run((tx) => core.freeTimes(tx, { clientId: C, serviceIds: [S], dates }));
    expect(others[0]!.times).not.toContain("18:00");
    const own = await run((tx) => core.freeTimes(tx, { clientId: C, serviceIds: [S], dates, slotId: r.id }));
    expect(own[0]!.times).toContain("18:00");
  });

  it("bookAll: marca tudo com o pacote", async () => {
    const pkg = await sell(4);
    const r = await bookFridays(pkg);
    if (!r.ok) throw new Error(r.code);
    expect(r.data.ids).toHaveLength(4);
    expect((await admin`select count(*)::int n from appointments where client_package_id = ${pkg}`)[0]!.n).toBe(4);
  });

  it("bookAll: um item falha e nada fica gravado", async () => {
    const pkg = await sell(4);
    await manual("2031-12-26", "18:00");
    expect(await bookFridays(pkg)).toMatchObject({ ok: false, code: "SLOT_TAKEN", field: "items.1" });
    expect(await total()).toBe(1);
  });

  it("encerrar cancela só os futuros e devolve quantos", async () => {
    const r = await created();
    const [first] = await series(r.id);
    await admin`update appointments set starts_at = '2020-01-03T21:00:00Z', ends_at = '2020-01-03T22:00:00Z' where id = ${first!.id}`;
    expect(await run((tx) => core.endFixedSlot(tx, r.id, true))).toEqual({ ok: true, data: { cancelled: 3 } });
    expect((await series(r.id)).map((a) => a.status)).toEqual([
      "pending_confirmation",
      "cancelled",
      "cancelled",
      "cancelled",
    ]);
    expect(await fill(r.id, "2031-12-20")).toMatchObject({ created: [] });
  });

  it("encerrar sem cancelar deixa os marcados", async () => {
    const r = await created();
    expect(await run((tx) => core.endFixedSlot(tx, r.id, false))).toEqual({ ok: true, data: { cancelled: 0 } });
    expect((await series(r.id)).every((a) => a.status === "pending_confirmation")).toBe(true);
  });

  it("mudar o horário fixo cancela os futuros e marca a regra nova com o mesmo pacote", async () => {
    const r = await created();
    const out = await run((tx) => core.updateFixedSlot(tx, T, r.id, { ...RULE, weekday: 6, time: "10:00" }, TODAY));
    if (!out.ok) throw new Error(out.code);
    expect(out.data.created).toEqual(["2031-12-20", "2031-12-27", "2032-01-03", "2032-01-10"]);
    expect((await series(r.id)).every((a) => a.status === "cancelled")).toBe(true);
    const [active] = await admin`select id, client_package_id from fixed_slots where tenant_id = ${T} and ended_at is null`;
    expect(active!.client_package_id).toBe(r.pkg);
    expect((await series(active!.id)).every((a) => a.client_package_id === r.pkg)).toBe(true);
  });

  it("renovar dá sessão do pacote novo ao horário a pagar sem pagamento", async () => {
    const r = await created(2);
    await fill(r.id);
    const rows = await series(r.id);
    const appts = await import("@/features/appointments/core");
    await run((tx) => appts.setPayment(tx, rows[2]!.id, { method: "pix", amountCents: 3000 }));
    const fresh = await sell(4);
    expect(await run((tx) => core.relinkOnRenew(tx, T, C, fresh))).toBe(1);
    const after = await series(r.id);
    expect(after[2]).toMatchObject({ client_package_id: null, price_cents: 10000 });
    expect(after[3]).toMatchObject({ client_package_id: fresh, price_cents: 8000 });
    expect(after[3]!.paid_at).not.toBeNull();
    const [slot] = await admin`select client_package_id, renew_notified_at from fixed_slots where id = ${r.id}`;
    expect(slot).toMatchObject({ client_package_id: fresh, renew_notified_at: null });
  });

  it("renovar não troca o pacote que ainda tem sessão", async () => {
    const r = await created(8);
    const fresh = await sell(4);
    expect(await run((tx) => core.relinkOnRenew(tx, T, C, fresh))).toBe(0);
    expect((await admin`select client_package_id from fixed_slots where id = ${r.id}`)[0]!.client_package_id).toBe(r.pkg);
  });

  it("data não marcada: escolher outro ou pular", async () => {
    await block("2031-12-26");
    await block("2032-01-02");
    const r = await created();
    const misses = await run((tx) => core.missedFor(tx, r.id));
    expect(misses.map((m) => [m.onDate, m.reason])).toEqual([
      ["2031-12-26", "blocked"],
      ["2032-01-02", "blocked"],
    ]);
    const other = await run((tx) => core.resolveMiss(tx, misses[0]!.id, { date: "2031-12-27", time: "10:00" }));
    expect(other.ok).toBe(true);
    expect(await run((tx) => core.resolveMiss(tx, misses[1]!.id, "skip"))).toMatchObject({ ok: true });
    expect(await run((tx) => core.missedFor(tx, r.id))).toEqual([]);
    expect((await series(r.id)).map((a) => a.day)).toEqual(["2031-12-19", "2031-12-26", "2032-01-09"]);
    expect(await fill(r.id)).toMatchObject({ created: [], missed: [] });
    expect(await run((tx) => core.resolveMiss(tx, misses[0]!.id, "skip"))).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});
