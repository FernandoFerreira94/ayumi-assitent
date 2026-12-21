// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("Bolha: vínculo do WhatsApp com a conta (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let link: typeof import("@/features/bolha/link");
  let store: typeof import("@/features/bolha/store");
  let T: string, T2: string;
  const P = "+5511900003333";
  const NOW = new Date("2026-12-15T15:00:00Z");
  const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    link = await import("@/features/bolha/link");
    store = await import("@/features/bolha/store");
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Vínculo') returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values ('Outro Vínculo') returning id`;
  });
  beforeEach(async () => {
    await admin`truncate bolha_contacts cascade`;
    await admin`delete from bolha_link_codes where tenant_id in (${T}, ${T2})`;
    await admin`delete from bolha_links where tenant_id in (${T}, ${T2})`;
    // O contato existe antes do código: a Bolha grava a mensagem recebida primeiro
    await store.dbBolhaStore().saveIncoming({ id: `wa-${Math.random()}`, phone: P, text: "oi", kind: "text" }, NOW);
  });
  afterAll(async () => {
    await admin`truncate bolha_contacts cascade`;
    await admin`delete from tenants where id in (${T}, ${T2})`;
    await admin.end();
  });

  const code = async (tenant = T, at = NOW) => {
    const r = await link.createLinkCode(tenant, "user-1", at);
    if (r.status !== "ok") throw new Error("rate");
    return r.code;
  };

  it("guarda só o hash do código", async () => {
    const c = await code();
    const rows = await admin`select code_hash from bolha_link_codes where tenant_id = ${T}`;
    expect(rows).toHaveLength(1);
    expect(rows[0].code_hash).not.toContain(c);
  });

  it("código certo liga o telefone; não serve duas vezes", async () => {
    const c = await code();
    const bot = link.dbBolhaLinks();
    expect(await bot.redeem(P, c, later(1))).toEqual({ status: "linked", tenantName: "Studio Vínculo" });
    expect(await bot.find(P, later(2))).toEqual({ tenantId: T, tenantName: "Studio Vínculo" });
    expect(await bot.redeem(P, c, later(3))).toEqual({ status: "expired" });
  });

  it("código vencido depois de 10 minutos", async () => {
    const c = await code();
    expect(await link.dbBolhaLinks().redeem(P, c, later(11))).toEqual({ status: "expired" });
  });

  it("trava o telefone depois de 5 erros na hora, até o código certo", async () => {
    const c = await code();
    const bot = link.dbBolhaLinks();
    const wrong = c === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) expect(await bot.redeem(P, wrong, later(1))).toEqual({ status: "wrong" });
    expect(await bot.redeem(P, c, later(2))).toEqual({ status: "locked" });
    // Passada a hora, destrava (o código já venceu, mas o erro agora é outro)
    expect(await bot.redeem(P, c, later(62))).toEqual({ status: "expired" });
  });

  it("no máximo 5 códigos por hora por conta", async () => {
    for (let i = 0; i < 5; i++) await code(T, later(i));
    expect(await link.createLinkCode(T, "user-1", later(6))).toEqual({ status: "rate_limited" });
    expect((await link.createLinkCode(T, "user-1", later(70))).status).toBe("ok");
  });

  it("app vê e apaga só os vínculos do próprio estabelecimento", async () => {
    await link.dbBolhaLinks().redeem(P, await code(), later(1));
    const mine = await link.listLinks(T, later(2));
    expect(mine).toEqual([{ id: P, masked: "•••• 3333", linkedAt: later(1) }]);
    expect(await link.listLinks(T2, later(2))).toEqual([]);
    expect(await link.unlinkFromApp(T2, P)).toBe(false);
    expect(await link.unlinkFromApp(T, P)).toBe(true);
    expect(await link.dbBolhaLinks().find(P, later(3))).toBeNull();
  });

  it("vínculo vence em 90 dias e a limpeza apaga", async () => {
    await link.dbBolhaLinks().redeem(P, await code(), NOW);
    const after = new Date(NOW.getTime() + 91 * 86_400_000);
    expect(await link.dbBolhaLinks().find(P, after)).toBeNull();
    await link.purgeBolhaLinks(after);
    const left = await admin`select count(*)::int as n from bolha_links where phone = ${P}`;
    expect(left[0].n).toBe(0);
  });

  it("DESVINCULAR pelo WhatsApp", async () => {
    const bot = link.dbBolhaLinks();
    await bot.redeem(P, await code(), later(1));
    expect(await bot.unlink(P)).toBe(true);
    expect(await bot.unlink(P)).toBe(false);
  });
});
