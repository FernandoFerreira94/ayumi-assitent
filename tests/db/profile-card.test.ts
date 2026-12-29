// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("cartão de visita do Meu perfil (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string;
  let load: typeof import("@/features/salon/profile-card-server").loadProfileCard;
  const slug = "lua-cartao-teste";

  beforeAll(async () => {
    load = (await import("@/features/salon/profile-card-server")).loadProfileCard;
    admin = postgres(url!, { max: 2 });
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${A}`;
    await admin.end();
  });
  beforeEach(async () => {
    if (A) await admin`delete from tenants where id = ${A}`;
    [{ id: A }] = await admin`insert into tenants (name, owner_name, business_phone, segments, address, instagram, public_slug, public_booking_on)
      values ('Studio Lua', 'Ana', '+5512987654321', '{colorista}', 'Rua A, 1', '@studiolua', ${slug}, true) returning id`;
  });

  it("traz os dados prontos para a tela", async () => {
    expect(await load(A)).toMatchObject({
      name: "Studio Lua",
      ownerName: "Ana",
      phone: "(12) 98765-4321",
      address: "Rua A, 1",
      instagram: "studiolua",
      segments: ["colorista"],
      slug,
    });
  });

  it.each([
    ["link desligado", () => admin`update tenants set public_booking_on = false where id = ${A}`],
    ["conta só consulta", () => admin`update tenants set read_only_since = now() where id = ${A}`],
    ["conta encerrada", () => admin`update tenants set closed_at = now() where id = ${A}`],
  ])("sem Compartilhar: %s", async (_n, change) => {
    await change();
    expect((await load(A)).slug).toBeNull();
  });
});
