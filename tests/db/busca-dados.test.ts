// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/features/team/permissions";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("lupa: clientes e serviços (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let searchData: typeof import("@/features/search/data-core").searchData;
  const OWNER: Actor = { role: "owner", professionalId: null };
  const find = (me: Actor, q: string) => withTenant(T, (tx) => searchData(tx, me, q));
  const names = (list: { title: string }[]) => list.map((x) => x.title);

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ searchData } = await import("@/features/search/data-core"));
    admin = postgres(url!, { max: 1 });
    const tail = String(Date.now()).slice(-6);
    const [{ id: other }] = await admin`insert into tenants (name) values ('Outro salão') returning id`;
    await admin`insert into clients (tenant_id,name,phone_e164) values (${other},'Maria de Outro Salão',${`+551197${tail}9`})`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Salão da lupa') returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id,display_name,position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id,display_name,position) values (${T},'Bia',1) returning id`;
    const client = (name: string, n: number, extra: { by?: string; insta?: string; gone?: boolean } = {}) => admin`
      insert into clients (tenant_id,name,phone_e164,instagram,created_by_professional_id,anonymized_at)
      values (${T},${name},${`+551198${tail}${n}`},${extra.insta ?? null},${extra.by ?? null},${extra.gone ? new Date() : null})`;
    await client("Mariana Alves", 1, { by: ana });
    await client("Ana Márcia", 2, { by: bia, insta: "ana.unhas" });
    await client("Desconto 100%", 3);
    await client("Maria Removida", 4, { gone: true });
    const [{ id: gel }] = await admin`insert into services (tenant_id,name,duration_min,price_cents,assign_all)
      values (${T},'Esmaltação em gel',90,8000,false) returning id`;
    await admin`insert into services (tenant_id,name,duration_min,price_cents,assign_all) values (${T},'Maria-chiquinha',30,3000,false)`;
    await admin`insert into service_professionals (tenant_id,professional_id,service_id) values (${T},${ana},${gel})`;
  });
  afterAll(async () => admin.end());

  it("acha sem acento e sem maiúscula, quem começa com o texto vem antes, sem a removida nem a de outro salão", async () => {
    const r = await find(OWNER, "MAR");
    expect(names(r.clients)).toEqual(["Mariana Alves", "Ana Márcia"]);
    expect(names(r.services)).toEqual(["Maria-chiquinha"]);
  });

  it("acha pelo telefone e pelo @ do Instagram, e a linha abre a ficha", async () => {
    const [{ id, phone_e164 }] = await admin`select id, phone_e164 from clients where tenant_id = ${T} and name = 'Mariana Alves'`;
    const byPhone = await find(OWNER, String(phone_e164).slice(-6));
    expect(names(byPhone.clients)).toContain("Mariana Alves");
    expect(byPhone.clients.find((c) => c.title === "Mariana Alves")?.href).toBe(`/clientes?c=${id}`);
    expect(names((await find(OWNER, "@ana.unhas")).clients)).toEqual(["Ana Márcia"]);
  });

  it("% e _ são texto, não curinga", async () => {
    expect(names((await find(OWNER, "%")).clients)).toEqual(["Desconto 100%"]);
    expect(names((await find(OWNER, "_")).clients)).toEqual([]);
  });

  it("sem texto traz o começo da lista", async () => {
    const r = await find(OWNER, "");
    expect(names(r.clients)).toHaveLength(3);
    expect(names(r.services)).toHaveLength(2);
  });

  it("serviço mostra duração e preço e abre a lista filtrada", async () => {
    const [s] = (await find(OWNER, "esmaltacao")).services;
    expect(s.subtitle).toMatch(/^1h30 · R\$\s80,00$/);
    expect(s.href).toBe(`/servicos?q=${encodeURIComponent("Esmaltação em gel")}`);
  });

  it("profissional só acha as clientes dela e os serviços que faz", async () => {
    const me: Actor = { role: "professional", professionalId: ana };
    const r = await find(me, "");
    expect(names(r.clients)).toEqual(["Mariana Alves"]);
    expect(names(r.services)).toEqual(["Esmaltação em gel"]);
    expect(r.services[0].href).toBe("/meus-servicos");
    expect(names((await find(me, "marcia")).clients)).toEqual([]);
  });
});
