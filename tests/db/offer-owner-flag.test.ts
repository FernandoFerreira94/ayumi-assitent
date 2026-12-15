// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Terms } from "@/features/team/terms";

const me = { userId: "u1", tenantId: "", role: "owner", professionalId: null as string | null };
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => me);
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("@/features/google/sync", () => ({ syncAppointmentSafe: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const terms = (bond: Terms["bond"], canOwnOffers: boolean | null): Terms => ({
  bond,
  commissionPct: null,
  salaryCents: null,
  salonPct: bond === "partner" ? 40 : null,
  rentCents: bond === "rent" ? 10000 : null,
  rentPeriod: bond === "rent" ? "week" : null,
  payoutTo: "salon",
  canOwnOffers,
});

d("chave do contrato e desativação (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, corte: string, ana: string, bia: string, cli: string;
  let team: typeof import("@/features/team/actions");
  let actor: typeof import("@/features/wallet/offer-actor");
  let withTenant: typeof import("@/db/client").withTenant;

  beforeAll(async () => {
    team = await import("@/features/team/actions");
    actor = await import("@/features/wallet/offer-actor");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Chave') returning id`;
    me.tenantId = T;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name) values (${T},'Ana') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name) values (${T},'Bia') returning id`;
    [{ id: corte }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',30,5000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Maria','+5511944400001') returning id`;
  });
  afterAll(async () => admin.end());

  const template = async (name: string, createdBy: string | null) =>
    (await admin`insert into package_templates
      (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents, professional_ids, created_by_professional_id)
      values (${T}, 'sessions', ${name}, ${corte}, ${[corte]}, 4, 16000, ${[bia]}, ${createdBy}) returning id`)[0]!
      .id as string;
  const paused = async (id: string) =>
    (await admin`select paused from package_templates where id = ${id}`)[0]!.paused as boolean;
  const actorOf = (professionalId: string) =>
    withTenant(T, (tx) => actor.offerActorOf(tx, { role: "professional", professionalId }));

  it("vínculo de funcionária para aluguel, com a chave nunca mexida, passa a poder criar", async () => {
    expect(await actorOf(bia)).toBeNull();
    expect(await team.saveTerms(bia, terms("rent", null))).toMatchObject({ ok: true });
    expect(await actorOf(bia)).toEqual({ mode: "own", professionalId: bia });
  });

  it("desligar a chave pausa só o que a própria Bia criou", async () => {
    const dela = await template("Criada pela Bia", bia);
    const daDona = await template("Criada pela dona", null);
    expect(await team.saveTerms(bia, terms("rent", false))).toMatchObject({ ok: true });
    expect(await paused(dela)).toBe(true);
    expect(await paused(daDona)).toBe(false);
  });

  it("desativar passando para a Ana: o pacote vendido ganha a Ana e as ofertas só da Bia pausam", async () => {
    const id = await template("Só Bia", null);
    const [{ id: sold }] = await admin`insert into client_packages
      (tenant_id, client_id, template_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, professional_ids)
      values (${T}, ${cli}, ${id}, 'Só Bia', ${corte}, ${[corte]}, 4, 16000, current_date, ${[bia]}) returning id`;
    await admin`insert into appointments (tenant_id, professional_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${bia}, ${cli}, ${corte}, now() + interval '30 days', now() + interval '30 days 30 minutes', 5000, 'confirmed')`;
    expect(await team.removeProfessional(bia, { kind: "reassign", toProfessionalId: ana })).toMatchObject({ ok: true });
    const [row] = await admin`select professional_ids from client_packages where id = ${sold}`;
    expect(row!.professional_ids).toEqual([ana, bia].sort());
    expect(await paused(id)).toBe(true);
  });
});
