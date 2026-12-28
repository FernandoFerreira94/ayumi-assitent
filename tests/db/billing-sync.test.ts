// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { MpApiError, type BillingGateway, type MpPreapproval } from "@/features/billing/gateway";

const notifyOwner = vi.fn().mockResolvedValue({ ntfy: true, pushed: false });
vi.mock("@/features/admin/notify-owner", () => ({ notifyOwner }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-07T12:00:00Z");
const NEXT = new Date("2027-01-07T12:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

d("conferência periódica das assinaturas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let sync: typeof import("@/features/billing/sync-run");
  let A: string;
  let B: string;
  let C: string;

  /** Gateway falso: `mp` tem o que a API devolve por id; id em `broken` falha com 500. */
  const fake = (
    mp: Record<string, Partial<MpPreapproval> & { status: MpPreapproval["status"] }>,
    broken: string[] = [],
    cancelBroken: string[] = [],
  ) => {
    const canceled: string[] = [];
    const reads: string[] = [];
    const gw: BillingGateway = {
      async createPreapproval() {
        throw new Error("não deve criar");
      },
      async createPackCheckout() {
        throw new Error("não deve criar pacote");
      },
      async getPayment() {
        throw new Error("não deve ler pagamento");
      },
      async findPayments() {
        throw new Error("não deve procurar pagamento");
      },
      async getPreapproval(id) {
        reads.push(id);
        if (broken.includes(id)) throw new MpApiError(500);
        const p = mp[id];
        if (!p) throw new MpApiError(404);
        return {
          id,
          externalReference: null,
          amountCents: 3990,
          currency: "BRL",
          interval: "month",
          nextPaymentAt: NEXT,
          ...p,
        };
      },
      async getAuthorizedPayment() {
        throw new Error("não deve ler cobrança");
      },
      async listAuthorizedPayments() {
        throw new Error("não deve listar cobranças");
      },
      async cancelPreapproval(id) {
        if (cancelBroken.includes(id)) throw new MpApiError(500);
        canceled.push(id);
      },
      async updatePreapprovalAmount() {
        throw new Error("não deve alterar valor");
      },
      async pausePreapproval() {
        throw new Error("não deve pausar");
      },
      async refundPayment() {
        throw new Error("não deve devolver");
      },
      async resumePreapproval() {
        throw new Error("não deve retomar");
      },
    };
    return { gw, canceled, reads };
  };
  const sub = async (
    tenant: string,
    status: string,
    o: { mp?: string | null; createdMinAgo?: number; nextPaymentAt?: Date | null; replaces?: string | null } = {},
  ): Promise<string> => {
    const [{ id }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, next_payment_at, replaces_id, created_at)
      values (${tenant}, 'individual', 'month', ${status}, 3990, ${o.mp ?? null}, ${o.nextPaymentAt ?? null},
        ${o.replaces ?? null}, ${minutesAgo(o.createdMinAgo ?? 10)})
      returning id`;
    return id;
  };
  const statusOf = async (id: string) =>
    (await admin`select status from billing_subscriptions where id = ${id}`)[0].status;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    sync = await import("@/features/billing/sync-run");
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
    [{ id: C }] = await admin`insert into tenants (name) values ('Estúdio C') returning id`;
    // Teste grátis já encerrado: a data da cobrança é só a do MP
    await admin`update tenants set trial_ends_at = '2026-12-01T00:00:00Z'`;
  });
  beforeEach(async () => {
    await admin`delete from billing_payments`;
    await admin`update billing_subscriptions set replaces_id = null`;
    await admin`delete from billing_subscriptions`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("pending com mais de 2 min e preapproval authorized na API vira active", async () => {
    const id = await sub(A, "pending", { mp: "pre-1" });
    const { gw } = fake({ "pre-1": { status: "authorized", externalReference: id } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    expect(await statusOf(id)).toBe("active");
  });

  it("pending recente (menos de 2 min) não é lida", async () => {
    const id = await sub(A, "pending", { mp: "pre-1", createdMinAgo: 1 });
    const { gw, reads } = fake({ "pre-1": { status: "authorized", externalReference: id } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r.checked).toBe(0);
    expect(reads).toEqual([]);
    expect(await statusOf(id)).toBe("pending");
  });

  it("active cancelada direto no painel do MP vira canceled", async () => {
    const id = await sub(A, "active", { mp: "pre-1", nextPaymentAt: NEXT });
    const { gw } = fake({ "pre-1": { status: "cancelled", externalReference: id } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    const [s] = await admin`select status, canceled_at, next_payment_at from billing_subscriptions where id = ${id}`;
    expect(s.status).toBe("canceled");
    expect(s.canceled_at).toEqual(NOW);
    expect(s.next_payment_at).toBeNull();
  });

  it("pending sem pagar há mais de 24 h vira expired e cancela a preapproval no MP", async () => {
    const id = await sub(A, "pending", { mp: "pre-1", createdMinAgo: 25 * 60 });
    const { gw, canceled } = fake({ "pre-1": { status: "pending", externalReference: id } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 0, expired: 1, failed: 0 });
    expect(await statusOf(id)).toBe("expired");
    expect(canceled).toEqual(["pre-1"]);
  });

  it("pending antiga sem id do MP (nunca chegou ao checkout) vira expired sem chamar a API", async () => {
    const id = await sub(A, "pending", { mp: null, createdMinAgo: 25 * 60 });
    const { gw, reads, canceled } = fake({});
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 0, expired: 1, failed: 0 });
    expect(await statusOf(id)).toBe("expired");
    expect([reads, canceled]).toEqual([[], []]);
  });

  it("pending antiga já autorizada no MP ativa em vez de expirar", async () => {
    const id = await sub(A, "pending", { mp: "pre-1", createdMinAgo: 25 * 60 });
    const { gw } = fake({ "pre-1": { status: "authorized", externalReference: id } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    expect(await statusOf(id)).toBe("active");
  });

  it("pendente antiga e o MP não cancela: a linha fica pendente, as outras seguem e a próxima rodada vence", async () => {
    const stuck = await sub(A, "pending", { mp: "pre-stuck", createdMinAgo: 25 * 60 });
    const good = await sub(B, "pending", { mp: "pre-ok", createdMinAgo: 25 * 60 });
    const mp = {
      "pre-stuck": { status: "pending" as const, externalReference: stuck },
      "pre-ok": { status: "pending" as const, externalReference: good },
    };
    const first = fake(mp, [], ["pre-stuck"]);
    expect(await sync.runBillingSync(first.gw, NOW)).toEqual({ checked: 2, changed: 0, expired: 1, failed: 1 });
    expect(await statusOf(stuck)).toBe("pending");
    expect(await statusOf(good)).toBe("expired");

    const again = fake(mp);
    expect(await sync.runBillingSync(again.gw, NOW)).toEqual({ checked: 1, changed: 0, expired: 1, failed: 0 });
    expect(again.canceled).toEqual(["pre-stuck"]);
    expect(await statusOf(stuck)).toBe("expired");
  });

  it("pendente antiga que o MP não conhece vence sem cancelar", async () => {
    const id = await sub(A, "pending", { mp: "pre-gone", createdMinAgo: 25 * 60 });
    const { gw, canceled } = fake({});
    expect(await sync.runBillingSync(gw, NOW)).toEqual({ checked: 1, changed: 0, expired: 1, failed: 0 });
    expect(await statusOf(id)).toBe("expired");
    expect(canceled).toEqual([]);
  });

  it("pendente nunca ativada e cancelada no MP vira expired, não canceled", async () => {
    const id = await sub(A, "pending", { mp: "pre-1" });
    const { gw } = fake({ "pre-1": { status: "cancelled", externalReference: id } });
    expect(await sync.runBillingSync(gw, NOW)).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    const [s] = await admin`select status, canceled_at from billing_subscriptions where id = ${id}`;
    expect(s).toMatchObject({ status: "expired", canceled_at: null });
  });

  it("falha da API em uma linha não impede as outras", async () => {
    const bad = await sub(A, "pending", { mp: "pre-bad" });
    const good = await sub(B, "pending", { mp: "pre-ok" });
    const { gw } = fake({ "pre-ok": { status: "authorized", externalReference: good } }, ["pre-bad"]);
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 2, changed: 1, expired: 0, failed: 1 });
    expect(await statusOf(bad)).toBe("pending");
    expect(await statusOf(good)).toBe("active");
  });

  it("active com next_payment_at vencido relê a API e traz a nova data", async () => {
    const id = await sub(A, "active", { mp: "pre-1", nextPaymentAt: minutesAgo(60) });
    const { gw, reads } = fake({ "pre-1": { status: "authorized", externalReference: id } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(reads).toEqual(["pre-1"]);
    // "changed" conta mudança de status; aqui só a data da próxima cobrança é atualizada
    expect(r).toEqual({ checked: 1, changed: 0, expired: 0, failed: 0 });
    const [s] = await admin`select status, next_payment_at from billing_subscriptions where id = ${id}`;
    expect(s.status).toBe("active");
    expect(s.next_payment_at).toEqual(NEXT);
  });

  it.each([
    ["authorized", { amountCents: 100 }],
    ["paused", {}],
  ] as const)("pendente %s no MP que o apply não aceita: cancela, vence e avisa o admin", async (status, over) => {
    const id = await sub(A, "pending", { mp: "pre-1" });
    const { gw, canceled } = fake({ "pre-1": { status, externalReference: id, ...over } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 0, expired: 1, failed: 0 });
    expect(await statusOf(id)).toBe("expired");
    expect(canceled).toEqual(["pre-1"]);
    await vi.waitFor(() => expect(notifyOwner).toHaveBeenCalledWith(expect.objectContaining({ tag: `admin-billing-${id}` }), expect.anything()));
  });

  it("autorizada com referência que não é da linha: nada é cancelado", async () => {
    const id = await sub(A, "pending", { mp: "pre-1" });
    const { gw, canceled } = fake({ "pre-1": { status: "authorized", externalReference: "outra" } });
    expect(await sync.runBillingSync(gw, NOW)).toEqual({ checked: 1, changed: 0, expired: 0, failed: 0 });
    expect(await statusOf(id)).toBe("pending");
    expect(canceled).toEqual([]);
  });

  it("preço que mudou depois de o link abrir: vale o valor gravado na linha e ativa", async () => {
    const id = await sub(A, "pending", { mp: "pre-1" });
    await admin`update billing_subscriptions set amount_cents = 2990 where id = ${id}`;
    const { gw, canceled } = fake({ "pre-1": { status: "authorized", externalReference: id, amountCents: 2990 } });
    expect(await sync.runBillingSync(gw, NOW)).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    expect(await statusOf(id)).toBe("active");
    expect(canceled).toEqual([]);
  });

  it("autorizada entre a leitura e a trava do vencimento: aplica em vez de cancelar", async () => {
    const id = await sub(A, "pending", { mp: "pre-1", createdMinAgo: 25 * 60 });
    const { gw, canceled } = fake({ "pre-1": { status: "authorized", externalReference: id } });
    const read = gw.getPreapproval;
    let n = 0;
    gw.getPreapproval = async (mpId) => ({ ...(await read(mpId)), ...(n++ === 0 ? { status: "pending" as const } : {}) });
    expect(await sync.runBillingSync(gw, NOW)).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    expect(await statusOf(id)).toBe("active");
    expect(canceled).toEqual([]);
  });

  it.each([
    ["o período da mensal acaba em 20 min", 20],
    ["a mensal já renovou e o link ainda leva a data antiga", 31 * 24 * 60],
  ])("link anual e %s: cancela e vence antes das 24 h", async (_n, periodMin) => {
    const month = await sub(A, "active", { mp: "pre-m", nextPaymentAt: NEXT });
    await admin`update billing_subscriptions set current_period_end = ${new Date(NOW.getTime() + periodMin * 60_000)} where id = ${month}`;
    const year = await sub(A, "pending", { mp: "pre-y", replaces: month });
    const { gw, canceled } = fake({
      "pre-m": { status: "authorized", externalReference: month, nextPaymentAt: new Date(NOW.getTime() + periodMin * 60_000) },
      "pre-y": { status: "pending", externalReference: year, interval: "year", startAt: new Date(NOW.getTime() + 20 * 60_000) },
    });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toMatchObject({ expired: 1, failed: 0 });
    expect(await statusOf(year)).toBe("expired");
    expect(await statusOf(month)).toBe("active");
    expect(canceled).toEqual(["pre-y"]);
  });

  it("linha que sempre falha vai para o fim da fila (updated_at), mesmo com a transação desfeita", async () => {
    const stuck = await sub(A, "pending", { mp: "pre-stuck", createdMinAgo: 25 * 60 });
    await admin`update billing_subscriptions set updated_at = ${minutesAgo(25 * 60)} where id = ${stuck}`;
    const { gw } = fake({ "pre-stuck": { status: "pending", externalReference: stuck } }, [], ["pre-stuck"]);
    expect(await sync.runBillingSync(gw, NOW)).toMatchObject({ failed: 1 });
    const [s] = await admin`select updated_at from billing_subscriptions where id = ${stuck}`;
    expect(s.updated_at).toEqual(NOW);
  });

  it("troca de plano: ao ativar a nova, cancela a antiga no MP", async () => {
    const old = await sub(A, "active", { mp: "pre-old", nextPaymentAt: NEXT });
    const nova = await sub(A, "pending", { mp: "pre-new", replaces: old });
    const { gw, canceled } = fake({
      "pre-new": { status: "authorized", externalReference: nova },
      "pre-old": { status: "authorized", externalReference: old },
    });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r.failed).toBe(0);
    expect(await statusOf(nova)).toBe("active");
    expect(await statusOf(old)).toBe("canceled");
    expect(canceled).toEqual(["pre-old"]);
  });

  // Salão novo a cada caso: as compras de um não entram na conta do outro
  const lostPack = async () => {
    await admin`update billing_message_packs set status = 'cancelled' where status = 'pending'`;
    const [{ id: tenant }] = await admin`insert into tenants (name) values ('Estúdio do pacote') returning id`;
    const [{ id }] = await admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status, created_at)
      values (${tenant}, 'msgs_500', 500, 4490, 'pending', ${minutesAgo(10)}) returning id`;
    return id as string;
  };
  const packStatus = async (id: string) => (await admin`select status from billing_message_packs where id = ${id}`)[0].status;

  it("aprova a compra de pacote cujo aviso se perdeu", async () => {
    const id = await lostPack();
    const { gw } = fake({});
    gw.findPayments = async (ref) => [
      { id: "77", status: "approved", externalReference: ref, amountCents: 4490, currency: "BRL", collectorId: null, approvedAt: NOW },
    ];
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 0, changed: 0, expired: 0, failed: 0 });
    expect(await packStatus(id)).toBe("approved");
  });

  it("falha na conferência dos pacotes não derruba as assinaturas", async () => {
    const id = await lostPack();
    const s = await sub(B, "pending", { mp: "pre-ok" });
    const { gw } = fake({ "pre-ok": { status: "authorized", externalReference: s } });
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 1, changed: 1, expired: 0, failed: 0 });
    expect(await statusOf(s)).toBe("active");
    expect(await packStatus(id)).toBe("pending");
  });

  describe("proposta e conserto do valor", () => {
    const requestedAt = "2026-11-20T12:00:00.000Z";
    const back = { planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990, requestedAt, offer: { fullCents: 3990 } };
    const live = async (tenant: string, mp: string, offer = false) => {
      const id = await sub(tenant, "active", { mp, nextPaymentAt: NEXT });
      if (offer) await admin`update billing_subscriptions set amount_cents = 3192, pending_change = ${admin.json(back)} where id = ${id}`;
      return id;
    };
    const courtesy = (tenant: string, id: string, endsAt: string) =>
      admin`insert into billing_courtesy_grants (tenant_id, subscription_id, days, source, starts_at, ends_at)
        values (${tenant}, ${id}, 14, 'cancel_offer', ${requestedAt}, ${endsAt})`;
    const rowOf = async (id: string) => (await admin`select * from billing_subscriptions where id = ${id}`)[0];
    /** Fake com o valor do MP em memória: o que é escrito aparece na leitura seguinte. */
    const stateful = (mp: Record<string, { status: MpPreapproval["status"]; externalReference: string; amountCents: number }>) => {
      const { gw } = fake(mp);
      const writes: string[] = [];
      gw.updatePreapprovalAmount = async (id, cents) => {
        writes.push(`amount ${id} ${cents}`);
        mp[id]!.amountCents = cents;
      };
      gw.resumePreapproval = async (id) => {
        writes.push(`resume ${id}`);
        mp[id]!.status = "authorized";
      };
      gw.listAuthorizedPayments = vi.fn(async (preapprovalId: string) => [
        {
          id: "ap-1",
          preapprovalId,
          status: "processed",
          paymentStatus: "approved" as const,
          paymentId: "pay-1",
          amountCents: 3192,
          paidAt: new Date("2026-12-04T12:00:00Z"),
        },
      ]);
      return { gw, writes };
    };
    afterEach(async () => {
      await admin`delete from billing_courtesy_grants`;
    });

    it("aviso perdido: registra a cobrança e volta ao valor cheio; repetir não escreve de novo", async () => {
      const id = await live(A, "pre-1", true);
      await courtesy(A, id, "2026-12-03T12:00:00Z");
      const { gw, writes } = stateful({ "pre-1": { status: "authorized", externalReference: id, amountCents: 3192 } });
      await sync.runBillingSync(gw, NOW);
      expect(await admin`select amount_cents from billing_payments`).toEqual([{ amount_cents: 3192 }]);
      expect(await rowOf(id)).toMatchObject({ amount_cents: 3990, pending_change: null });
      expect(writes).toEqual(["amount pre-1 3990"]);
      await sync.runBillingSync(gw, NOW);
      expect(writes).toEqual(["amount pre-1 3990"]);
    });

    it("cortesia em curso: não busca cobranças", async () => {
      const id = await live(A, "pre-1", true);
      await courtesy(A, id, "2026-12-20T12:00:00Z");
      const { gw, writes } = stateful({ "pre-1": { status: "paused", externalReference: id, amountCents: 3192 } });
      await sync.runBillingSync(gw, NOW);
      expect(gw.listAuthorizedPayments).not.toHaveBeenCalled();
      expect(writes).toEqual([]);
    });

    it("MP com desconto e linha cheia, sem proposta: o MP volta ao valor da linha", async () => {
      const id = await live(A, "pre-1");
      const { gw, writes } = stateful({ "pre-1": { status: "authorized", externalReference: id, amountCents: 3192 } });
      await sync.runBillingSync(gw, NOW);
      expect(writes).toEqual(["amount pre-1 3990"]);
      expect((await rowOf(id)).status).toBe("active");
    });

    it("pausada com valor errado e sem cortesia: retoma, conserta e não vira past_due", async () => {
      const id = await live(A, "pre-1");
      const { gw, writes } = stateful({ "pre-1": { status: "paused", externalReference: id, amountCents: 3192 } });
      await sync.runBillingSync(gw, NOW);
      expect(writes).toEqual(["resume pre-1", "amount pre-1 3990"]);
      expect((await rowOf(id)).status).toBe("active");
    });

    it("valores iguais: nenhuma escrita no MP", async () => {
      const id = await live(A, "pre-1");
      const { gw, writes } = stateful({ "pre-1": { status: "authorized", externalReference: id, amountCents: 3990 } });
      await sync.runBillingSync(gw, NOW);
      expect(writes).toEqual([]);
    });

    it("falha no conserto de uma linha não para as outras", async () => {
      const a = await live(A, "pre-1");
      const b = await live(B, "pre-2");
      const { gw, writes } = stateful({
        "pre-1": { status: "authorized", externalReference: a, amountCents: 3192 },
        "pre-2": { status: "authorized", externalReference: b, amountCents: 3192 },
      });
      const write = gw.updatePreapprovalAmount;
      gw.updatePreapprovalAmount = async (id, cents) => {
        if (id === "pre-1") throw new MpApiError(500);
        await write(id, cents);
      };
      const r = await sync.runBillingSync(gw, NOW);
      expect(r.failed).toBe(1);
      expect(writes).toEqual(["amount pre-2 3990"]);
    });
  });

  it("assinaturas canceled, expired e de cortesia (sem preapproval) não entram na conferência", async () => {
    await sub(A, "canceled", { mp: "pre-1" });
    await sub(B, "expired", { mp: "pre-2" });
    await sub(C, "active", { mp: null });
    const { gw, reads } = fake({});
    const r = await sync.runBillingSync(gw, NOW);
    expect(r).toEqual({ checked: 0, changed: 0, expired: 0, failed: 0 });
    expect(reads).toEqual([]);
  });
});
