// @vitest-environment node
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("presente de aniversário (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let gift: typeof import("@/features/clients/birthday-gift");
  let promos: typeof import("@/features/wallet/promotions");
  const cli: string[] = [];
  let other: string; // cliente do outro estabelecimento

  const TODAY = "2031-01-10"; // "hoje" do parabéns; a validade é hoje + 30 dias = 2031-02-09

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    gift = await import("@/features/clients/birthday-gift");
    promos = await import("@/features/wallet/promotions");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Presente') returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values ('Outro Presente') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',30,9000) returning id`;
    for (let i = 0; i < 8; i++) {
      const [{ id }] =
        await admin`insert into clients (tenant_id,name,phone_e164) values (${T},${"P" + i},${"+55119777700" + i}) returning id`;
      cli.push(id);
    }
    [{ id: other }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T2},'Fora','+5511977770099') returning id`;
  });
  afterAll(async () => admin.end());

  const offer = (pct: number | null, days = 30) =>
    admin`update tenants set birthday_offer_pct = ${pct}, birthday_offer_days = ${days} where id = ${T}`;
  const ensure = (clientId: string, today = TODAY) =>
    withTenant(T, (tx) => gift.ensureGift(tx, T, clientId, today));
  let slot = 0;
  const book = (clientId: string, extra: Partial<Parameters<typeof core.insertAppointment>[2]> = {}) => {
    const n = slot++;
    return withTenant(T, (tx) =>
      core.insertAppointment(tx, T, {
        clientId,
        serviceIds: [svc],
        date: `2031-01-${String(11 + (n % 18)).padStart(2, "0")}`,
        time: `${String(9 + Math.floor(n / 18)).padStart(2, "0")}:00`,
        useBirthdayGift: true,
        ...extra,
      }),
    );
  };
  const giftRow = async (clientId: string) =>
    (await admin`select * from birthday_gifts where client_id = ${clientId}`)[0];

  it("oferta desligada: não cria presente", async () => {
    await offer(null);
    expect(await ensure(cli[0]!)).toBeNull();
    expect(await giftRow(cli[0]!)).toBeUndefined();
  });

  it("oferta ligada: cria 1 por ano e a 2ª chamada devolve o mesmo", async () => {
    await offer(15, 30);
    const a = await ensure(cli[0]!);
    expect(a).toEqual({ pct: 15, validUntil: "2031-02-09" });
    // mudar a oferta depois não mexe no que já foi autorizado
    await offer(25, 10);
    expect(await ensure(cli[0]!)).toEqual(a);
    const rows = await admin`select count(*)::int as n from birthday_gifts where client_id = ${cli[0]}`;
    expect(rows[0]!.n).toBe(1);
    await offer(15, 30);
    // outro ano = outro presente
    expect(await ensure(cli[0]!, "2032-01-10")).toEqual({ pct: 15, validUntil: "2032-02-09" });
  });

  it("cliente anonimizada, de outro estabelecimento ou inexistente: nada", async () => {
    await admin`update clients set anonymized_at = now() where id = ${cli[7]}`;
    expect(await ensure(cli[7]!)).toBeNull();
    expect(await ensure(other)).toBeNull();
    expect(await ensure("00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("agendar dentro do prazo aplica o % e liga o presente ao horário", async () => {
    await ensure(cli[1]!);
    const r = await book(cli[1]!);
    if (!r.ok) throw new Error(r.code);
    const [a] =
      await admin`select price_cents, discount_cents, discount_kind, discount_value, birthday_gift_id from appointments where id = ${r.data.id}`;
    expect(a).toMatchObject({ price_cents: 7650, discount_cents: 1350, discount_kind: "brl", discount_value: 1350 });
    const g = (await giftRow(cli[1]!))!;
    expect(a!.birthday_gift_id).toBe(g.id);
    expect(g.appointment_id).toBe(r.data.id);
    expect(r.data.birthdayGift).toEqual({ pct: 15, offCents: 1350 });
    // um presente vale uma vez: o 2º horário sai pelo preço cheio
    const again = await book(cli[1]!);
    if (!again.ok) throw new Error(again.code);
    expect(again.data.birthdayGift).toBeNull();
    const [b] = await admin`select price_cents from appointments where id = ${again.data.id}`;
    expect(b!.price_cents).toBe(9000);
  });

  it("sem pedir (interruptor desligado) o presente não entra", async () => {
    await ensure(cli[2]!);
    const r = await book(cli[2]!, { useBirthdayGift: false });
    expect(r.ok && r.data.birthdayGift).toBeNull();
    expect((await giftRow(cli[2]!))!.appointment_id).toBeNull();
  });

  it("promoção ativa ou desconto digitado: o presente não soma e continua livre", async () => {
    await ensure(cli[3]!);
    const manual = await book(cli[3]!, { discount: { kind: "brl", value: 500 } });
    expect(manual.ok && manual.data.birthdayGift).toBeNull();
    expect((await giftRow(cli[3]!))!.appointment_id).toBeNull();

    const promoId = (await withTenant(T, (tx) =>
      promos.createPromotion(tx, T, {
        name: "Verão",
        discount: { kind: "pct", value: 10 },
        serviceIds: [svc],
        startsOn: null,
        endsOn: null,
        maxClients: null,
      }),
    ))!;
    const withPromo = await book(cli[3]!, { usePromotion: true });
    if (!withPromo.ok) throw new Error(withPromo.code);
    expect(withPromo.data.promotion).not.toBeNull();
    expect(withPromo.data.birthdayGift).toBeNull();
    const [a] = await admin`select discount_cents, birthday_gift_id from appointments where id = ${withPromo.data.id}`;
    expect(a).toMatchObject({ discount_cents: 900, birthday_gift_id: null });
    expect((await giftRow(cli[3]!))!.appointment_id).toBeNull();
    await withTenant(T, (tx) => promos.deletePromotion(tx, promoId));
  });

  it("vencido não aplica", async () => {
    await ensure(cli[4]!); // vale até 2031-02-09
    const late = await book(cli[4]!, { date: "2031-03-01" });
    expect(late.ok && late.data.birthdayGift).toBeNull();
    const lastDay = await book(cli[4]!, { date: "2031-02-09" });
    expect(lastDay.ok && lastDay.data.birthdayGift?.pct).toBe(15);
  });

  it("cancelar ou faltar libera o presente; desfazer pega de volta se ainda estiver livre", async () => {
    await ensure(cli[5]!);
    const r = await book(cli[5]!);
    if (!r.ok) throw new Error(r.code);
    expect((await giftRow(cli[5]!))!.appointment_id).toBe(r.data.id);

    await withTenant(T, (tx) => core.setStatus(tx, r.data.id, "cancelled"));
    expect((await giftRow(cli[5]!))!.appointment_id).toBeNull();

    // livre de novo: o próximo horário usa
    const second = await book(cli[5]!);
    if (!second.ok) throw new Error(second.code);
    expect(second.data.birthdayGift?.pct).toBe(15);

    // Desfazer o cancelamento do 1º: o presente já é do 2º, o 1º fica como estava (sem tirar do 2º)
    await withTenant(T, (tx) => core.setStatus(tx, r.data.id, "pending_confirmation"));
    expect((await giftRow(cli[5]!))!.appointment_id).toBe(second.data.id);

    // faltou também libera
    await withTenant(T, (tx) => core.setStatus(tx, second.data.id, "no_show", new Date("2032-06-01T12:00:00Z")));
    expect((await giftRow(cli[5]!))!.appointment_id).toBeNull();
    // desfazer a falta (sem outro dono) devolve o presente ao horário
    await withTenant(T, (tx) => core.setStatus(tx, second.data.id, "pending_confirmation"));
    expect((await giftRow(cli[5]!))!.appointment_id).toBe(second.data.id);
  });

  it("outro estabelecimento não enxerga nem pega o presente (RLS)", async () => {
    await ensure(cli[6]!);
    const g = (await giftRow(cli[6]!))!;
    expect(await withTenant(T2, (tx) => gift.pickBirthdayGift(tx, cli[6]!, "2031-01-20"))).toBeNull();
    const seen = await withTenant(T2, (tx) => tx.execute(sql`select id from birthday_gifts where id = ${g.id}`));
    expect(seen.length).toBe(0);
    expect(await withTenant(T, (tx) => gift.pickBirthdayGift(tx, cli[6]!, "2031-01-20"))).toMatchObject({
      id: g.id,
      pct: 15,
    });
  });

  it("corrida: dois horários ao mesmo tempo com o mesmo presente, só um ganha", async () => {
    const [{ id: racer }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Corrida','+5511977770055') returning id`;
    await ensure(racer);
    const results = await Promise.all([
      book(racer, { date: "2031-01-28", time: "15:00" }),
      book(racer, { date: "2031-01-29", time: "15:00" }),
      book(racer, { date: "2031-01-30", time: "15:00" }),
    ]);
    const winners = results.filter((x) => x.ok && x.data.birthdayGift);
    expect(winners.length).toBe(1);
    const [{ n }] = await admin`select count(*)::int as n from appointments where birthday_gift_id is not null and client_id = ${racer}`;
    expect(n).toBe(1);
  });

  it("UNIQUE (estabelecimento, cliente, ano) no banco", async () => {
    await expect(
      admin`insert into birthday_gifts (tenant_id, client_id, year, pct, valid_until) values (${T}, ${cli[0]}, 2031, 10, '2031-03-01')`,
    ).rejects.toThrow();
  });
});
