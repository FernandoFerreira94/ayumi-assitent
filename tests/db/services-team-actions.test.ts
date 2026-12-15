// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "", tenantId: "", role: "owner" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ ...me, userName: "x", userEmail: "x@x.com" });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Gravação de "quem faz" e de serviço próprio, com as permissões conferidas no banco. */
d("serviços por profissional: ações (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let db: typeof import("@/db/client");
  let team: typeof import("@/features/services/team-core");
  let act: typeof import("@/features/services/actions");
  let A: string, B: string, ana: string, bia: string, carla: string, zu: string, alheia: string;
  const sfx = Date.now();

  const pro = async (tenant: string, name: string, bond: string, active = true) =>
    (
      await admin`insert into professionals (tenant_id, display_name, bond, active)
        values (${tenant}, ${name}, ${bond}, ${active}) returning id`
    )[0]!.id as string;
  const asOwner = () => (me = { userId: "o", tenantId: A, role: "owner", professionalId: null });
  const asAdmin = () => (me = { userId: "g", tenantId: A, role: "admin", professionalId: null });
  const asPro = (id: string) => (me = { userId: "p", tenantId: A, role: "professional", professionalId: id });

  const one = (id: string, priceCents: number | null = null, durationMin: number | null = null) => ({
    id,
    priceCents,
    durationMin,
  });
  const form = (name: string, extra: { id?: string; assign?: object; price?: string } = {}) => {
    const fd = new FormData();
    const base = { name, durationMin: "30", price: extra.price ?? "40", bufferMin: "0", color: "lav", bookable: "on" };
    for (const [k, v] of Object.entries(base)) fd.set(k, v);
    if (extra.id) fd.set("id", extra.id);
    if (extra.assign) fd.set("assign", JSON.stringify(extra.assign));
    return fd;
  };
  const save = (fd: FormData) => act.saveService(null, fd);
  const idOf = async (name: string) =>
    (await admin`select id from services where tenant_id = ${A} and name = ${name}`)[0]?.id as string;
  const rowOf = async (name: string) =>
    (await admin`select assign_all, owner_professional_id, price_cents from services
      where tenant_id = ${A} and name = ${name}`)[0];
  const of = async (professionalId: string) =>
    (await db.withTenant(A, (tx) => team.servicesForProfessional(tx, professionalId))).map((s) => [
      s.name,
      s.priceCents,
      s.durationMin,
    ]);
  const links = async (name: string) =>
    (await admin`select l.professional_id from service_professionals l join services s on s.id = l.service_id
      where s.tenant_id = ${A} and s.name = ${name}`).map((r) => r.professional_id as string);

  beforeAll(async () => {
    db = await import("@/db/client");
    team = await import("@/features/services/team-core");
    act = await import("@/features/services/actions");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: A }] = await admin`insert into tenants (name) values (${"Ações A " + sfx}) returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values (${"Ações B " + sfx}) returning id`;
    ana = await pro(A, "Ana", "employee");
    bia = await pro(A, "Bia", "partner");
    carla = await pro(A, "Carla", "rent");
    zu = await pro(A, "Zu", "employee", false);
    alheia = await pro(B, "De outro salão", "employee");
  });
  afterAll(async () => {
    await admin`delete from appointments where tenant_id = ${A}`;
    await admin`delete from services where tenant_id = ${A}`;
    await admin`delete from tenants where id in (${A}, ${B})`;
    await admin.end();
  });

  it("dona escolhe quem faz, com o preço e o tempo de uma delas", async () => {
    asOwner();
    const assign = { all: false, pros: [one(ana), one(bia, 5500, 45)] };
    expect((await save(form("Sobrancelha", { assign }))).ok).toBe(true);
    expect(await of(ana)).toEqual([["Sobrancelha", 4000, 30]]);
    expect(await of(bia)).toEqual([["Sobrancelha", 5500, 45]]);
    expect((await rowOf("Sobrancelha"))!.assign_all).toBe(false);
  });

  it("Todas guarda só quem tem preço ou tempo próprio; editar sem o campo não mexe", async () => {
    asOwner();
    await save(form("Corte", { assign: { all: true, pros: [one(ana), one(bia, 0)] } }));
    expect(await links("Corte")).toEqual([bia]);
    expect((await save(form("Corte", { id: await idOf("Corte"), price: "50" }))).ok).toBe(true);
    expect(await links("Corte")).toEqual([bia]);
  });

  it("Escolher sem ninguém que faça é recusado, sem gravar nada", async () => {
    asOwner();
    for (const pros of [[], [one(zu), one(carla)]]) {
      const res = await save(form("Vazio", { assign: { all: false, pros } }));
      expect(res).toMatchObject({ ok: false, code: "VALIDATION", field: "assign" });
    }
    expect(await rowOf("Vazio")).toBeUndefined();
  });

  it("profissional de outro salão é recusada, sem gravar nada", async () => {
    asOwner();
    const res = await save(form("Forjado", { assign: { all: false, pros: [one(ana), one(alheia)] } }));
    expect(res).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(await rowOf("Forjado")).toBeUndefined();
  });

  it("quem aluga cria o próprio; CLT não cria; nome repetido vale por dona", async () => {
    asOwner();
    await save(form("Unha"));
    asPro(carla);
    expect((await save(form("Unha"))).ok).toBe(true);
    expect(await save(form("Unha"))).toMatchObject({ ok: false, code: "NAME_TAKEN" });
    expect((await save(form("Pedicure", { assign: { all: false, pros: [one(ana)] } }))).ok).toBe(true);
    expect((await rowOf("Pedicure"))!.owner_professional_id).toBe(carla);
    expect(await links("Pedicure")).toEqual([]);
    asPro(ana);
    expect(await save(form("Outro"))).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("gerente e dona não mexem no serviço próprio", async () => {
    const id = await idOf("Pedicure");
    for (const as of [asAdmin, asOwner]) {
      as();
      expect(await save(form("Pedicure", { id, price: "1" }))).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await act.setServiceActive(id, false)).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await act.duplicateService(id)).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await act.applyServicePrice(id, [], false)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    expect((await rowOf("Pedicure"))!.price_cents).toBe(4000);
  });

  it("quem aluga não mexe no serviço do estabelecimento", async () => {
    asPro(carla);
    const id = await idOf("Corte");
    expect(await act.setServiceActive(id, false)).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("copiar mantém quem faz e o preço dela", async () => {
    asOwner();
    expect((await act.duplicateService(await idOf("Sobrancelha"))).ok).toBe(true);
    expect((await rowOf("Sobrancelha (cópia)"))!.assign_all).toBe(false);
    expect((await links("Sobrancelha (cópia)")).sort()).toEqual([ana, bia].sort());
  });

  it("preço novo não alcança o horário de quem tem preço próprio", async () => {
    asOwner();
    const id = await idOf("Sobrancelha");
    const [{ id: client }] = await admin`insert into clients (tenant_id, name) values (${A}, 'Cliente') returning id`;
    const book = async (professionalId: string, hour: number) => {
      const starts = new Date(`2032-01-05T${hour}:00:00Z`);
      const ends = new Date(starts.getTime() + 30 * 60_000);
      const [{ id: appt }] = await admin`insert into appointments
        (tenant_id, professional_id, client_id, service_id, starts_at, ends_at, price_cents, status)
        values (${A}, ${professionalId}, ${client}, ${id}, ${starts}, ${ends}, 4000, 'confirmed') returning id`;
      await admin`insert into appointment_services (tenant_id, appointment_id, service_id, duration_min, price_cents, position)
        values (${A}, ${appt}, ${id}, 30, 4000, 0)`;
      return appt as string;
    };
    const daAna = await book(ana, 12);
    await book(bia, 14);
    const res = await save(form("Sobrancelha", { id, price: "45", assign: { all: false, pros: [one(ana), one(bia, 5500, 45)] } }));
    expect(res).toMatchObject({ ok: true, data: { reprice: { eligible: [{ id: daAna }], kept: 1 } } });
  });

  it("passar para o estabelecimento: só a dona e só depois que ela deixa o aluguel", async () => {
    const id = await idOf("Pedicure");
    asOwner();
    expect(await act.transferToSalon(id)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    await admin`update professionals set bond = 'employee' where id = ${carla}`;
    asAdmin();
    expect(await act.transferToSalon(id)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    asOwner();
    expect((await act.transferToSalon(id)).ok).toBe(true);
    expect(await rowOf("Pedicure")).toMatchObject({ assign_all: false, owner_professional_id: null });
    expect(await links("Pedicure")).toEqual([carla]);
  });
});
