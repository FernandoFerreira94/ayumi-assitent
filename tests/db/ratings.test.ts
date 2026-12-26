// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00");

d("nota do atendimento e curtida de aviso (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, service: string, client: string, token: string, notice: string;
  let rating: typeof import("@/features/public-booking/rating");
  let support: typeof import("@/features/support/core");
  let withTenant: typeof import("@/db/client").withTenant;
  let createDevice: typeof import("@/features/public-booking/identity").createDevice;
  let clientHistoryPage: typeof import("@/features/clients/history").clientHistoryPage;
  const before = process.env.LIQUID_GLASS;

  async function visit(startsIso: string, status = "done") {
    const s = new Date(startsIso);
    const [a] = await admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${A}, ${client}, ${service}, ${s}, ${new Date(s.getTime() + 3_600_000)}, 10000, ${status}::appointment_status) returning id`;
    return a.id as string;
  }
  const ask = () => rating.pendingRating("studio-ana", token, NOW);
  const rate = (date: string, stars: number, who = token) => rating.rateVisit("studio-ana", who, { date, stars }, NOW);
  const saved = async () => (await admin`select appointment_id, stars from appointment_ratings`).map((r) => ({ ...r }));

  beforeAll(async () => {
    rating = await import("@/features/public-booking/rating");
    support = await import("@/features/support/core");
    ({ withTenant } = await import("@/db/client"));
    ({ createDevice } = await import("@/features/public-booking/identity"));
    ({ clientHistoryPage } = await import("@/features/clients/history"));
    admin = postgres(url!, { max: 2 });
    await admin`delete from tenants`;
    await admin`delete from "user" where id in ('nota-dona', 'nota-outra')`;
    await admin`insert into "user" (id, name, email) values ('nota-dona', 'Dona', 'nota-dona@t.dev'), ('nota-outra', 'Outra', 'nota-outra@t.dev')`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Studio Ana', 'inst-a', 'studio-ana', true) returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Studio Bia') returning id`;
    await admin`insert into memberships (tenant_id, user_id, role) values (${A}, 'nota-dona', 'owner'), (${B}, 'nota-outra', 'owner')`;
    [{ id: service }] = await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${A}, 'Limpeza', 60, 12000) returning id`;
  });
  beforeEach(async () => {
    process.env.LIQUID_GLASS = "all";
    await admin`delete from public_booking_devices`;
    await admin`delete from appointments`;
    await admin`delete from clients`;
    await admin`delete from platform_notices`;
    [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${A}, 'Maria Silva', '+5511987654321') returning id`;
    [{ id: notice }] = await admin`insert into platform_notices (title, body) values ('Novidade', 'Chegou a nota.') returning id`;
    token = await withTenant(A, (tx) => createDevice(tx, A, "+5511987654321", NOW));
  });
  afterAll(async () => {
    process.env.LIQUID_GLASS = before;
    if (before === undefined) delete process.env.LIQUID_GLASS;
    await admin`delete from platform_notices`;
    await admin.end();
  });

  it("pergunta só da última visita concluída, até 30 dias, e uma vez", async () => {
    expect(await ask()).toBeNull();
    await visit("2030-04-12T10:00:00-03:00"); // 31 dias
    await visit("2030-05-12T10:00:00-03:00", "no_show");
    expect(await ask()).toBeNull();
    await visit("2030-05-02T10:00:00-03:00");
    const last = await visit("2030-05-10T10:00:00-03:00");
    expect(await ask()).toEqual({ date: "2030-05-10", service: "Limpeza" });
    expect(await rate("2030-05-10", 4)).toMatchObject({ ok: true });
    expect(await saved()).toEqual([{ appointment_id: last, stars: 4 }]);
    // A visita anterior não vira a próxima pergunta
    expect(await ask()).toBeNull();
  });

  it("trocar a nota guarda só a última", async () => {
    const id = await visit("2030-05-10T10:00:00-03:00");
    await rate("2030-05-10", 3);
    await rate("2030-05-10", 5);
    expect(await saved()).toEqual([{ appointment_id: id, stars: 5 }]);
  });

  it("recusa outra visita concluída no meio tempo, aparelho desconhecido e estabelecimento sem a chave", async () => {
    await visit("2030-05-10T10:00:00-03:00");
    await visit("2030-05-12T10:00:00-03:00");
    expect(await rate("2030-05-10", 5)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await rate("2030-05-12", 5, "outro-token")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    process.env.LIQUID_GLASS = "off";
    expect(await rate("2030-05-12", 5)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await saved()).toEqual([]);
  });

  it("o banco só aceita de 1 a 5 e separa os estabelecimentos", async () => {
    const id = await visit("2030-05-10T10:00:00-03:00");
    await expect(admin`insert into appointment_ratings (appointment_id, tenant_id, stars) values (${id}, ${A}, 6)`).rejects.toThrow();
    await expect(admin`insert into appointment_ratings (appointment_id, tenant_id, stars) values (${id}, ${A}, 0)`).rejects.toThrow();
    await expect(admin`insert into appointment_ratings (appointment_id, tenant_id, stars) values (${id}, ${B}, 5)`).rejects.toThrow();
    await rate("2030-05-10", 5);
    const { sql } = await import("drizzle-orm");
    const seen = (t: string) => withTenant(t, (tx) => tx.execute(sql`select 1 from appointment_ratings`));
    expect(await seen(A)).toHaveLength(1);
    expect(await seen(B)).toHaveLength(0);
  });

  it("o salão vê a nota no histórico do cliente", async () => {
    await visit("2030-05-02T10:00:00-03:00");
    await visit("2030-05-10T10:00:00-03:00");
    await rate("2030-05-10", 4);
    const page = await withTenant(A, (tx) => clientHistoryPage(tx, client, "all", null));
    expect(page.items.map((i) => (i.type === "visit" ? i.stars : "?"))).toEqual([4, null]);
  });

  it("curtir conta uma vez por pessoa e dá para desfazer", async () => {
    const like = (on: boolean) => withTenant(A, (tx) => support.likeNotice(tx, A, "nota-dona", notice, on));
    const live = async (t: string, u: string) => (await withTenant(t, (tx) => support.liveNoticesFor(tx, u)))[0].liked;
    await like(true);
    await like(true);
    expect(await admin`select user_id from platform_notice_likes`).toHaveLength(1);
    expect(await live(A, "nota-dona")).toBe(true);
    expect(await live(B, "nota-outra")).toBe(false);
    await like(false);
    expect(await live(A, "nota-dona")).toBe(false);
  });
});
