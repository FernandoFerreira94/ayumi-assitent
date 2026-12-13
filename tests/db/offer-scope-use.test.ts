// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, todayStr } from "@/lib/dates";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("uso respeita o escopo por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, corte: string, ana: string, bia: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let packages: typeof import("@/features/wallet/packages");
  let promos: typeof import("@/features/wallet/promotions");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    packages = await import("@/features/wallet/packages");
    promos = await import("@/features/wallet/promotions");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Escopo') returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name) values (${T},'Ana') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name) values (${T},'Bia') returning id`;
    [{ id: corte }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',30,5000) returning id`;
  });
  afterAll(async () => admin.end());

  let n = 0;
  const client = async () => {
    n++;
    const [{ id }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},${"E" + n},${"+55119777000" + (10 + n)}) returning id`;
    return id as string;
  };
  const book = async (clientId: string, professionalId: string, extra = {}) => {
    n++;
    const r = await withTenant(T, (tx) =>
      core.insertAppointment(tx, T, {
        clientId,
        professionalId,
        serviceIds: [corte],
        // Dentro da validade do pacote vendido hoje (90 dias): data distante faria a sessão vencer
        date: addDays(todayStr(), n),
        time: "10:00",
        ...extra,
      }),
    );
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };
  /** Vende um pacote de 4 sessões com o escopo dado (null = salão todo, como os vendidos antes da 0138). */
  const sell = async (clientId: string, scope: string[] | null) => {
    const [{ id: template }] = await admin`insert into package_templates
      (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents, professional_ids)
      values (${T}, 'sessions', '4 cortes', ${corte}, ${[corte]}, 4, 16000, ${scope}) returning id`;
    const sold = await withTenant(T, (tx) =>
      packages.sellPackage(tx, { tenantId: T, clientId, templateId: template, method: "pix", today: todayStr() }),
    );
    if (!sold.ok) throw new Error(sold.reason);
    return sold.id;
  };
  const reserves = async (appointmentId: string) =>
    (await admin`select 1 from client_ledger where appointment_id = ${appointmentId} and kind = 'session_reserve'`).length;
  const price = async (id: string) =>
    (await admin`select price_cents from appointments where id = ${id}`)[0]!.price_cents as number;

  it("a venda copia o escopo do modelo", async () => {
    const id = await sell(await client(), [bia]);
    const [row] = await admin`select professional_ids from client_packages where id = ${id}`;
    expect(row!.professional_ids).toEqual([bia]);
  });

  it("pacote só com a Bia: com a Ana cobra normal e a sessão fica guardada; com a Bia reserva", async () => {
    const c = await client();
    await sell(c, [bia]);
    const comAna = await book(c, ana);
    expect(comAna.session).toBeNull();
    expect(await reserves(comAna.id)).toBe(0);
    expect(await price(comAna.id)).toBe(5000);
    const comBia = await book(c, bia);
    expect(comBia.session).not.toBeNull();
    expect(await reserves(comBia.id)).toBe(1);
  });

  it("pacote vendido antes da migration (null) vale com a Ana", async () => {
    const c = await client();
    await sell(c, null);
    expect((await book(c, ana)).session).not.toBeNull();
  });

  it("promoção com escopo e 1 vaga: o atendimento com a Ana não consome a vaga", async () => {
    const id = await withTenant(T, (tx) =>
      promos.createPromotion(tx, T, {
        name: "Só Bia",
        discount: { kind: "pct", value: 20 },
        serviceIds: [corte],
        startsOn: null,
        endsOn: null,
        maxClients: 1,
      }),
    );
    await admin`update promotions set professional_ids = ${[bia]} where id = ${id!}`;
    expect((await book(await client(), ana, { usePromotion: true })).promotion).toBeNull();
    expect((await book(await client(), bia, { usePromotion: true })).promotion).toMatchObject({ used: 1 });
    await withTenant(T, (tx) => promos.deletePromotion(tx, id!));
  });
});
