// @vitest-environment node
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { BillingGateway, MpPackPayment } from "@/features/billing/gateway";
import { ERROR_MESSAGES } from "@/lib/errors";

const session = { tenantId: "", userId: "u-owner", userEmail: "dona@teste.local", role: "owner" as string, professionalId: null };
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => ({ ...session, userName: "Dona" }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const gw = {
  createPreapproval: vi.fn(),
  getPreapproval: vi.fn(),
  getAuthorizedPayment: vi.fn(),
  cancelPreapproval: vi.fn(),
  updatePreapprovalAmount: vi.fn(),
  pausePreapproval: vi.fn(),
  resumePreapproval: vi.fn(),
  refundPayment: vi.fn(),
  createPackCheckout: vi.fn(),
  getPayment: vi.fn(),
  findPayments: vi.fn(),
  listAuthorizedPayments: vi.fn(),
} satisfies BillingGateway;
vi.mock("@/features/billing/mercadopago-billing", () => ({ createMercadoPagoBilling: () => gw }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-20T12:00:00Z");
const APP = "https://app.bubbly.app.br";
const MIN = 60_000;
const HOUR = 3_600_000;

d("compra de pacote de mensagens (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let buy: typeof import("@/features/billing/pack-purchase");
  let actions: typeof import("@/features/billing/pack-actions");
  let usage: typeof import("@/features/messaging/usage");
  let packs: typeof import("@/features/billing/packs");
  let db: ReturnType<typeof import("@/db/client").getDb>;
  let T: string;
  // `mp_payment_id` é único no banco e as linhas ficam entre os casos: ids novos a cada um
  let PAY: string;
  let PAY2: string;

  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const rows = () => admin`select * from billing_message_packs where tenant_id = ${T} order by created_at, id`;
  const row = async (id: string) => (await admin`select * from billing_message_packs where id = ${id}`)[0];
  const pack = async (o: { status?: string; createdAt?: Date } = {}) =>
    (
      await admin`insert into billing_message_packs
        (tenant_id, pack_id, messages, amount_cents, status, method, created_at)
        values (${T}, 'msgs_500', 500, 4490, ${o.status ?? "pending"}, 'pix', ${o.createdAt ?? ago(10 * MIN)})
        returning id`
    )[0].id as string;
  const payment = (ref: string | null, o: Partial<MpPackPayment> = {}): MpPackPayment => ({
    id: PAY,
    status: "approved",
    externalReference: ref,
    amountCents: 4490,
    currency: "BRL",
    collectorId: "111",
    approvedAt: ago(MIN),
    ...o,
  });
  const packLeft = async (now = NOW) => (await usage.loadWaBalance(T, now)).balance.packLeft;
  const logged = (spy: { mock: { calls: unknown[][] } }, msg: string) =>
    spy.mock.calls.map((c) => String(c[0])).filter((line) => line.includes(msg));
  const open = (o: { method?: "pix" | "card"; packId?: string } = {}, now = NOW) =>
    buy.openPackCheckout(db, gw, { tenantId: T, pack: packs.getPack(o.packId ?? "msgs_500")!, method: o.method ?? "pix" }, now);

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    buy = await import("@/features/billing/pack-purchase");
    actions = await import("@/features/billing/pack-actions");
    usage = await import("@/features/messaging/usage");
    packs = await import("@/features/billing/packs");
    db = (await import("@/db/client")).getDb();
  });
  beforeEach(async () => {
    // A conferência periódica olha todos os salões: compra de outro caso não pode entrar na contagem
    await admin`update billing_message_packs set status = 'cancelled' where status = 'pending'`;
    [{ id: T }] = await admin`insert into tenants (name, plan, whatsapp_provider)
      values ('Studio Lia', 'empresa', 'gupshup') returning id`;
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${T}, 'empresa_2_3', 'month', 'active', 9990)`;
    session.tenantId = T;
    session.role = "owner";
    PAY = randomUUID();
    PAY2 = randomUUID();
    Object.values(gw).forEach((f) => f.mockReset());
    let n = 0;
    gw.createPackCheckout.mockImplementation(async () => ({ url: `https://mp.test/pack/${++n}` }));
    gw.findPayments.mockResolvedValue([]);
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.stubEnv("BILLING_COURTESY_EMAILS", "");
    vi.stubEnv("MP_BILLING_COLLECTOR_ID", "111");
    vi.stubEnv("BETTER_AUTH_URL", APP);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await admin.end();
  });

  describe("applyPackPayment", () => {
    it("aprovado grava pagamento, data e validade e soma 500 ao saldo", async () => {
      const id = await pack();
      expect(await packLeft()).toBe(0);
      const r = await buy.applyPackPayment(db, payment(id), "111");
      expect(r).toEqual({ applied: "approved", tenantId: T });
      expect(await row(id)).toMatchObject({
        status: "approved",
        mp_payment_id: PAY,
        paid_at: ago(MIN),
        valid_until: new Date("2027-02-01T03:00:00Z"),
      });
      expect(await packLeft()).toBe(500);
    });

    it("o mesmo pagamento aplicado duas vezes ao mesmo tempo dá um pacote só", async () => {
      const id = await pack();
      const both = await Promise.all([
        buy.applyPackPayment(db, payment(id), "111"),
        buy.applyPackPayment(db, payment(id), "111"),
      ]);
      expect(both.map((r) => r.applied).sort()).toEqual(["approved", "unchanged"]);
      expect(await rows()).toHaveLength(1);
      expect(await packLeft()).toBe(500);
    });

    it.each(["rejected", "cancelled", "pending"] as const)(
      "%s não muda a linha, e o Pix aprovado depois na mesma compra entra",
      async (status) => {
        const id = await pack();
        const first = await buy.applyPackPayment(db, payment(id, { id: PAY2, status, approvedAt: null }), "111");
        expect(first.applied).toBe("unchanged");
        expect(await row(id)).toMatchObject({ status: "pending", mp_payment_id: null });
        expect((await buy.applyPackPayment(db, payment(id), "111")).applied).toBe("approved");
        expect(await packLeft()).toBe(500);
      },
    );

    it("segundo pagamento aprovado para a mesma compra: um pacote só e erro no log para devolver", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const id = await pack();
      await buy.applyPackPayment(db, payment(id), "111");
      const r = await buy.applyPackPayment(db, payment(id, { id: PAY2 }), "111");
      expect(r.applied).toBe("unchanged");
      expect((await row(id)).mp_payment_id).toBe(PAY);
      expect(await packLeft()).toBe(500);
      const lines = logged(error, "billing_pack_double_payment");
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(id);
      expect(lines[0]).toContain(PAY2);
    });

    it("pago em 31/12 às 23h50 e confirmado em janeiro vale até 31/01", async () => {
      const id = await pack({ createdAt: new Date("2027-01-01T02:45:00Z") });
      await buy.applyPackPayment(db, payment(id, { approvedAt: new Date("2027-01-01T02:50:00Z") }), "111");
      expect((await row(id)).valid_until).toEqual(new Date("2027-02-01T03:00:00Z"));
      expect(await packLeft(new Date("2027-01-10T12:00:00Z"))).toBe(500);
      expect(await packLeft(new Date("2027-02-01T03:00:00Z"))).toBe(0);
    });

    it("aprovado sem data usa a hora atual", async () => {
      const id = await pack();
      const before = Date.now();
      await buy.applyPackPayment(db, payment(id, { approvedAt: null }), "111");
      expect((await row(id)).paid_at.getTime()).toBeGreaterThanOrEqual(before);
    });

    it.each([
      ["valor de R$ 0,01", { amountCents: 1 }],
      ["moeda USD", { currency: "USD" }],
      ["outra conta", { collectorId: "999" }],
      ["sem conta", { collectorId: null }],
    ])("%s: ignorado, linha segue pending e o log não leva valores", async (_n, over) => {
      const out = vi.spyOn(console, "log").mockImplementation(() => {});
      const id = await pack();
      expect((await buy.applyPackPayment(db, payment(id, over), "111")).applied).toBe("ignored");
      expect((await row(id)).status).toBe("pending");
      const [line] = logged(out, "billing_pack_mismatch");
      expect(Object.keys(JSON.parse(line)).sort()).toEqual(["level", "msg", "packRowId", "time"]);
    });

    it("sem conta recebedora configurada, não confere a conta", async () => {
      const id = await pack();
      expect((await buy.applyPackPayment(db, payment(id, { collectorId: "999" }), null)).applied).toBe("approved");
    });

    it.each([null, "pre-1", "11111111-1111-4111-8111-111111111111"])("referência %s: ignorado", async (ref) => {
      const id = await pack();
      expect(await buy.applyPackPayment(db, payment(ref), "111")).toEqual({ applied: "ignored" });
      expect((await row(id)).status).toBe("pending");
    });

    it.each(["refunded", "charged_back"] as const)("%s do pagamento gravado tira o saldo, e é final", async (status) => {
      const id = await pack();
      await buy.applyPackPayment(db, payment(id), "111");
      expect((await buy.applyPackPayment(db, payment(id, { status }), "111")).applied).toBe("refunded");
      expect((await row(id)).status).toBe("refunded");
      expect(await packLeft()).toBe(0);
      expect((await buy.applyPackPayment(db, payment(id), "111")).applied).toBe("unchanged");
      expect((await row(id)).status).toBe("refunded");
    });

    it("reembolso de outro pagamento não mexe na compra aprovada", async () => {
      const id = await pack();
      await buy.applyPackPayment(db, payment(id), "111");
      const r = await buy.applyPackPayment(db, payment(id, { id: PAY2, status: "refunded" }), "111");
      expect(r.applied).toBe("unchanged");
      expect(await packLeft()).toBe(500);
    });

    it("reembolso que chega antes da aprovação fecha a linha", async () => {
      const id = await pack();
      expect((await buy.applyPackPayment(db, payment(id, { status: "refunded" }), "111")).applied).toBe("refunded");
      expect(await row(id)).toMatchObject({ status: "refunded", mp_payment_id: PAY });
    });

    it("cancelada por tempo e depois paga: aprovada", async () => {
      const id = await pack({ status: "cancelled" });
      expect((await buy.applyPackPayment(db, payment(id), "111")).applied).toBe("approved");
      expect(await packLeft()).toBe(500);
    });
  });

  describe("openPackCheckout", () => {
    it("grava a linha e manda ao Mercado Pago preço, endereços e vencimento tirados do servidor", async () => {
      expect(await open()).toEqual({ url: "https://mp.test/pack/1" });
      const [r] = await rows();
      expect(r).toMatchObject({
        pack_id: "msgs_500",
        messages: 500,
        amount_cents: 4490,
        status: "pending",
        method: "pix",
        checkout_url: "https://mp.test/pack/1",
      });
      expect(gw.createPackCheckout).toHaveBeenCalledExactlyOnceWith({
        packRowId: r.id,
        title: "Bubbly: pacote de 500 mensagens",
        amountCents: 4490,
        method: "pix",
        returnUrl: `${APP}/ajustes/whatsapp?comprou=1`,
        failureUrl: `${APP}/ajustes/whatsapp`,
        notificationUrl: `${APP}/api/billing/mercadopago?source_news=webhooks`,
        expiresAt: new Date(NOW.getTime() + 24 * HOUR),
      });
    });

    it("dois cliques juntos: uma linha e a mesma url", async () => {
      const [a, b] = await Promise.all([open(), open()]);
      expect(await rows()).toHaveLength(1);
      expect(a).toEqual(b);
    });

    it("reusa por até 23 h; outra forma ou outro pacote cria outra compra", async () => {
      const first = await open();
      expect(await open({}, new Date(NOW.getTime() + 22 * HOUR))).toEqual(first);
      expect(gw.createPackCheckout).toHaveBeenCalledTimes(1);
      expect(await open({ method: "card" })).not.toEqual(first);
      expect(await open({ packId: "msgs_1000" })).not.toEqual(first);
      expect(await open({}, new Date(NOW.getTime() + 23 * HOUR))).not.toEqual(first);
      expect(await rows()).toHaveLength(4);
    });

    it("falha no Mercado Pago: a linha fica e o novo clique a reaproveita com o mesmo vencimento", async () => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      gw.createPackCheckout.mockRejectedValueOnce(new Error("MP fora do ar"));
      expect(await open()).toEqual({ code: "BILLING_UNAVAILABLE" });
      expect(await rows()).toHaveLength(1);
      expect(await open({}, new Date(NOW.getTime() + HOUR))).toEqual({ url: "https://mp.test/pack/1" });
      expect(await rows()).toHaveLength(1);
      const [first, retry] = gw.createPackCheckout.mock.calls.map((c) => c[0]);
      expect(retry).toEqual(first);
    });

    it("não segura a trava enquanto espera o Mercado Pago", async () => {
      let free = false;
      gw.createPackCheckout.mockImplementation(async () => {
        // trava de transação: solta sozinha no fim do comando
        const [r] = await admin`select pg_try_advisory_xact_lock(hashtext(${`billing-pack:${T}`})) as ok`;
        free = r.ok;
        return { url: "https://mp.test/pack/1" };
      });
      await open();
      expect(free).toBe(true);
    });

    it("depois de 5 compras criadas em 1 h: WA_PACK_RATE_LIMITED, sem chamar o Mercado Pago", async () => {
      for (let i = 0; i < 5; i++) await pack({ status: "cancelled" });
      expect(await open()).toEqual({ code: "WA_PACK_RATE_LIMITED" });
      expect(gw.createPackCheckout).not.toHaveBeenCalled();
      expect(await rows()).toHaveLength(5);
      expect(await open({}, new Date(NOW.getTime() + HOUR))).toHaveProperty("url");
    });
  });

  describe("syncPendingPacks", () => {
    it("espera 2 min, menos quando é o próprio salão pedindo", async () => {
      const id = await pack({ createdAt: ago(MIN) });
      gw.findPayments.mockResolvedValue([payment(id)]);
      expect(await buy.syncPendingPacks(db, gw, NOW)).toEqual({ checked: 0, approved: 0, failed: 0 });
      expect(await buy.syncPendingPacks(db, gw, NOW, T)).toEqual({ checked: 1, approved: 1, failed: 0 });
      expect(gw.findPayments).toHaveBeenCalledExactlyOnceWith(id);
      expect((await row(id)).status).toBe("approved");
    });

    it("o aprovado vence os recusados, e o segundo aprovado vai para o log", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const id = await pack({ createdAt: ago(49 * HOUR) });
      // a API devolve do mais novo para o mais antigo
      gw.findPayments.mockResolvedValue([
        payment(id, { id: randomUUID(), status: "rejected", approvedAt: null }),
        payment(id, { id: PAY2 }),
        payment(id, { id: PAY }),
      ]);
      expect(await buy.syncPendingPacks(db, gw, NOW)).toMatchObject({ approved: 1 });
      expect(await row(id)).toMatchObject({ status: "approved", mp_payment_id: PAY });
      expect(logged(error, "billing_pack_double_payment")).toHaveLength(1);
    });

    it("sem aprovado, só vira cancelled depois de 48 h", async () => {
      const young = await pack({ createdAt: ago(47 * HOUR) });
      const old = await pack({ createdAt: ago(49 * HOUR) });
      expect(await buy.syncPendingPacks(db, gw, NOW)).toEqual({ checked: 2, approved: 0, failed: 0 });
      expect((await row(young)).status).toBe("pending");
      expect((await row(old)).status).toBe("cancelled");
    });

    it("falha numa compra não cancela ela nem para as outras", async () => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      const bad = await pack({ createdAt: ago(50 * HOUR) });
      const good = await pack();
      gw.findPayments.mockImplementation(async (ref: string) => {
        if (ref === bad) throw new Error("boom");
        return [payment(good)];
      });
      expect(await buy.syncPendingPacks(db, gw, NOW)).toEqual({ checked: 2, approved: 1, failed: 1 });
      expect((await row(bad)).status).toBe("pending");
      expect((await row(good)).status).toBe("approved");
    });
  });

  describe("actions", () => {
    const input = (o: Record<string, unknown> = {}) => ({ packId: "msgs_500", method: "pix", ...o });
    const refused = async (code: string, o: Record<string, unknown> = {}) => {
      expect(await actions.buyPackAction(input(o) as never)).toMatchObject({ ok: false, code });
      expect(gw.createPackCheckout).not.toHaveBeenCalled();
      expect(await rows()).toHaveLength(0);
    };

    it("a dona compra e recebe o link; valor mandado pelo navegador é ignorado", async () => {
      const r = await actions.buyPackAction(input({ cents: 1, amountCents: 1 }) as never);
      expect(r).toEqual({ ok: true, data: { url: "https://mp.test/pack/1" } });
      expect((await rows())[0].amount_cents).toBe(4490);
    });

    it.each(["admin", "professional"])("%s: FORBIDDEN", async (role) => {
      session.role = role;
      await refused("FORBIDDEN", { packId: "msgs_9" });
    });

    it.each([{ packId: "msgs_9" }, { method: "boleto" }, { packId: 500 }])("entrada %o: VALIDATION", async (over) => {
      await refused("VALIDATION", over);
    });

    it("cobrança desligada: BILLING_UNAVAILABLE", async () => {
      vi.stubEnv("BILLING_ENABLED", "false");
      await refused("BILLING_UNAVAILABLE");
    });

    it.each(["evolution", "meta"])("salão %s: BILLING_UNAVAILABLE", async (provider) => {
      await admin`update tenants set whatsapp_provider = ${provider} where id = ${T}`;
      await refused("BILLING_UNAVAILABLE");
    });

    it("plano atrasado: WA_PACK_PLAN_INACTIVE", async () => {
      await admin`update billing_subscriptions set status = 'past_due' where tenant_id = ${T}`;
      await refused("WA_PACK_PLAN_INACTIVE");
      expect(ERROR_MESSAGES.WA_PACK_PLAN_INACTIVE).toBe("Regularize seu plano em Ajustes > Plano para comprar mensagens.");
    });

    it("syncMyPacksAction confirma a compra paga nos últimos 30 min", async () => {
      expect(await actions.syncMyPacksAction()).toEqual({ ok: true, data: { confirmed: false } });
      const id = await pack({ createdAt: new Date(Date.now() - MIN) });
      gw.findPayments.mockResolvedValue([payment(id, { approvedAt: new Date() })]);
      expect(await actions.syncMyPacksAction()).toEqual({ ok: true, data: { confirmed: true } });
      await admin`update billing_message_packs set paid_at = now() - interval '31 minutes' where id = ${id}`;
      expect(await actions.syncMyPacksAction()).toEqual({ ok: true, data: { confirmed: false } });
    });

    it("syncMyPacksAction não lê compra de outro salão e é só da dona", async () => {
      const [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
      await admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status, paid_at)
        values (${other}, 'msgs_500', 500, 4490, 'approved', now()),
               (${other}, 'msgs_500', 500, 4490, 'pending', null)`;
      expect(await actions.syncMyPacksAction()).toEqual({ ok: true, data: { confirmed: false } });
      expect(gw.findPayments).not.toHaveBeenCalled();
      session.role = "admin";
      expect(await actions.syncMyPacksAction()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    });
  });
});
