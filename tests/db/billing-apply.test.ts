// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { MpAuthorizedPayment, MpPreapproval } from "@/features/billing/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-07T12:00:00Z");
const NEXT = new Date("2027-01-07T12:00:00Z");

d("transições da assinatura (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let apply: typeof import("@/features/billing/apply");
  let db: ReturnType<typeof import("@/db/client").getDb>;
  let A: string;
  let B: string;

  const sub = async (
    tenant: string,
    status: string,
    o: { mp?: string | null; interval?: "month" | "year"; amount?: number; replaces?: string | null } = {},
  ): Promise<string> => {
    const interval = o.interval ?? "month";
    const amount = o.amount ?? (interval === "year" ? 39900 : 3990);
    const [{ id }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, replaces_id)
      values (${tenant}, 'individual', ${interval}, ${status}, ${amount}, ${o.mp ?? null}, ${o.replaces ?? null})
      returning id`;
    return id;
  };
  const pre = (id: string, ref: string | null, o: Partial<MpPreapproval> = {}): MpPreapproval => ({
    id,
    status: "authorized",
    externalReference: ref,
    amountCents: 3990,
    currency: "BRL",
    interval: "month",
    nextPaymentAt: NEXT,
    ...o,
  });
  const ap = (id: string, mp: string, o: Partial<MpAuthorizedPayment> = {}): MpAuthorizedPayment => ({
    id,
    preapprovalId: mp,
    status: "processed",
    paymentStatus: "approved",
    paymentId: `pay-${id}`,
    amountCents: 3990,
    paidAt: NOW,
    ...o,
  });
  const row = async (id: string) => (await admin`select * from billing_subscriptions where id = ${id}`)[0];
  const payments = () => admin`select * from billing_payments order by created_at`;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    apply = await import("@/features/billing/apply");
    db = (await import("@/db/client")).getDb();
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
  });
  beforeEach(async () => {
    await admin`delete from billing_payments`;
    await admin`delete from billing_courtesy_grants`;
    await admin`delete from billing_subscriptions`;
    // Teste grátis já encerrado: a data da cobrança é só a do MP
    await admin`update tenants set trial_ends_at = '2026-12-01T00:00:00Z'`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("valor da linha diferente do preço de hoje: ativa pelo que foi gravado", async () => {
    const id = await sub(A, "pending", { amount: 2990 });
    expect((await apply.applyPreapproval(db, pre("pre-1", id), NOW)).applied).toBe("ignored");
    expect((await apply.applyPreapproval(db, pre("pre-1", id, { amountCents: 2990 }), NOW)).applied).toBe("activated");
  });

  it("authorized ativa a pending e grava next_payment_at e current_period_end", async () => {
    const id = await sub(A, "pending");
    const r = await apply.applyPreapproval(db, pre("pre-1", id), NOW);
    expect(r).toEqual({ applied: "activated", tenantId: A, cancelOldMpId: undefined });
    const s = await row(id);
    expect(s.status).toBe("active");
    expect(s.mp_preapproval_id).toBe("pre-1");
    expect(s.next_payment_at).toEqual(NEXT);
    expect(s.current_period_end).toEqual(NEXT);
  });

  it.each(["authorized", "paused"] as const)("linha expired e MP %s: devolve o id para cancelar e não muda nada", async (status) => {
    // Também com outro id de preapproval: a referência é a nossa linha vencida
    for (const [mpRow, tenant] of [["pre-1", A], [null, B]] as const) {
      const id = await sub(tenant, "expired", { mp: mpRow });
      const r = await apply.applyPreapproval(db, pre(mpRow ?? "pre-orfa", id, { status }), NOW);
      expect(r).toEqual({ applied: "ignored", tenantId: tenant, cancelOldMpId: mpRow ?? "pre-orfa" });
      expect(await row(id)).toMatchObject({ status: "expired", mp_preapproval_id: mpRow });
    }
  });

  it("assinou de novo com período já pago: o período vai até o fim dele, mesmo sem data do MP", async () => {
    const paidUntil = new Date("2027-02-10T12:00:00Z");
    const old = await sub(A, "canceled");
    await admin`update billing_subscriptions set current_period_end = ${paidUntil} where id = ${old}`;
    const id = await sub(A, "pending");
    expect((await apply.applyPreapproval(db, pre("pre-1", id, { nextPaymentAt: null }), NOW)).applied).toBe("activated");
    expect(await row(id)).toMatchObject({ next_payment_at: paidUntil, current_period_end: paidUntil });
  });

  it("a cancelada teve o pagamento estornado: sem piso, a data fica a do MP", async () => {
    const old = await sub(A, "canceled");
    await admin`update billing_subscriptions set current_period_end = '2027-12-10T12:00:00Z' where id = ${old}`;
    await admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status)
      values (${A}, ${old}, 'pay-refunded', 3990, 'refunded')`;
    const id = await sub(A, "pending");
    await apply.applyPreapproval(db, pre("pre-1", id), NOW);
    expect(await row(id)).toMatchObject({ next_payment_at: NEXT, current_period_end: NEXT });
  });

  describe("autorizada durante o teste grátis", () => {
    const FIRST = new Date("2027-01-08T03:00:00.000Z");
    beforeEach(async () => {
      await admin`update tenants set trial_ends_at = '2027-01-08T02:59:59.999Z' where id = ${A}`;
    });

    it.each([
      ["sem data", null],
      ["com data anterior ao fim do teste", NOW],
    ])("MP %s: o período vai até o fim do teste, também no reenvio", async (_n, nextPaymentAt) => {
      const id = await sub(A, "pending");
      expect((await apply.applyPreapproval(db, pre("pre-1", id, { nextPaymentAt }), NOW)).applied).toBe("activated");
      expect(await row(id)).toMatchObject({ next_payment_at: FIRST, current_period_end: FIRST });
      expect((await apply.applyPreapproval(db, pre("pre-1", id, { nextPaymentAt }), NOW)).applied).toBe("unchanged");
      expect(await row(id)).toMatchObject({ next_payment_at: FIRST, current_period_end: FIRST });
    });

    it("cortesia em curso: a data fica a do MP, sem o piso do teste", async () => {
      await admin`insert into billing_courtesy_grants (tenant_id, days, source, starts_at, ends_at)
        values (${A}, 30, 'admin', ${NOW}, ${new Date("2027-01-06T12:00:00Z")})`;
      const id = await sub(A, "pending");
      expect((await apply.applyPreapproval(db, pre("pre-1", id), NOW)).applied).toBe("activated");
      expect(await row(id)).toMatchObject({ next_payment_at: NEXT, current_period_end: NEXT });
    });

    it("data do MP posterior ao fim do teste prevalece", async () => {
      const later = new Date("2027-02-08T03:00:00.000Z");
      const id = await sub(A, "pending");
      await apply.applyPreapproval(db, pre("pre-1", id, { nextPaymentAt: later }), NOW);
      expect(await row(id)).toMatchObject({ next_payment_at: later, current_period_end: later });
    });
  });

  it("o mesmo aviso aplicado duas vezes não muda nada", async () => {
    const id = await sub(A, "pending");
    await apply.applyPreapproval(db, pre("pre-1", id), NOW);
    const before = await row(id);
    const again = await apply.applyPreapproval(db, pre("pre-1", id), new Date(NOW.getTime() + 60_000));
    expect(again.applied).toBe("unchanged");
    expect((await row(id)).status).toBe("active");
    expect((await row(id)).canceled_at).toBeNull();
    expect((await row(id)).current_period_end).toEqual(before.current_period_end);
  });

  it("pendente cancelada antes de ativar vence (expired); authorized depois não reativa e manda cancelar", async () => {
    const id = await sub(A, "pending");
    const c = await apply.applyPreapproval(db, pre("pre-1", id, { status: "cancelled" }), NOW);
    expect(c.applied).toBe("canceled");
    expect((await row(id)).status).toBe("expired");
    expect((await row(id)).canceled_at).toBeNull();
    const late = await apply.applyPreapproval(db, pre("pre-1", id, { status: "authorized" }), NOW);
    expect(late).toMatchObject({ applied: "ignored", cancelOldMpId: "pre-1" });
    expect((await row(id)).status).toBe("expired");
  });

  it("paused põe past_due; authorized sozinho não reativa, só pagamento aprovado", async () => {
    const id = await sub(A, "active", { mp: "pre-1" });
    expect((await apply.applyPreapproval(db, pre("pre-1", id, { status: "paused" }), NOW)).applied).toBe("past_due");
    expect((await row(id)).status).toBe("past_due");
    expect((await apply.applyPreapproval(db, pre("pre-1", id), NOW)).applied).toBe("unchanged");
    expect((await row(id)).status).toBe("past_due");
    expect((await apply.applyAuthorizedPayment(db, ap("1", "pre-1"), "pre-1", NOW)).applied).toBe("activated");
    expect((await row(id)).status).toBe("active");
  });

  it("recusa seguida de authorized atrasado mantém past_due", async () => {
    const id = await sub(A, "active", { mp: "pre-1" });
    await apply.applyAuthorizedPayment(db, ap("1", "pre-1", { paymentStatus: "rejected", paidAt: null }), "pre-1", NOW);
    expect((await apply.applyPreapproval(db, pre("pre-1", id), NOW)).applied).toBe("unchanged");
    expect((await row(id)).status).toBe("past_due");
  });

  it("pagamento rejected → past_due; approved → active; sem duplicar pagamento", async () => {
    const id = await sub(A, "active", { mp: "pre-1" });
    const bad = await apply.applyAuthorizedPayment(db, ap("1", "pre-1", { paymentStatus: "rejected", paidAt: null, statusDetail: "cc_rejected_other_reason" }), "pre-1", NOW);
    expect(bad).toEqual({ applied: "past_due", tenantId: A });
    expect((await row(id)).status).toBe("past_due");
    const good = await apply.applyAuthorizedPayment(db, ap("2", "pre-1"), "pre-1", NOW);
    expect(good).toEqual({ applied: "activated", tenantId: A });
    expect((await row(id)).status).toBe("active");
    // aviso repetido
    const rep = await apply.applyAuthorizedPayment(db, ap("2", "pre-1"), "pre-1", NOW);
    expect(rep.applied).toBe("unchanged");
    const rows = await payments();
    expect(rows).toHaveLength(2);
    expect(rows.map((p) => p.status).sort()).toEqual(["approved", "rejected"]);
    expect(rows.every((p) => p.tenant_id === A && p.subscription_id === id)).toBe(true);
  });

  it("o mesmo pagamento avança de status (pending → approved) sem nova linha", async () => {
    await sub(A, "active", { mp: "pre-1" });
    await apply.applyAuthorizedPayment(db, ap("1", "pre-1", { paymentStatus: "pending", paidAt: null }), "pre-1", NOW);
    await apply.applyAuthorizedPayment(db, ap("1", "pre-1"), "pre-1", NOW);
    const rows = await payments();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("approved");
    expect(rows[0].paid_at).toEqual(NOW);
  });

  it("refunded e charged_back marcam o pagamento e põem past_due; aprovado atrasado não desfaz", async () => {
    for (const status of ["refunded", "charged_back"] as const) {
      await admin`delete from billing_payments`;
      await admin`delete from billing_subscriptions`;
      const id = await sub(A, "active", { mp: "pre-1" });
      await apply.applyAuthorizedPayment(db, ap("1", "pre-1"), "pre-1", NOW);
      const r = await apply.applyAuthorizedPayment(db, ap("1", "pre-1", { paymentStatus: status }), "pre-1", NOW);
      expect(r.applied).toBe("past_due");
      expect((await row(id)).status).toBe("past_due");
      expect((await payments())[0].status).toBe(status);
      // leitura velha chegando depois não regride o pagamento
      await apply.applyAuthorizedPayment(db, ap("1", "pre-1"), "pre-1", NOW);
      expect((await payments())[0].status).toBe(status);
    }
  });

  it("preapproval com replaces_id devolve cancelOldMpId e cancela a antiga na mesma transação", async () => {
    const old = await sub(A, "active", { mp: "pre-old" });
    const neu = await sub(A, "pending", { interval: "year", replaces: old });
    const r = await apply.applyPreapproval(
      db,
      pre("pre-new", neu, { interval: "year", amountCents: 39900 }),
      NOW,
    );
    expect(r).toEqual({ applied: "activated", tenantId: A, cancelOldMpId: "pre-old" });
    expect((await row(old)).status).toBe("canceled");
    expect((await row(old)).canceled_at).toEqual(NOW);
    expect((await row(neu)).status).toBe("active");
    // repetir devolve cancelOldMpId de novo: o cancelamento no MP ainda não foi confirmado
    const again = await apply.applyPreapproval(
      db,
      pre("pre-new", neu, { interval: "year", amountCents: 39900 }),
      NOW,
    );
    expect(again).toMatchObject({ applied: "unchanged" });
    expect(again.cancelOldMpId).toBe("pre-old");
  });

  it("falha no meio desfaz tudo: a antiga continua active se a nova não pode ativar", async () => {
    const old = await sub(A, "active", { mp: "pre-old" });
    await sub(B, "active", { mp: "pre-b" });
    // 'pre-b' já pertence a outra linha: adotar esse id viola a unicidade e a transação inteira volta
    const neu = await sub(A, "pending", { replaces: old });
    await expect(apply.applyPreapproval(db, pre("pre-b", neu), NOW)).rejects.toThrow();
    expect((await row(old)).status).toBe("active");
    expect((await row(neu)).status).toBe("pending");
  });

  it("valor, moeda, intervalo ou external_reference diferentes: ignored e nada muda", async () => {
    const id = await sub(A, "pending");
    const other = await sub(B, "pending");
    const cases: MpPreapproval[] = [
      pre("pre-1", id, { amountCents: 100 }),
      pre("pre-1", id, { currency: "USD" }),
      pre("pre-1", id, { interval: "year" }),
      pre("pre-1", null),
      pre("pre-1", "não-é-uuid"),
      pre("pre-1", "33333333-3333-4333-8333-333333333333"),
    ];
    for (const mp of cases) {
      expect((await apply.applyPreapproval(db, mp, NOW)).applied).toBe("ignored");
    }
    expect((await row(id)).status).toBe("pending");
    expect((await row(id)).mp_preapproval_id).toBeNull();
    expect((await row(other)).status).toBe("pending");
  });

  it("preapproval de outro id do MP para linha já vinculada é ignorada", async () => {
    const id = await sub(A, "pending", { mp: "pre-1" });
    const r = await apply.applyPreapproval(db, pre("pre-outro", id), NOW);
    expect(r.applied).toBe("ignored");
    expect((await row(id)).status).toBe("pending");
  });

  it("pagamento com valor diferente, assinatura desconhecida ou preapproval trocada: ignored, sem gravar", async () => {
    await sub(A, "active", { mp: "pre-1" });
    expect((await apply.applyAuthorizedPayment(db, ap("1", "pre-1", { amountCents: 1 }), "pre-1", NOW)).applied).toBe("ignored");
    expect((await apply.applyAuthorizedPayment(db, ap("2", "pre-x"), "pre-x", NOW)).applied).toBe("ignored");
    expect((await apply.applyAuthorizedPayment(db, ap("3", "pre-2"), "pre-1", NOW)).applied).toBe("ignored");
    expect(await payments()).toHaveLength(0);
  });

  it("cobrança ainda sem pagamento (paymentId nulo) não grava nada", async () => {
    await sub(A, "active", { mp: "pre-1" });
    const r = await apply.applyAuthorizedPayment(db, ap("1", "pre-1", { paymentId: null, paymentStatus: "pending", paidAt: null }), "pre-1", NOW);
    expect(r.applied).toBe("unchanged");
    expect(await payments()).toHaveLength(0);
  });

  it("pagamento de assinatura cancelada é registrado mas não reativa", async () => {
    const id = await sub(A, "canceled", { mp: "pre-1" });
    const r = await apply.applyAuthorizedPayment(db, ap("1", "pre-1"), "pre-1", NOW);
    expect(r.applied).toBe("unchanged");
    expect((await row(id)).status).toBe("canceled");
    expect(await payments()).toHaveLength(1);
  });
  it("ativar zera read_only_since, purge_at e purge_warned_at só do próprio estabelecimento", async () => {
    await admin`update tenants set read_only_since = ${NOW}, purge_at = ${NEXT}, purge_warned_at = ${NOW} where id in (${A}, ${B})`;
    const id = await sub(A, "pending");
    expect((await apply.applyPreapproval(db, pre("pre-1", id), NOW)).applied).toBe("activated");
    const [a] = await admin`select read_only_since, purge_at, purge_warned_at from tenants where id = ${A}`;
    expect(a).toEqual({ read_only_since: null, purge_at: null, purge_warned_at: null });
    const [b] = await admin`select read_only_since, purge_at, purge_warned_at from tenants where id = ${B}`;
    expect(b.read_only_since).toEqual(NOW);
    expect(b.purge_at).toEqual(NEXT);
  });

  it("aviso repetido ou cancelamento não mexem nas datas do só consulta", async () => {
    const id = await sub(A, "canceled", { mp: "pre-1" });
    await admin`update tenants set read_only_since = ${NOW}, purge_at = ${NEXT} where id = ${A}`;
    await apply.applyPreapproval(db, pre("pre-1", id, { status: "cancelled" }), NOW);
    await apply.applyPreapproval(db, pre("pre-1", id), NOW);
    const [a] = await admin`select read_only_since, purge_at from tenants where id = ${A}`;
    expect(a.read_only_since).toEqual(NOW);
    expect(a.purge_at).toEqual(NEXT);
  });

  describe("o plano da conta segue o pagamento", () => {
    const planOf = async () => (await admin`select plan from tenants where id = ${A}`)[0]!.plan;
    beforeEach(async () => {
      await admin`update tenants set plan = 'empresa' where id = ${A}`;
    });

    it("pendente não muda nada; ativar o Individual passa a conta para Individual", async () => {
      const id = await sub(A, "pending");
      await apply.applyPreapproval(db, pre("pre-1", id, { status: "pending" }), NOW);
      expect(await planOf()).toBe("empresa");
      expect((await apply.applyPreapproval(db, pre("pre-1", id), NOW)).applied).toBe("activated");
      expect(await planOf()).toBe("individual");
    });

    it("descida agendada: o plano muda junto com a assinatura, na cobrança aprovada", async () => {
      const [{ id }] = await admin`insert into billing_subscriptions
        (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
        values (${A}, 'empresa_2_3', 'month', 'active', 12990, 'pre-e') returning id`;
      const change = {
        planId: "individual" as const,
        interval: "month" as const,
        autoAgenda: false,
        amountCents: 3990,
        requestedAt: NOW.toISOString(),
      };
      await admin`update billing_subscriptions set pending_change = ${admin.json(change)} where id = ${id}`;
      const gw = { updatePreapprovalAmount: vi.fn() };
      await apply.settlePendingChange(db, gw as never, { subscriptionId: id, mpPreapprovalId: "pre-e", change }, NOW);
      expect((await row(id)).plan_id).toBe("individual");
      expect(await planOf()).toBe("individual");
    });
  });
});
