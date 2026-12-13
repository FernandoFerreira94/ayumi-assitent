// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment } from "@/features/payments/gateway";

// Aviso no celular do responsável simulado
const pushed: { title: string; body: string }[] = [];
vi.mock("@/features/push/webpush", () => ({
  pushFromEnv: () => ({
    send: async (_sub: unknown, p: { title: string; body: string }) => void pushed.push(p),
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const acc = { mpUserId: "777" };
const now = new Date("2031-03-10T15:00:00Z"); // 12h em Brasília, 5 dias depois da venda

d("pagamento do link do pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let ch: typeof import("@/features/payments/charges");
  let pl: typeof import("@/features/payments/package-link");
  let nt: typeof import("@/features/payments/notify");

  const pkg = async (over: { cancelled?: boolean } = {}) => {
    const [p] = await admin`insert into client_packages
      (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, expires_on, awaiting_cents, cancelled_at)
      values (${T}, ${C}, '5 Escovas', ${S}, ${[S]}::uuid[], 5, 22500, '2031-03-05', '2031-04-04', 22500,
        ${over.cancelled ? now : null}) returning id`;
    return p.id as string;
  };
  const charge = async (pkgId: string) => (await withTenant(T, (tx) => pl.openPackageCharge(tx, pkgId, now)))!;
  const pay = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: String(Math.floor(Math.random() * 1e9)),
    status: "approved",
    amountCents: 22500,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
    ...over,
  });
  const apply = (p: MpPayment) => withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now));
  const ledger = (id: string) =>
    admin`select kind, amount_cents, sessions, method, external_id, reverses_id from client_ledger where client_package_id = ${id} order by kind, amount_cents`;
  const row = async (id: string) =>
    (await admin`select awaiting_cents, expires_on::text as expires_on, cancelled_at from client_packages where id = ${id}`)[0];
  const status = async (id: string) => (await admin`select status from payments_online where id = ${id}`)[0].status;

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    ch = await import("@/features/payments/charges");
    pl = await import("@/features/payments/package-link");
    nt = await import("@/features/payments/notify");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    pushed.length = 0;
    await admin`delete from tenants`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode) values ('Studio Pacote','mercadopago') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,5000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into "user" (id,name,email) values ('pp1','Dona','pp1@t.test') on conflict do nothing`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'pp1','https://push.test/pp1','k','a')`;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("pago: ativa o pacote, libera 5 sessões e conta a validade do dia do pagamento", async () => {
    const id = await pkg();
    const c = await charge(id);
    const p = pay(c.id);
    expect(await apply(p)).toBe("package_paid");
    expect(await status(c.id)).toBe("paid");
    const r = await row(id);
    expect(r.awaiting_cents).toBeNull();
    expect(r.expires_on).toBe("2031-04-09"); // 30 dias contados de 10/03, não da venda
    const l = await ledger(id);
    expect(l).toHaveLength(2);
    expect(l.find((x) => x.kind === "session_grant")).toMatchObject({ sessions: 5 });
    expect(l.find((x) => x.kind === "payment")).toMatchObject({
      amount_cents: 22500,
      method: "pix",
      external_id: `mp:${p.id}`,
    });
  });

  it("webhook repetido: não duplica sessões nem pagamento", async () => {
    const id = await pkg();
    const c = await charge(id);
    const p = pay(c.id);
    expect(await apply(p)).toBe("package_paid");
    expect(await apply(p)).toBe("duplicate");
    expect(await ledger(id)).toHaveLength(2);
  });

  it("pago depois do cancelamento: vira crédito, sem sessões, e avisa a dona", async () => {
    const id = await pkg({ cancelled: true });
    const c = await charge(id).catch(() => null);
    // o link já aberto antes de cancelar continua pagável; simula a cobrança aberta
    const chargeId =
      c?.id ??
      (
        await admin`insert into payments_online (tenant_id, client_package_id, client_id, kind, amount_cents, link_token_hash, expires_at)
          values (${T}, ${id}, ${C}, 'package', 22500, 'h-cancel', ${new Date(now.getTime() + 86_400_000)}) returning id`
      )[0].id;
    const p = pay(chargeId);
    const applied = await apply(p);
    expect(applied).toBe("package_credit");
    expect(await status(chargeId)).toBe("paid");
    const l = await ledger(id);
    expect(l.map((x) => x.kind).sort()).toEqual(["credit_in", "payment"]);
    expect(l.every((x) => x.amount_cents === 22500 && x.sessions === 0)).toBe(true);
    await nt.notifyOwnerOutcome(T, { applied, chargeId, amountCents: 22500 }, now);
    expect(pushed).toHaveLength(1);
    expect(`${pushed[0].title} ${pushed[0].body}`).toContain("Ana pagou um pacote cancelado; o valor virou crédito");
  });

  it("valor diferente: mismatch, nada ativa", async () => {
    const id = await pkg();
    const c = await charge(id);
    expect(await apply(pay(c.id, { amountCents: 1000 }))).toBe("mismatch");
    expect(await status(c.id)).toBe("mismatch");
    expect((await row(id)).awaiting_cents).toBe(22500);
    expect(await ledger(id)).toHaveLength(0);
    await nt.notifyOwnerOutcome(T, { applied: "mismatch", chargeId: c.id, amountCents: 1000 }, now); // não lança
  });

  it("estorno de pacote ativado: anula o pagamento, mantém as sessões e não mexe no crédito", async () => {
    const id = await pkg();
    const c = await charge(id);
    const p = pay(c.id);
    await apply(p);
    expect(await apply({ ...p, status: "refunded" })).toBe("refunded");
    expect(await status(c.id)).toBe("refunded");
    const l = await ledger(id);
    expect(l.filter((x) => x.kind === "session_grant")).toHaveLength(1);
    expect(l.filter((x) => x.kind === "payment").map((x) => x.amount_cents)).toEqual([-22500, 22500]);
    expect((await row(id)).awaiting_cents).toBeNull();
    const { walletBalance } = await import("@/features/wallet/rules");
    const moves = await admin`select kind, amount_cents, appointment_id, client_package_id from client_ledger where client_id = ${C}`;
    expect(
      walletBalance(
        moves.map((m) => ({
          kind: m.kind,
          amountCents: m.amount_cents,
          sessions: 0,
          appointmentId: m.appointment_id,
          clientPackageId: m.client_package_id,
        })) as never,
      ),
    ).toBe(0);
    expect(await apply({ ...p, status: "refunded" })).toBe("duplicate");
  });
  it("estorno de pacote cancelado que virou crédito: o crédito sai junto", async () => {
    const id = await pkg({ cancelled: true });
    const [{ id: chargeId }] =
      await admin`insert into payments_online (tenant_id, client_package_id, client_id, kind, amount_cents, link_token_hash, expires_at)
        values (${T}, ${id}, ${C}, 'package', 22500, 'h-refund', ${new Date(now.getTime() + 86_400_000)}) returning id`;
    const p = pay(chargeId);
    expect(await apply(p)).toBe("package_credit");
    expect(await apply({ ...p, status: "refunded" })).toBe("refunded");
    const l = await ledger(id);
    expect(l.filter((x) => x.kind === "credit_in").map((x) => x.amount_cents)).toEqual([-22500, 22500]);
    expect(l.filter((x) => x.kind === "session_grant")).toHaveLength(0);
  });
  it("segundo pagamento distinto na mesma cobrança já ativada vira crédito; o mesmo id repetido é duplicado", async () => {
    const id = await pkg();
    const c = await charge(id);
    const p1 = pay(c.id);
    const p2 = pay(c.id, { method: "cartao" });
    expect(await apply(p1)).toBe("package_paid");
    expect(await apply(p2)).toBe("package_credit");
    expect(await apply(p2)).toBe("duplicate");
    expect(await apply(p1)).toBe("duplicate");
    const l = await ledger(id);
    expect(l.filter((x) => x.kind === "session_grant")).toHaveLength(1);
    expect(l.filter((x) => x.kind === "payment").map((x) => x.external_id).sort()).toEqual(
      [`mp:${p1.id}`, `mp:${p2.id}`].sort(),
    );
    expect(l.filter((x) => x.kind === "credit_in").map((x) => x.amount_cents)).toEqual([22500]);
    await nt.notifyOwnerOutcome(T, { applied: "package_credit", chargeId: c.id, amountCents: 22500 }, now);
    expect(pushed[0].title).toContain("duas vezes");
  });

  it("cancelar a venda pendente fecha a cobrança aberta do pacote", async () => {
    const id = await pkg();
    const c = await charge(id);
    const pk = await import("@/features/wallet/packages");
    expect(await withTenant(T, (tx) => pk.cancelPendingPackage(tx, id))).toBe("cancelled");
    expect(await status(c.id)).toBe("cancelled");
  });
  it("estorno anula só o crédito do próprio pagamento", async () => {
    const id = await pkg();
    const c = await charge(id);
    const p1 = pay(c.id);
    const p2 = pay(c.id, { method: "cartao" });
    await apply(p1);
    expect(await apply(p2)).toBe("package_credit");
    const credits = async () =>
      admin`select amount_cents, external_id, reverses_id, reason from client_ledger where client_package_id = ${id} and kind = 'credit_in' order by amount_cents`;
    expect((await credits())[0]).toMatchObject({ reason: "Pacote pago duas vezes pelo Mercado Pago" });
    expect(await apply({ ...p1, status: "refunded" })).toBe("refunded");
    expect(await credits()).toHaveLength(1); // o crédito do p2 segue
    expect(await apply({ ...p2, status: "refunded" })).toBe("refunded");
    const after = await credits();
    expect(after.map((x) => x.amount_cents)).toEqual([-22500, 22500]);
  });
});
