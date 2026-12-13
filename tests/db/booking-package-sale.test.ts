// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const ids = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (_to: string, text: string) => {
      sent.push(text);
      return { id: `bps${++ids.n}` };
    },
  }),
}));
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("agendar vendendo o pacote numa transação só (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, TPL: string;
  let actions: typeof import("@/features/appointments/actions");
  let dates: typeof import("@/lib/dates");
  let pk: typeof import("@/features/wallet/packages");
  let withTenant: typeof import("@/db/client").withTenant;
  const MP = "mercadopago";

  const setup = async (depositMode: string, maxClients: number | null = null) => {
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance) values ('Studio Pacote','mercadopago','bps') returning id`;
    if (depositMode !== MP) await admin`update tenants set deposit_mode = ${depositMode} where id = ${T}`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r','TEST-pk',false,${new Date(Date.now() + 100 * 86_400_000)})`;
    session.tenantId = T;
    TPL = (await withTenant(T, (tx) =>
      pk.createTemplate(tx, T, {
        kind: "pay_x",
        name: "Pague 3 leve 4",
        serviceIds: [S],
        sessionsPaid: 3,
        sessionsTotal: 4,
        priceCents: 0,
        startsOn: null,
        endsOn: null,
        maxClients,
      }),
    ))!;
  };

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    actions = await import("@/features/appointments/actions");
    dates = await import("@/lib/dates");
    pk = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    await setup(MP);
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  const day = (n: number) => dates.addDays(dates.todayStr(), n);
  const plan = (over: Record<string, unknown> = {}) => ({
    templateId: TPL,
    mode: "full",
    via: "paid",
    method: "pix",
    priceCents: 30000,
    ...over,
  });
  const book = (p: object | null, extra: Record<string, string> = {}) => {
    const fd = new FormData();
    const base: Record<string, string> = {
      clientId: C,
      serviceIds: S,
      date: day(10),
      time: "14:00",
      ...(p ? { packageSale: JSON.stringify(p) } : {}),
      ...extra,
    };
    for (const [k, v] of Object.entries(base)) fd.set(k, v);
    return actions.createAppointment(null, fd);
  };
  const counts = async () => ({
    appts: (await admin`select count(*)::int n from appointments`)[0]!.n as number,
    pkgs: (await admin`select count(*)::int n from client_packages`)[0]!.n as number,
  });

  it("full + paid: pacote ativo e horário com a sessão 1 do pacote novo", async () => {
    const r = await book(plan());
    if (!r.ok) throw new Error(r.code);
    const [pkg] = await admin`select id, awaiting_cents, balance_cents, price_cents from client_packages`;
    expect(pkg).toMatchObject({ awaiting_cents: null, balance_cents: null, price_cents: 30000 });
    const [a] = await admin`select client_package_id from appointments where id = ${r.data.id}`;
    expect(a!.client_package_id).toBe(pkg!.id);
    expect(r.data.session).toMatchObject({ name: "Pague 3 leve 4", left: 3, total: 4 });
    const kinds = await admin`select kind from client_ledger where client_package_id = ${pkg!.id} order by kind`;
    expect(kinds.map((k) => k.kind)).toEqual(["payment", "session_grant", "session_reserve"]);
    expect(r.data).toMatchObject({ packageLink: null });
  });

  it("full + link manda o link na hora e o pacote fica pendente com a sessão reservada", async () => {
    const r = await book(plan({ via: "link", method: null }));
    if (!r.ok) throw new Error(r.code);
    expect(r.data.packageLink).toBe("sent");
    const [pkg] = await admin`select id, awaiting_cents from client_packages`;
    expect(pkg!.awaiting_cents).toBe(30000);
    expect((await admin`select client_package_id from appointments where id = ${r.data.id}`)[0]!.client_package_id).toBe(
      pkg!.id,
    );
    expect(sent.some((t) => t.includes("Pague"))).toBe(true);
  });

  it("split + link: pendente do sinal, com o restante a receber", async () => {
    const r = await book(plan({ mode: "split", via: "link", method: null, depositCents: 10000 }));
    if (!r.ok) throw new Error(r.code);
    expect(r.data.packageLink).toBe("sent");
    const [pkg] = await admin`select awaiting_cents, balance_cents, balance_link_at from client_packages`;
    expect(pkg).toMatchObject({ awaiting_cents: 10000, balance_cents: 20000, balance_link_at: null });
  });

  it("split + paid sem Mercado Pago: restante a receber, sem link agendado", async () => {
    await setup("pix_key");
    const r = await book(plan({ mode: "split", depositCents: 10000, restDate: day(20), restTime: "10:00" }));
    if (!r.ok) throw new Error(r.code);
    const [pkg] = await admin`select awaiting_cents, balance_cents, balance_link_at from client_packages`;
    expect(pkg).toMatchObject({ awaiting_cents: null, balance_cents: 20000, balance_link_at: null });
  });

  it("promoção e presente de aniversário não somam com o pacote vendido", async () => {
    const r = await book(plan(), { usePromotion: "1", useBirthdayGift: "1" });
    if (!r.ok) throw new Error(r.code);
    expect(r.data.promotion).toBeNull();
    expect(r.data.birthdayGift).toBeNull();
  });

  it("modelo esgotado: falha e nada fica gravado", async () => {
    await setup(MP, 1);
    const [other] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511977772222') returning id`;
    await admin`insert into client_packages (tenant_id, client_id, template_id, name, service_id, service_ids, sessions_total, price_cents, sold_on)
      values (${T}, ${other!.id}, ${TPL}, 'Pague 3 leve 4', ${S}, ${[S]}::uuid[], 4, 30000, ${dates.todayStr()})`;
    const r = await book(plan());
    expect(r).toMatchObject({ ok: false, code: "PROMO_SOLD_OUT" });
    expect(await counts()).toEqual({ appts: 0, pkgs: 1 });
  });

  it("horário ocupado: a venda do pacote também é desfeita", async () => {
    const first = await book(null);
    expect(first.ok).toBe(true);
    const r = await book(plan());
    expect(r).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await counts()).toEqual({ appts: 1, pkgs: 0 });
  });

  it("link sem Mercado Pago: PAY_LINK_OFF e nada gravado", async () => {
    await setup("pix_key");
    const r = await book(plan({ via: "link", method: null }));
    expect(r).toMatchObject({ ok: false, code: "PAY_LINK_OFF" });
    expect(await counts()).toEqual({ appts: 0, pkgs: 0 });
  });

  it("link para cliente sem telefone: NO_PHONE e nada gravado", async () => {
    await admin`update clients set phone_e164 = null where id = ${C}`;
    const r = await book(plan({ via: "link", method: null }));
    expect(r).toMatchObject({ ok: false, code: "NO_PHONE" });
    expect(await counts()).toEqual({ appts: 0, pkgs: 0 });
  });

  it("preço acima do modelo: VALIDATION e nada gravado", async () => {
    const r = await book(plan({ priceCents: 30001 }));
    expect(r).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await counts()).toEqual({ appts: 0, pkgs: 0 });
  });

  it("plano quebrado: VALIDATION sem tocar no banco", async () => {
    const r = await book(plan({ mode: "split" }));
    expect(r).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await counts()).toEqual({ appts: 0, pkgs: 0 });
  });
});
