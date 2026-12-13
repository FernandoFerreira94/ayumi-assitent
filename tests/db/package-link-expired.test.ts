// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PaymentGateway } from "@/features/payments/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("link de pacote vencido (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let pl: typeof import("@/features/payments/package-link");
  let sync: typeof import("@/features/payments/sync-run");
  const NOW = new Date("2031-03-05T15:00:00Z");
  const LATER = new Date(NOW.getTime() + 49 * 3_600_000);
  const gw = {} as PaymentGateway;

  const pkg = async (over: { cancelled?: boolean } = {}) => {
    const [p] = await admin`insert into client_packages
      (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, awaiting_cents, cancelled_at)
      values (${T}, ${C}, '5 Escovas', ${S}, ${[S]}::uuid[], 5, 22500, '2031-03-05', 22500, ${over.cancelled ? NOW : null}) returning id`;
    return p.id as string;
  };
  const open = async (id: string) => {
    const c = (await withTenant(T, (tx) => pl.openPackageCharge(tx, id, NOW)))!;
    await admin`update payments_online set created_at = ${new Date(NOW.getTime() - 3_600_000)} where id = ${c.id}`;
    return c;
  };
  const pushes = () => {
    const calls: { title: string; body: string }[] = [];
    return { calls, port: { send: async (_s: unknown, p: { title: string; body: string }) => void calls.push(p) } };
  };

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    ({ withTenant } = await import("@/db/client"));
    pl = await import("@/features/payments/package-link");
    sync = await import("@/features/payments/sync-run");
    admin = postgres(url!, { max: 2 });
  });
  beforeEach(async () => {
    await admin`delete from tenants`;
    [{ id: T }] = await admin`insert into tenants (name, deposit_mode) values ('Studio Pacote','mercadopago') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,5000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into "user" (id, name, email) values ('u1', 'Dona', 'u1@t.test') on conflict do nothing`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, 'u1', 'e1', 'p', 'a')`;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("vence o link do pacote ainda aguardando: avisa a dona e não cancela nada", async () => {
    const id = await pkg();
    await open(id);
    const p = pushes();
    expect(await sync.runPaymentsSync(gw, LATER, p.port)).toMatchObject({ expired: 1 });
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].title).toBe("O link do pacote de Ana venceu");
    expect(p.calls[0].body).toMatch(/Reenviar link/);
    expect(p.calls[0].body).toMatch(/cancele/i);
    const [row] = await admin`select cancelled_at, awaiting_cents from client_packages where id = ${id}`;
    expect(row.cancelled_at).toBeNull();
    expect(row.awaiting_cents).toBe(22500);
  });

  it("pacote cancelado: vence em silêncio", async () => {
    const id = await pkg();
    await open(id);
    await admin`update client_packages set cancelled_at = ${NOW} where id = ${id}`;
    const p = pushes();
    expect(await sync.runPaymentsSync(gw, LATER, p.port)).toMatchObject({ expired: 1 });
    expect(p.calls).toHaveLength(0);
  });

  it("linkExpired na carteira: só com link vencido e sem cobrança aberta", async () => {
    const { clientPackageList } = await import("@/features/wallet/packages");
    const id = await pkg();
    expect((await withTenant(T, (tx) => clientPackageList(tx, C, "2031-03-05")))[0]!.linkExpired).toBe(false);
    await open(id);
    expect((await withTenant(T, (tx) => clientPackageList(tx, C, "2031-03-05")))[0]!.linkExpired).toBe(false);
    await sync.runPaymentsSync(gw, LATER, null);
    expect((await withTenant(T, (tx) => clientPackageList(tx, C, "2031-03-05")))[0]!.linkExpired).toBe(true);
    // Reenviar: nova cobrança aberta, deixa de estar vencido
    await withTenant(T, (tx) => pl.openPackageCharge(tx, id, LATER));
    expect((await withTenant(T, (tx) => clientPackageList(tx, C, "2031-03-05")))[0]!.linkExpired).toBe(false);
  });
});
