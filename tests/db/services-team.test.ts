// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** servicesForProfessional: o que ela faz do estabelecimento mais os próprios, com o preço e o tempo dela. */
d("serviços por profissional: leituras (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let db: typeof import("@/db/client");
  let team: typeof import("@/features/services/team-core");
  let A: string, B: string, ana: string, bia: string, carla: string, inativa: string;
  const sfx = Date.now();

  const pro = async (name: string, bond: string, position: number, active = true) =>
    (
      await admin`insert into professionals (tenant_id, display_name, bond, position, active)
        values (${A}, ${name}, ${bond}, ${position}, ${active}) returning id`
    )[0]!.id as string;
  const service = async (name: string, position: number, extra: Record<string, unknown> = {}) =>
    (
      await admin`insert into services ${admin({
        tenant_id: A,
        name,
        duration_min: 30,
        price_cents: 4000,
        position,
        ...extra,
      })} returning id`
    )[0]!.id as string;
  const link = (serviceId: string, professionalId: string, price: number | null = null, dur: number | null = null) =>
    admin`insert into service_professionals (tenant_id, service_id, professional_id, price_cents, duration_min)
      values (${A}, ${serviceId}, ${professionalId}, ${price}, ${dur})`;
  const of = (tenant: string, professionalId: string) =>
    db.withTenant(tenant, (tx) => team.servicesForProfessional(tx, professionalId));

  beforeAll(async () => {
    db = await import("@/db/client");
    team = await import("@/features/services/team-core");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: A }] = await admin`insert into tenants (name) values (${"Serviços A " + sfx}) returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values (${"Serviços B " + sfx}) returning id`;
    ana = await pro("Ana", "employee", 0);
    bia = await pro("Bia", "partner", 1);
    carla = await pro("Carla", "rent", 2);
    inativa = await pro("Zu", "employee", 3, false);

    const sobrancelha = await service("Sobrancelha", 1, { assign_all: false });
    await link(sobrancelha, ana);
    await link(sobrancelha, bia, 5500, 45);
    await service("Corte", 2);
    await service("Manicure", 3, { owner_professional_id: carla });
    const cilios = await service("Cílios", 4, { assign_all: false });
    await link(cilios, carla); // ligação antiga, de quando ela não era Aluguel
    await service("Pausado", 5, { bookable: false });
    await service("Excluído", 6, { active: false });
  });
  afterAll(async () => {
    await admin`delete from services where tenant_id = ${A}`; // antes: a dona do serviço é RESTRICT
    await admin`delete from tenants where id in (${A}, ${B})`;
    await admin.end();
  });

  const brief = async (id: string) =>
    (await of(A, id)).map((s) => [s.name, s.priceCents, s.durationMin, s.ownedByProfessional]);

  it("do estabelecimento: Todas e as escolhidas, com o preço dela", async () => {
    expect(await brief(ana)).toEqual([
      ["Sobrancelha", 4000, 30, false],
      ["Corte", 4000, 30, false],
    ]);
    expect(await brief(bia)).toEqual([
      ["Sobrancelha", 5500, 45, false],
      ["Corte", 4000, 30, false],
    ]);
  });

  it("Aluguel: só os próprios, mesmo com ligação antiga", async () => {
    expect(await brief(carla)).toEqual([["Manicure", 4000, 30, true]]);
  });

  it("inativa, inexistente ou de outro salão: nada", async () => {
    expect(await of(A, inativa)).toEqual([]);
    expect(await of(A, "00000000-0000-0000-0000-000000000000")).toEqual([]);
    expect(await of(B, ana)).toEqual([]);
  });
});
