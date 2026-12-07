// @vitest-environment node
import { createHash } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("link complete seu cadastro (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, ana: string, bia: string;
  let m: typeof import("@/features/clients/profile-link");
  let withTenant: typeof import("@/db/client").withTenant;
  const NOW = new Date("2031-03-05T12:00:00Z");
  const mk = (tenant: string, clientId: string, at = NOW) => withTenant(tenant, (tx) => m.createProfileLink(tx, tenant, clientId, at));

  beforeAll(async () => {
    m = await import("@/features/clients/profile-link");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    [{ id: A }] = await admin`insert into tenants (name, profile_link_on) values ('Estúdio Link A', true) returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio Link B') returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Ana','+5511977000001') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${B},'Bia','+5511977000002') returning id`;
  });
  afterAll(async () => {
    await admin`delete from profile_link_attempts`;
    await admin`delete from tenants where id in (${A}, ${B})`;
    await admin.end();
  });

  it("guarda só o hash do token e o link vale 60 dias", async () => {
    const token = await mk(A, ana);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = await admin`select token_hash, expires_at from client_profile_links where tenant_id = ${A}`;
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(rows[0].token_hash).not.toContain(token);
    expect(new Date(rows[0].expires_at).getTime() - NOW.getTime()).toBe(60 * 86_400_000);
  });

  it("cliente de outro estabelecimento não ganha link", async () => {
    await expect(mk(A, bia)).rejects.toThrow();
  });

  it("salva nome e aniversário, marca usado e deixa corrigir até vencer", async () => {
    const token = await mk(A, ana);
    expect(await m.saveProfile(token, { name: "Ana Souza", birthday: "05/03" }, "1.1.1.1", NOW)).toEqual({ ok: true, data: undefined });
    const [c] = await admin`select name, birth_day, birth_month from clients where id = ${ana}`;
    expect(c).toMatchObject({ name: "Ana Souza", birth_day: 5, birth_month: 3 });
    const [l] = await admin`select used_at from client_profile_links where token_hash = ${m.hashProfileToken(token)}`;
    expect(l.used_at).not.toBeNull();
    // Reabre e corrige
    const view = await m.loadProfileView(token, NOW);
    expect(view).toMatchObject({ state: "open", name: "Ana Souza", birthday: "05/03", saved: true });
    expect((await m.saveProfile(token, { name: "Ana S.", birthday: "06/03" }, "1.1.1.1", NOW)).ok).toBe(true);
  });

  it("vencido = EXPIRED; token desconhecido = NOT_FOUND; aniversário inválido = VALIDATION", async () => {
    const token = await mk(A, ana, new Date("2031-01-01T00:00:00Z"));
    const later = new Date("2031-04-01T00:00:00Z"); // > 60 dias depois
    expect(await m.saveProfile(token, { name: "Ana", birthday: "05/03" }, "2.2.2.2", later)).toMatchObject({ ok: false, code: "EXPIRED" });
    expect(await m.loadProfileView(token, later)).toMatchObject({ state: "expired" });
    expect(await m.saveProfile("x".repeat(43), { name: "Ana", birthday: "05/03" }, "2.2.2.2", NOW)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    const ok = await mk(A, ana);
    expect(await m.saveProfile(ok, { name: "Ana", birthday: "31/02" }, "2.2.2.2", NOW)).toMatchObject({ ok: false, code: "VALIDATION", field: "birthday" });
  });

  it("cliente anonimizada: link como inexistente", async () => {
    const [{ id }] = await admin`insert into clients (tenant_id,name,phone_e164,anonymized_at) values (${A},'Cliente removida','anon:z',now()) returning id`;
    const token = await mk(A, id);
    expect(await m.loadProfileView(token, NOW)).toEqual({ state: "invalid" });
    expect(await m.saveProfile(token, { name: "Zé", birthday: "05/03" }, "3.3.3.3", NOW)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("11ª tentativa do mesmo IP na hora = LINK_RATE_LIMITED; outro IP e outra hora passam", async () => {
    const token = await mk(A, ana);
    for (let i = 0; i < 10; i++) expect((await m.saveProfile(token, { name: "Ana", birthday: "05/03" }, "9.9.9.9", NOW)).ok).toBe(true);
    expect(await m.saveProfile(token, { name: "Ana", birthday: "05/03" }, "9.9.9.9", NOW)).toMatchObject({ ok: false, code: "LINK_RATE_LIMITED" });
    expect((await m.saveProfile(token, { name: "Ana", birthday: "05/03" }, "8.8.8.8", NOW)).ok).toBe(true);
    expect((await m.saveProfile(token, { name: "Ana", birthday: "05/03" }, "9.9.9.9", new Date(NOW.getTime() + 3_600_000))).ok).toBe(true);
  });

  it("profileUrlFor: só no 1º agendamento de cliente sem aniversário e com a chave ligada", async () => {
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,price_cents,duration_min) values (${A},'Corte',5000,30) returning id`;
    const [{ id: nova }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Nova','+5511977000003') returning id`;
    const appt = async (at: string) =>
      (await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status)
        values (${A},${nova},${svc},5000,${at},${at}::timestamptz + interval '30 minutes','confirmed') returning id`)[0].id as string;
    const first = await appt("2031-04-01T13:00:00Z");
    const args = { clientId: nova, appointmentId: first, hasBirthday: false, hasPhone: true };
    expect(await m.profileUrlFor(A, args, true, NOW)).toMatch(/\/c\/[A-Za-z0-9_-]{43}$/);
    expect(await m.profileUrlFor(A, args, false, NOW)).toBeNull();
    expect(await m.profileUrlFor(A, { ...args, hasBirthday: true }, true, NOW)).toBeNull();
    const second = await appt("2031-04-08T13:00:00Z");
    expect(await m.profileUrlFor(A, { ...args, appointmentId: second }, true, NOW)).toBeNull();
  });
});
