// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { MpApiError, type BillingGateway, type MpPreapproval } from "@/features/billing/gateway";

const session = { tenantId: "", userId: "u-owner", userEmail: "dona@teste.local", role: "owner" as const, professionalId: null };
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ ...session, userName: "Dona" });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
let userAgent = "";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": userAgent }) }));
// A Agenda automática está "Em breve" no plans.json; estes testes cobrem o caminho dela ligada.
vi.mock("@/features/billing/plans.json", async (orig) => {
  const mod = await orig<{ default: object }>();
  return { default: { ...mod.default, autoAgendaAvailable: true } };
});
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

d("ações de assinatura do estabelecimento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let act: typeof import("@/features/billing/actions");
  let view: typeof import("@/features/billing/view");
  let T: string;

  const rows = () => admin`select * from billing_subscriptions where tenant_id = ${T} order by created_at`;
  const member = async (id: string, email: string) => {
    await admin`insert into "user" (id, name, email) values (${id}, ${id}, ${email}) on conflict do nothing`;
    await admin`insert into memberships (user_id, tenant_id, role) values (${id}, ${T}, 'professional') on conflict do nothing`;
  };
  /** Profissionais ativas: é o que conta vaga (login não conta). */
  const pros = async (n: number) => {
    for (let i = 0; i < n; i++)
      await admin`insert into professionals (tenant_id, display_name, position, active) values (${T}, ${`P${i}`}, ${i}, true)`;
  };
  const planOf = async () => (await admin`select plan from tenants where id = ${T}`)[0]!.plan;
  const input = (o: Record<string, unknown> = {}) => ({
    planId: "individual",
    interval: "month",
    autoAgenda: false,
    payerEmail: "pagador@teste.local",
    ...o,
  });
  const live = async (o: { interval?: string; amount?: number; plan?: string; mp?: string; end?: string } = {}) =>
    (
      await admin`insert into billing_subscriptions
        (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, current_period_end, next_payment_at)
        values (${T}, ${o.plan ?? "individual"}, ${o.interval ?? "month"}, 'active', ${o.amount ?? 3990},
                ${o.mp ?? "pre-live"}, ${o.end ?? "2027-01-07T12:00:00Z"}, ${o.end ?? "2027-01-07T12:00:00Z"})
        returning id`
    )[0].id as string;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    act = await import("@/features/billing/actions");
    view = await import("@/features/billing/view");
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    session.tenantId = T;
    await member("u-owner", session.userEmail);
    Object.values(gw).forEach((f) => f.mockReset());
    userAgent = "";
    gw.createPreapproval.mockResolvedValue({ id: "pre-new", initPoint: "https://mp.test/checkout/pre-new" });
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.stubEnv("BILLING_CHECKOUT_ENABLED", "");
    vi.stubEnv("BILLING_COURTESY_EMAILS", "");
    vi.stubEnv("BETTER_AUTH_URL", "https://app.bubbly.app.br");
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
    await admin.end();
    vi.unstubAllEnvs();
  });

  it("chave desligada: BILLING_UNAVAILABLE e nada gravado", async () => {
    vi.stubEnv("BILLING_ENABLED", "");
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await rows()).toHaveLength(0);
    expect(gw.createPreapproval).not.toHaveBeenCalled();
  });

  it("de dentro do aplicativo da loja: BILLING_UNAVAILABLE e nada gravado", async () => {
    userAgent = "Mozilla/5.0 (iPhone) BubblyApp/1.0";
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await rows()).toHaveLength(0);
    expect(gw.createPreapproval).not.toHaveBeenCalled();
  });

  it("o Mercado Pago devolve a pessoa à página de pagamento", async () => {
    await act.startSubscriptionAction(input());
    expect(gw.createPreapproval).toHaveBeenCalledWith(
      expect.objectContaining({ backUrl: "https://app.bubbly.app.br/assinar?voltou=1" }),
    );
  });

  describe("só a chave do cadastro ligada", () => {
    beforeEach(() => {
      vi.stubEnv("BILLING_ENABLED", "");
      vi.stubEnv("BILLING_CHECKOUT_ENABLED", "true");
    });

    it("assina normalmente", async () => {
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
      expect(await rows()).toHaveLength(1);
    });

    it("conta sem assinatura aparece em teste", async () => {
      await admin`update tenants set trial_ends_at = ${new Date(Date.now() + 5 * 24 * 3_600_000)} where id = ${T}`;
      expect((await view.loadPlanView(T, session.userEmail)).state).toBe("trial");
    });

    it("começar de novo segue indisponível", async () => {
      await admin`update tenants set closed_at = now() where id = ${T}`;
      expect(await act.restartAccountAction()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    });

    it("conferir a volta do Mercado Pago funciona", async () => {
      expect(await act.syncMySubscriptionAction()).toMatchObject({ ok: true });
    });

    it("a proposta de desconto funciona", async () => {
      await live();
      expect(await act.acceptRetentionOfferAction()).toMatchObject({ ok: true });
    });

    it("quem assinou consegue cancelar", async () => {
      await live();
      expect(await act.cancelSubscriptionAction()).toMatchObject({ ok: true });
      expect(gw.cancelPreapproval).toHaveBeenCalledWith("pre-live");
    });
  });

  describe("assinar durante o teste grátis", () => {
    const FIRST = "2027-01-08T03:00:00.000Z";
    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
      await admin`update tenants set trial_ends_at = '2027-01-08T02:59:59.999Z' where id = ${T}`;
    });
    afterEach(() => vi.useRealTimers());

    it("a primeira cobrança é pedida ao MP para o fim do teste", async () => {
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
      expect(gw.createPreapproval).toHaveBeenCalledWith(expect.objectContaining({ startAt: new Date(FIRST) }));
    });

    it("teste vencido: sem data de início, cobra na hora", async () => {
      await admin`update tenants set trial_ends_at = '2026-12-20T00:00:00Z' where id = ${T}`;
      await act.startSubscriptionAction(input());
      expect(gw.createPreapproval.mock.calls[0][0].startAt).toBeUndefined();
    });

    describe("link pendente reaproveitado", () => {
      const pending = (startAt: string | null) => async () => {
        const [{ id }] = await admin`insert into billing_subscriptions
          (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, created_at)
          values (${T}, 'individual', 'month', 'pending', 3990, 'pre-old', '2026-12-26T12:00:00Z') returning id`;
        gw.getPreapproval.mockResolvedValue({
          id: "pre-old",
          status: "pending",
          initPoint: "https://mp.test/checkout/pre-old",
          startAt: startAt ? new Date(startAt) : null,
        } as MpPreapproval);
        return id as string;
      };
      const remade = async (oldId: string) => {
        expect(await act.startSubscriptionAction(input())).toEqual({
          ok: true,
          data: { url: "https://mp.test/checkout/pre-new" },
        });
        expect(gw.cancelPreapproval).toHaveBeenCalledExactlyOnceWith("pre-old");
        expect(gw.createPreapproval.mock.calls[0][0].subscriptionId).not.toBe(oldId);
        expect((await rows()).map((s) => s.status).sort()).toEqual(["expired", "pending"]);
        return gw.createPreapproval.mock.calls[0][0].startAt;
      };

      it("teste já acabou: refaz sem data de início", async () => {
        const id = await pending(FIRST)();
        vi.setSystemTime(new Date("2027-01-08T04:00:00Z"));
        expect(await remade(id)).toBeUndefined();
      });

      it("nos últimos 10 minutos: refaz com a folga", async () => {
        const id = await pending(FIRST)();
        vi.setSystemTime(new Date("2027-01-08T02:57:00Z"));
        expect(await remade(id)).toEqual(new Date("2027-01-08T03:07:00Z"));
      });

      it("ainda certo durante o teste: o mesmo link", async () => {
        await pending(FIRST)();
        expect(await act.startSubscriptionAction(input())).toEqual({
          ok: true,
          data: { url: "https://mp.test/checkout/pre-old" },
        });
        expect(gw.createPreapproval).not.toHaveBeenCalled();
        expect(gw.cancelPreapproval).not.toHaveBeenCalled();
      });

      it("sem data de início (cobraria na hora): refaz para o fim do teste", async () => {
        const id = await pending(null)();
        expect(await remade(id)).toEqual(new Date(FIRST));
      });

      it("MP não cancela o antigo: não nasce um segundo link", async () => {
        await pending(null)();
        gw.cancelPreapproval.mockRejectedValueOnce(new MpApiError(500));
        expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
        expect(gw.createPreapproval).not.toHaveBeenCalled();
        expect((await rows()).map((s) => s.status)).toEqual(["pending"]);
      });
    });

    it("trocar para anual no teste: a anual começa no fim dele", async () => {
      const id = await live({ end: FIRST });
      await act.switchToYearlyAction();
      expect(gw.createPreapproval).toHaveBeenCalledWith(expect.objectContaining({ interval: "year", startAt: new Date(FIRST) }));
      expect((await rows()).find((s) => s.status === "pending")).toMatchObject({ replaces_id: id });
    });

    it("cancelar logo depois de assinar: usa até o fim do teste", async () => {
      await act.startSubscriptionAction(input());
      const [s] = await rows();
      gw.getPreapproval.mockResolvedValue({
        id: "pre-new",
        status: "authorized",
        externalReference: s.id,
        amountCents: 3990,
        currency: "BRL",
        interval: "month",
        nextPaymentAt: null,
      } satisfies MpPreapproval);
      await act.syncMySubscriptionAction();
      const r = await act.cancelSubscriptionAction();
      expect(r).toMatchObject({ ok: true, data: { usableUntil: FIRST } });
      expect(gw.cancelPreapproval).toHaveBeenCalledWith("pre-new");
    });
  });

  it("cortesia (e-mail de qualquer membro, com caixa e espaços): BILLING_COURTESY", async () => {
    await member("u-staff", "Equipe@Teste.local");
    vi.stubEnv("BILLING_COURTESY_EMAILS", " outro@x.local , EQUIPE@teste.local ");
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_COURTESY" });
    expect(await rows()).toHaveLength(0);
  });

  it("plano que não pode ser vendido ou desconhecido: BILLING_PLAN_UNAVAILABLE", async () => {
    expect(await act.startSubscriptionAction(input({ planId: "plano_inexistente" }))).toMatchObject({
      ok: false,
      code: "BILLING_PLAN_UNAVAILABLE",
    });
    expect(await rows()).toHaveLength(0);
  });

  it.each([
    ["individual", "month", true, 7980],
    ["individual", "month", false, 3990],
    ["individual", "year", false, 39900],
  ])("%s %s agenda=%s grava amount_cents %i vindo do plans.json", async (planId, interval, autoAgenda, cents) => {
    const r = await act.startSubscriptionAction(input({ planId, interval, autoAgenda, amountCents: 1, amount: 1 }));
    expect(r).toEqual({ ok: true, data: { url: "https://mp.test/checkout/pre-new" } });
    const [s] = await rows();
    expect(s.amount_cents).toBe(cents);
    expect(s.status).toBe("pending");
    expect(gw.createPreapproval).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: s.id, amountCents: cents, interval, payerEmail: "pagador@teste.local" }),
    );
  });

  it("Empresa está fora de venda no lançamento (sellable: false): BILLING_PLAN_UNAVAILABLE e nada é gravado", async () => {
    await member("u-b", "b@teste.local");
    for (const planId of ["empresa_2_3", "empresa_4_6", "empresa_7_10"]) {
      expect(await act.startSubscriptionAction(input({ planId }))).toMatchObject({ ok: false, code: "BILLING_PLAN_UNAVAILABLE" });
    }
    expect(await rows()).toHaveLength(0);
  });

  it("back_url vem de BETTER_AUTH_URL e a linha adota o id da preapproval", async () => {
    await act.startSubscriptionAction(input());
    const call = gw.createPreapproval.mock.calls[0][0];
    expect(call.backUrl).toBe("https://app.bubbly.app.br/assinar?voltou=1");
    expect((await rows())[0].mp_preapproval_id).toBe("pre-new");
  });

  it("faixa menor que a equipe: BILLING_SEATS_EXCEED com o tamanho da equipe", async () => {
    await pros(2);
    const r = await act.startSubscriptionAction(input({ planId: "individual" }));
    expect(r).toMatchObject({ ok: false, code: "BILLING_SEATS_EXCEED", field: "2" });
    expect(view.seatsExceedMessage(2)).toBe("Sua equipe tem 2 pessoas. Escolha a faixa de 2 ou mais.");
    expect(await rows()).toHaveLength(0);
  });

  it.each([
    ["e-mail inválido", { payerEmail: "nao-e-email" }],
    ["intervalo inválido", { interval: "week" }],
    ["plano não textual", { planId: 7 }],
    ["agenda não booleana", { autoAgenda: "sim" }],
  ])("%s: VALIDATION", async (_n, over) => {
    expect(await act.startSubscriptionAction(input(over))).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await rows()).toHaveLength(0);
  });

  it("dois cliques seguidos (e em paralelo): uma linha pending e uma criação no gateway", async () => {
    await admin`update tenants set trial_ends_at = '2026-12-01T00:00:00Z' where id = ${T}`;
    gw.getPreapproval.mockResolvedValue({ id: "pre-new", status: "pending", initPoint: "https://mp.test/checkout/pre-new" } as MpPreapproval);
    const [a, b] = await Promise.all([act.startSubscriptionAction(input()), act.startSubscriptionAction(input())]);
    const c = await act.startSubscriptionAction(input());
    for (const r of [a, b, c]) expect(r).toEqual({ ok: true, data: { url: "https://mp.test/checkout/pre-new" } });
    expect(await rows()).toHaveLength(1);
    expect(gw.createPreapproval).toHaveBeenCalledTimes(1);
  });

  it("pending de outro intervalo é substituída pela nova escolha e a antiga é cancelada no MP", async () => {
    await act.startSubscriptionAction(input());
    gw.getPreapproval.mockResolvedValue({ id: "pre-new", status: "pending" } as MpPreapproval);
    gw.createPreapproval.mockResolvedValueOnce({ id: "pre-2", initPoint: "https://mp.test/checkout/pre-2" });
    const r = await act.startSubscriptionAction(input({ interval: "year" }));
    expect(r).toEqual({ ok: true, data: { url: "https://mp.test/checkout/pre-2" } });
    expect((await rows()).map((s) => s.status)).toEqual(["expired", "pending"]);
    expect(gw.cancelPreapproval).toHaveBeenCalledWith("pre-new");
  });

  it("já ativo: BILLING_ALREADY_ACTIVE", async () => {
    await live();
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_ALREADY_ACTIVE" });
    expect(gw.createPreapproval).not.toHaveBeenCalled();
  });

  it("falha do gateway: BILLING_UNAVAILABLE e o novo clique reaproveita a mesma linha", async () => {
    gw.createPreapproval.mockRejectedValueOnce(new MpApiError(500));
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await rows()).toHaveLength(1);
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
    expect(await rows()).toHaveLength(1);
  });

  it("limite de 5 inícios por hora por estabelecimento: RATE_LIMITED", async () => {
    for (let i = 0; i < 5; i++) {
      await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
        values (${T}, 'individual', 'month', 'expired', 3990)`;
    }
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect(gw.createPreapproval).not.toHaveBeenCalled();
  });

  it("início grava auto_agenda conforme o pedido", async () => {
    await act.startSubscriptionAction(input({ autoAgenda: true }));
    expect((await rows())[0]).toMatchObject({ auto_agenda: true, amount_cents: 7980 });
  });

  describe("nunca duas assinaturas pagáveis", () => {
    const pendingRow = async (mp = "pre-old") => {
      await admin`update tenants set trial_ends_at = '2026-12-01T00:00:00Z' where id = ${T}`;
      const [{ id }] = await admin`insert into billing_subscriptions
        (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
        values (${T}, 'individual', 'month', 'pending', 3990, ${mp}) returning id`;
      return id as string;
    };
    const atMp = (id: string, o: Partial<MpPreapproval> = {}): MpPreapproval => ({
      id: "pre-old",
      status: "pending",
      initPoint: "https://mp.test/checkout/pre-old",
      externalReference: id,
      amountCents: 3990,
      currency: "BRL",
      interval: "month",
      nextPaymentAt: new Date("2027-01-24T12:00:00Z"),
      ...o,
    });
    const statuses = async () => (await rows()).map((s) => [s.status, s.mp_preapproval_id]);

    it.each(["month", "year"])("link já autorizado no MP (%s): ativa e não cria outro", async (interval) => {
      const id = await pendingRow();
      gw.getPreapproval.mockResolvedValue(atMp(id, { status: "authorized" }));
      expect(await act.startSubscriptionAction(input({ interval }))).toMatchObject({
        ok: false,
        code: "BILLING_ALREADY_ACTIVE",
      });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
      expect(gw.cancelPreapproval).not.toHaveBeenCalled();
      expect(await statuses()).toEqual([["active", "pre-old"]]);
    });

    it("link pausado no MP: não cria outro e a linha continua com ele", async () => {
      const id = await pendingRow();
      gw.getPreapproval.mockResolvedValue(atMp(id, { status: "paused" }));
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "BILLING_ALREADY_ACTIVE" });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
      expect(await statuses()).toEqual([["pending", "pre-old"]]);
    });

    it("link pendente sem endereço: cancela antes de criar o novo", async () => {
      const id = await pendingRow();
      gw.getPreapproval.mockResolvedValue(atMp(id, { initPoint: undefined }));
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
      expect(gw.cancelPreapproval).toHaveBeenCalledExactlyOnceWith("pre-old");
      expect(await statuses()).toEqual([["expired", "pre-old"], ["pending", "pre-new"]]);
    });

    it("outra escolha e o MP não cancela o antigo: nada é criado e a linha fica como estava", async () => {
      const id = await pendingRow();
      gw.getPreapproval.mockResolvedValue(atMp(id));
      gw.cancelPreapproval.mockRejectedValueOnce(new MpApiError(500));
      expect(await act.startSubscriptionAction(input({ interval: "year" }))).toMatchObject({
        ok: false,
        code: "BILLING_UNAVAILABLE",
      });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
      expect(await statuses()).toEqual([["pending", "pre-old"]]);
    });

    it("outra escolha no limite por hora: não cancela nada", async () => {
      const id = await pendingRow();
      for (let i = 0; i < 4; i++) {
        await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
          values (${T}, 'individual', 'month', 'expired', 3990)`;
      }
      gw.getPreapproval.mockResolvedValue(atMp(id));
      expect(await act.startSubscriptionAction(input({ interval: "year" }))).toMatchObject({ ok: false, code: "RATE_LIMITED" });
      expect(gw.cancelPreapproval).not.toHaveBeenCalled();
      expect((await rows()).filter((s) => s.status === "pending")).toHaveLength(1);
    });

    it("outra escolha e o MP não conhece o link antigo: cria o novo", async () => {
      await pendingRow();
      gw.getPreapproval.mockRejectedValue(new MpApiError(404));
      expect(await act.startSubscriptionAction(input({ interval: "year" }))).toMatchObject({ ok: true });
      expect(gw.cancelPreapproval).not.toHaveBeenCalled();
      expect(await statuses()).toEqual([["expired", "pre-old"], ["pending", "pre-new"]]);
    });

    const yearlyPending = async (month: string) =>
      (
        await admin`insert into billing_subscriptions
          (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, replaces_id)
          values (${T}, 'individual', 'year', 'pending', 39900, 'pre-y', ${month}) returning id`
      )[0].id as string;

    it("cancelado o antigo e a criação falha: a antiga vence, a nova fica sem link e o novo clique a usa", async () => {
      const id = await pendingRow();
      gw.getPreapproval.mockResolvedValue(atMp(id));
      gw.createPreapproval.mockRejectedValueOnce(new MpApiError(500));
      expect(await act.startSubscriptionAction(input({ interval: "year" }))).toMatchObject({
        ok: false,
        code: "BILLING_UNAVAILABLE",
      });
      expect(await statuses()).toEqual([["expired", "pre-old"], ["pending", null]]);
      expect(await act.startSubscriptionAction(input({ interval: "year" }))).toMatchObject({ ok: true });
      expect(await statuses()).toEqual([["expired", "pre-old"], ["pending", "pre-new"]]);
    });

    it("troca para anual com o link anual já autorizado: ativa, cancela a mensal e não cria outro", async () => {
      const month = await live();
      const year = await yearlyPending(month);
      gw.getPreapproval.mockImplementation(async (mpId: string) =>
        mpId === "pre-y"
          ? atMp(year, { id: "pre-y", status: "authorized", amountCents: 39900, interval: "year" })
          : atMp(month, { id: mpId, status: "authorized" }),
      );
      expect(await act.switchToYearlyAction()).toMatchObject({ ok: false, code: "BILLING_ALREADY_ACTIVE" });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
      expect(gw.cancelPreapproval).toHaveBeenCalledExactlyOnceWith("pre-live");
      expect(await statuses()).toEqual([["canceled", "pre-live"], ["active", "pre-y"]]);
    });

    it.each(["pre-y", "pre-live"])("cancelar e o MP não cancela %s: BILLING_UNAVAILABLE e nada muda", async (broken) => {
      const month = await live();
      const year = await yearlyPending(month);
      gw.getPreapproval.mockResolvedValue(atMp(year, { id: "pre-y" }));
      gw.cancelPreapproval.mockImplementation(async (mpId: string) => {
        if (mpId === broken) throw new MpApiError(500);
      });
      expect(await act.cancelSubscriptionAction()).toMatchObject({
        ok: false,
        code: "BILLING_UNAVAILABLE",
      });
      expect(await statuses()).toEqual([["active", "pre-live"], ["pending", "pre-y"]]);
      expect((await rows())[0]).toMatchObject({ cancel_at_period_end: false, canceled_at: null });
    });

    it("cancelar mata o link anual antes da mensal", async () => {
      const month = await live();
      const year = await yearlyPending(month);
      gw.getPreapproval.mockResolvedValue(atMp(year, { id: "pre-y" }));
      expect(await act.cancelSubscriptionAction()).toMatchObject({ ok: true });
      expect(gw.cancelPreapproval.mock.calls.map((c) => c[0])).toEqual(["pre-y", "pre-live"]);
      expect(await statuses()).toEqual([["active", "pre-live"], ["expired", "pre-y"]]);
    });

    // Outra conexão ativa a pendente e só confirma quando a action já está parada no lock dela
    const blockedBy = async (pid: number) => {
      for (let i = 0; i < 200; i++) {
        const [{ n }] = await admin`select count(*)::int as n from pg_stat_activity where ${pid} = any(pg_blocking_pids(pid))`;
        if (n > 0) return;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error("a action não chegou a esperar pelo lock: a corrida não foi exercitada");
    };
    const activatingMeanwhile = async <R>(activate: (sql: postgres.TransactionSql) => Promise<void>, run: () => Promise<R>) => {
      const other = postgres(url!, { max: 1, onnotice: () => {} });
      try {
        let result!: Promise<R>;
        await other.begin(async (sql) => {
          await activate(sql);
          const [{ pid }] = await sql`select pg_backend_pid() as pid`;
          result = run();
          await blockedBy(pid);
        });
        return await result;
      } finally {
        await other.end();
      }
    };

    it("ativação no meio da abertura: BILLING_ALREADY_ACTIVE, sem segundo link", async () => {
      const id = await pendingRow();
      const r = await activatingMeanwhile(
        async (sql) => {
          await sql`update billing_subscriptions set status = 'active' where id = ${id}`;
        },
        () => act.startSubscriptionAction(input()),
      );
      expect(r).toMatchObject({ ok: false, code: "BILLING_ALREADY_ACTIVE" });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
      expect(await statuses()).toEqual([["active", "pre-old"]]);
    });

    it("anual ativada no meio do novo pedido de troca: não nasce outra anual", async () => {
      const month = await live();
      const [{ id }] = await admin`insert into billing_subscriptions
        (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, replaces_id)
        values (${T}, 'individual', 'year', 'pending', 39900, 'pre-y', ${month}) returning id`;
      const r = await activatingMeanwhile(
        async (sql) => {
          await sql`update billing_subscriptions set status = 'canceled' where id = ${month}`;
          await sql`update billing_subscriptions set status = 'active' where id = ${id}`;
        },
        () => act.switchToYearlyAction(),
      );
      expect(r).toMatchObject({ ok: false, code: "BILLING_ALREADY_ACTIVE" });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
      expect((await rows()).filter((s) => s.status === "pending")).toHaveLength(0);
    });

    it.each(["2027-01-07T11:30:00Z", "2027-01-07T11:59:59Z", "2027-01-07T13:00:00Z"])(
      "trocar para anual em cima da renovação (%s): recusa e não cria nada",
      async (now) => {
        vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
        try {
          await live();
          expect(await act.switchToYearlyAction()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
          expect(gw.createPreapproval).not.toHaveBeenCalled();
          expect(await rows()).toHaveLength(1);
        } finally {
          vi.useRealTimers();
        }
      },
    );
  });

  it("login sem agenda não conta vaga: o Individual segue à venda", async () => {
    await member("u-b", "b@teste.local");
    await pros(1);
    expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
  });

  describe("conta Empresa", () => {
    beforeEach(async () => {
      await admin`update tenants set plan = 'empresa' where id = ${T}`;
      await pros(4);
    });

    it("paga a faixa da equipe; abrir e desistir não muda o plano da conta", async () => {
      expect(await act.startSubscriptionAction(input({ planId: "empresa_4_6" }))).toMatchObject({ ok: true });
      expect(gw.createPreapproval).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 21990 }));
      expect(await planOf()).toBe("empresa");
    });

    it("Individual com 4 pessoas é recusado, sem cobrar nem desativar ninguém", async () => {
      expect(await act.startSubscriptionAction(input({ planId: "individual" }))).toEqual({
        ok: false,
        code: "BILLING_SEATS_EXCEED",
        field: "4",
      });
      expect(await rows()).toHaveLength(0);
      expect((await admin`select count(*)::int as n from professionals where tenant_id = ${T} and active`)[0]!.n).toBe(4);
    });
  });

  describe("changePlanAction", () => {
    const change = (o: Record<string, unknown> = {}) =>
      act.changePlanAction({ planId: "individual", interval: "month", autoAgenda: false, ...o });

    it("ligar Agenda (subir): atualiza o valor no MP na hora e na linha", async () => {
      const id = await live();
      expect(await change({ autoAgenda: true })).toEqual({ ok: true, data: {} });
      expect(gw.updatePreapprovalAmount).toHaveBeenCalledWith("pre-live", 7980);
      expect((await rows()).find((s) => s.id === id)).toMatchObject({ amount_cents: 7980, auto_agenda: true, pending_change: null });
    });

    it("subir para Empresa (fora de venda): BILLING_PLAN_UNAVAILABLE; faixa pequena demais: BILLING_SEATS_EXCEED", async () => {
      await live();
      await pros(3);
      expect(await change({ planId: "empresa_2_3" })).toMatchObject({ ok: false, code: "BILLING_PLAN_UNAVAILABLE" });
      expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
      expect(await change({ planId: "individual" })).toMatchObject({ ok: false, code: "BILLING_SEATS_EXCEED", field: "3" });
    });

    it("descer ou desligar Agenda: só grava pending_change, sem tocar no MP nem no valor atual", async () => {
      await live({ amount: 7980 });
      await admin`update billing_subscriptions set auto_agenda = true where tenant_id = ${T}`;
      expect(await change({ planId: "individual", autoAgenda: false })).toEqual({ ok: true, data: {} });
      expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
      const [s] = await rows();
      expect(s.amount_cents).toBe(7980);
      expect(s.pending_change).toMatchObject({ planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990 });
    });

    it("subir depois de agendar descida cancela o agendamento", async () => {
      await live();
      await admin`update billing_subscriptions set pending_change = ${admin.json({ planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990, requestedAt: new Date().toISOString() })} where tenant_id = ${T}`;
      await change({ autoAgenda: true });
      expect((await rows())[0].pending_change).toBeNull();
    });

    it("MP recusa o novo valor: BILLING_UNAVAILABLE e nada muda", async () => {
      await live();
      gw.updatePreapprovalAmount.mockRejectedValueOnce(new MpApiError(500));
      expect(await change({ autoAgenda: true })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
      expect((await rows())[0]).toMatchObject({ amount_cents: 3990, auto_agenda: false });
    });

    it("mensal para anual reaproveita switchToYearly; anual para mensal é recusado", async () => {
      await live();
      gw.createPreapproval.mockResolvedValueOnce({ id: "pre-y", initPoint: "https://mp.test/checkout/pre-y" });
      expect(await change({ interval: "year" })).toEqual({ ok: true, data: { url: "https://mp.test/checkout/pre-y" } });
      await admin`delete from billing_subscriptions where tenant_id = ${T} and status = 'pending'`;
      await admin`update billing_subscriptions set interval = 'year', amount_cents = 39900 where tenant_id = ${T}`;
      expect(await change({ interval: "month" })).toMatchObject({ ok: false, code: "VALIDATION" });
    });

    it("sem assinatura: NOT_FOUND; chave desligada: BILLING_UNAVAILABLE; plano à venda inexistente: BILLING_PLAN_UNAVAILABLE", async () => {
      expect(await change()).toMatchObject({ ok: false, code: "NOT_FOUND" });
      await live();
      expect(await change({ planId: "x" })).toMatchObject({ ok: false, code: "BILLING_PLAN_UNAVAILABLE" });
      vi.stubEnv("BILLING_ENABLED", "");
      expect(await change()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    });

    describe("com a proposta valendo", () => {
      const requestedAt = "2026-12-20T12:00:00.000Z";
      const offer = { fullCents: 12990 };
      const back = { planId: "empresa_2_3", interval: "month", autoAgenda: false, amountCents: 12990, requestedAt, offer };
      beforeEach(async () => {
        await live({ plan: "empresa_2_3", amount: 11041 });
        await admin`update tenants set plan = 'empresa' where id = ${T}`;
        await admin`update billing_subscriptions set pending_change = ${admin.json(back)} where tenant_id = ${T}`;
      });

      it("subir: BILLING_OFFER_ACTIVE, sem chamar o MP e sem mudar a linha", async () => {
        expect(await change({ planId: "empresa_4_6" })).toMatchObject({ ok: false, code: "BILLING_OFFER_ACTIVE" });
        expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
        expect((await rows())[0]).toMatchObject({ plan_id: "empresa_2_3", amount_cents: 11041, pending_change: back });
      });

      it("descer: a volta passa a ser a faixa menor, mantendo a marca; o cobrado não muda", async () => {
        expect(await change({ planId: "individual" })).toEqual({ ok: true, data: {} });
        const [s] = await rows();
        expect(s.amount_cents).toBe(11041);
        expect(s.pending_change).toEqual({ ...back, planId: "individual", amountCents: 3990 });
      });

      it("desfazer a descida volta ao plano atual pelo valor cheio, nunca apaga a volta", async () => {
        await change({ planId: "individual" });
        expect(await change({ planId: "empresa_2_3" })).toEqual({ ok: true, data: {} });
        expect((await rows())[0]).toMatchObject({ amount_cents: 11041, pending_change: back });
        expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
      });
    });

    describe("subir com um link anual da faixa antiga ainda aberto", () => {
      const yearly = async (status: MpPreapproval["status"]) => {
        const oldId = await live();
        await admin`insert into billing_subscriptions
          (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, replaces_id)
          values (${T}, 'individual', 'year', 'pending', 39900, 'pre-year', ${oldId})`;
        gw.getPreapproval.mockResolvedValue({
          id: "pre-year",
          status,
          externalReference: null,
          amountCents: 39900,
          currency: "BRL",
          interval: "year",
          nextPaymentAt: null,
        } as MpPreapproval);
      };
      const state = async () => (await rows()).map((s) => [s.status, s.amount_cents]).sort();
      const untouched = async () => {
        expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
        expect(await state()).toEqual([["active", 3990], ["pending", 39900]]);
      };

      it("o link é cancelado no MP e vencido antes da subida", async () => {
        await yearly("pending");
        expect(await change({ autoAgenda: true })).toEqual({ ok: true, data: {} });
        expect(gw.cancelPreapproval).toHaveBeenCalledExactlyOnceWith("pre-year");
        expect(gw.cancelPreapproval.mock.invocationCallOrder[0]).toBeLessThan(
          gw.updatePreapprovalAmount.mock.invocationCallOrder[0],
        );
        expect(await state()).toEqual([["active", 7980], ["expired", 39900]]);
      });

      it("o MP não cancela: BILLING_UNAVAILABLE e nada muda", async () => {
        await yearly("pending");
        gw.cancelPreapproval.mockRejectedValueOnce(new MpApiError(500));
        expect(await change({ autoAgenda: true })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
        await untouched();
      });

      it("o MP não responde a leitura do link: BILLING_UNAVAILABLE e nada muda", async () => {
        await yearly("pending");
        gw.getPreapproval.mockRejectedValueOnce(new MpApiError(500));
        expect(await change({ autoAgenda: true })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
        expect(gw.cancelPreapproval).not.toHaveBeenCalled();
        await untouched();
      });

      it("link já autorizado não é cancelado às cegas: BILLING_ALREADY_ACTIVE e nada sobe", async () => {
        await yearly("authorized");
        expect(await change({ autoAgenda: true })).toMatchObject({ ok: false, code: "BILLING_ALREADY_ACTIVE" });
        expect(gw.cancelPreapproval).not.toHaveBeenCalled();
        await untouched();
      });
    });

    it("cancelamento que acontece junto não é sobrescrito pela subida", async () => {
      await live();
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      let entered!: () => void;
      const cancelling = new Promise<void>((r) => (entered = r));
      // O cancelamento para no MP com o lock na mão; a subida tem de esperar e reler
      gw.cancelPreapproval.mockImplementationOnce(async () => {
        entered();
        await held;
      });
      const cancel = act.cancelSubscriptionAction();
      await cancelling;
      const up = change({ autoAgenda: true });
      await new Promise((r) => setTimeout(r, 200));
      release();
      expect(await cancel).toMatchObject({ ok: true });
      expect(await up).toMatchObject({ ok: false, code: "VALIDATION" });
      expect(gw.updatePreapprovalAmount).not.toHaveBeenCalled();
      expect((await rows())[0]).toMatchObject({ amount_cents: 3990, auto_agenda: false, cancel_at_period_end: true });
    });

    it("limite por hora: RATE_LIMITED", async () => {
      await live();
      for (let i = 0; i < 4; i++) {
        await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
          values (${T}, 'individual', 'month', 'expired', 3990)`;
      }
      expect(await change({ autoAgenda: true })).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    });
  });

  describe("cancelar e oferta de 7 dias", () => {
    const cancel = () => act.cancelSubscriptionAction();
    const feedback = (o: Record<string, unknown> = {}) =>
      act.saveCancelFeedbackAction({ reason: "caro", marketingOptIn: false, ...o });
    const grants = () => admin`select * from billing_courtesy_grants where tenant_id = ${T}`;

    it("cancelar chama o MP sem pedir motivo, não apaga nada e devolve as datas", async () => {
      const id = await live();
      expect(await cancel()).toEqual({
        ok: true,
        data: { usableUntil: "2027-01-07T12:00:00.000Z", readOnlyUntil: "2027-04-07T12:00:00.000Z" },
      });
      expect(gw.cancelPreapproval).toHaveBeenCalledWith("pre-live");
      const [s] = await rows();
      expect(s).toMatchObject({
        id,
        status: "active",
        cancel_at_period_end: true,
        cancel_reason: null,
        marketing_opt_in: false,
      });
      expect(s.canceled_at).not.toBeNull();
      const pv = await view.loadPlanView(T, session.userEmail, { BILLING_ENABLED: "true" });
      expect(pv).toMatchObject({
        state: "active",
        cancelAtPeriodEnd: true,
        planId: "individual",
        amountCents: 3990,
        currentPeriodEnd: "2027-01-07T12:00:00.000Z",
      });
    });

    it("o MP não conhece a mensal (404): vale como já cancelada", async () => {
      await live();
      gw.cancelPreapproval.mockRejectedValueOnce(new MpApiError(404));
      expect(await cancel()).toMatchObject({ ok: true });
      expect((await rows())[0].cancel_at_period_end).toBe(true);
    });

    it("cancelar de novo não chama o MP outra vez", async () => {
      await live();
      await cancel();
      expect(await cancel()).toMatchObject({ ok: true });
      expect(gw.cancelPreapproval).toHaveBeenCalledTimes(1);
    });

    it("o retorno depois de cancelar grava o motivo e o opt-in", async () => {
      await live();
      await cancel();
      expect(await feedback({ reason: "pouco_movimento", marketingOptIn: true })).toEqual({ ok: true, data: null });
      expect((await rows())[0]).toMatchObject({ cancel_reason: "pouco_movimento", marketing_opt_in: true });
    });

    it("dá para marcar só as novidades, sem motivo", async () => {
      await live();
      await cancel();
      expect(await feedback({ reason: null, marketingOptIn: true })).toMatchObject({ ok: true });
      expect((await rows())[0]).toMatchObject({ cancel_reason: null, marketing_opt_in: true });
    });

    it.each([
      ["motivo fora da lista", { reason: "sei lá" }],
      ["motivo ausente", { reason: undefined }],
      ["opt-in não booleano", { marketingOptIn: "sim" }],
    ])("%s: VALIDATION e nada muda", async (_n, over) => {
      await live();
      await cancel();
      expect(await feedback(over)).toMatchObject({ ok: false, code: "VALIDATION" });
      expect((await rows())[0]).toMatchObject({ cancel_reason: null, marketing_opt_in: false });
    });

    it("retorno em assinatura em dia: NOT_FOUND e nada gravado", async () => {
      await live();
      expect(await feedback({ marketingOptIn: true })).toMatchObject({ ok: false, code: "NOT_FOUND" });
      expect((await rows())[0]).toMatchObject({ cancel_reason: null, marketing_opt_in: false, cancel_at_period_end: false });
    });

    it("retorno sem permissão: FORBIDDEN", async () => {
      await live();
      await cancel();
      session.role = "professional" as never;
      expect(await feedback()).toMatchObject({ ok: false, code: "FORBIDDEN" });
      session.role = "owner";
      expect((await rows())[0].cancel_reason).toBeNull();
    });

    it("duas contas: o retorno só altera a própria", async () => {
      await live();
      await cancel();
      const [{ id: other }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
      await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, cancel_at_period_end)
        values (${other}, 'individual', 'month', 'active', 3990, true)`;
      await feedback();
      const theirs = await admin`select cancel_reason from billing_subscriptions where tenant_id = ${other}`;
      expect(theirs[0].cancel_reason).toBeNull();
    });

    it("cancelar sem assinatura: NOT_FOUND; com chave desligada: BILLING_UNAVAILABLE", async () => {
      expect(await cancel()).toMatchObject({ ok: false, code: "NOT_FOUND" });
      vi.stubEnv("BILLING_ENABLED", "");
      expect(await cancel()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    });

    it("aceitar a oferta duas vezes seguidas: um registro e uma troca de valor no MP", async () => {
      await live();
      const first = await act.acceptRetentionOfferAction();
      expect(first).toEqual({ ok: true, data: { nextPaymentAt: "2027-01-07T12:00:00.000Z" } });
      expect(await act.acceptRetentionOfferAction()).toMatchObject({ ok: false, code: "BILLING_OFFER_USED" });
      expect(await grants()).toHaveLength(1);
      expect(gw.updatePreapprovalAmount).toHaveBeenCalledExactlyOnceWith("pre-live", 3192);
      expect(gw.pausePreapproval).not.toHaveBeenCalled();
      const pv = await view.loadPlanView(T, session.userEmail, { BILLING_ENABLED: "true" });
      expect(pv).toMatchObject({ offer: null, amountCents: 3192, discountFullCents: 3990, courtesyUntil: null });
    });

    it("duplo clique em paralelo: ainda uma só cortesia", async () => {
      await live();
      const rs = await Promise.all([act.acceptRetentionOfferAction(), act.acceptRetentionOfferAction()]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(await grants()).toHaveLength(1);
      expect(gw.updatePreapprovalAmount).toHaveBeenCalledTimes(1);
    });

    it("MP falha ao baixar o valor: BILLING_UNAVAILABLE e nada é gravado (dá para tentar de novo)", async () => {
      await live();
      gw.updatePreapprovalAmount.mockRejectedValueOnce(new MpApiError(500));
      expect(await act.acceptRetentionOfferAction()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
      expect(await grants()).toHaveLength(0);
      expect(await act.acceptRetentionOfferAction()).toMatchObject({ ok: true });
    });

    it("oferta sem assinatura: NOT_FOUND; já cancelada: recusa", async () => {
      expect(await act.acceptRetentionOfferAction()).toMatchObject({ ok: false, code: "NOT_FOUND" });
      await live();
      await cancel();
      expect(await act.acceptRetentionOfferAction()).toMatchObject({ ok: false });
      expect(await grants()).toHaveLength(0);
    });
  });

  it("switchToYearly cria linha anual pending com replaces_id e startAt = fim do período", async () => {
    const id = await live();
    gw.createPreapproval.mockResolvedValueOnce({ id: "pre-y", initPoint: "https://mp.test/checkout/pre-y" });
    const r = await act.switchToYearlyAction();
    expect(r).toEqual({ ok: true, data: { url: "https://mp.test/checkout/pre-y" } });
    const y = (await rows()).find((s) => s.status === "pending")!;
    expect(y).toMatchObject({ interval: "year", amount_cents: 39900, replaces_id: id });
    expect(gw.createPreapproval.mock.calls[0][0].backUrl).toBe("https://app.bubbly.app.br/assinar?voltou=anual");
    expect(gw.createPreapproval).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: y.id, interval: "year", startAt: new Date("2027-01-07T12:00:00Z") }),
    );
    // segundo clique reaproveita
    gw.getPreapproval.mockResolvedValue({
      id: "pre-y",
      status: "pending",
      initPoint: "https://mp.test/checkout/pre-y",
      startAt: new Date("2027-01-07T12:00:00Z"),
    } as MpPreapproval);
    expect(await act.switchToYearlyAction()).toMatchObject({ ok: true });
    expect(gw.createPreapproval).toHaveBeenCalledTimes(1);
  });

  it("switchToYearly mantém a Agenda automática no valor anual e recusa quem não tem assinatura ou já é anual", async () => {
    expect(await act.switchToYearlyAction()).toMatchObject({ ok: false, code: "NOT_FOUND" });
    await live({ amount: 7980 });
    await admin`update billing_subscriptions set auto_agenda = true where tenant_id = ${T}`;
    await act.switchToYearlyAction();
    expect((await rows()).find((s) => s.status === "pending")!.amount_cents).toBe(79800);
    await admin`delete from billing_subscriptions where tenant_id = ${T} and status = 'pending'`;
    await admin`delete from billing_subscriptions where tenant_id = ${T}`;
    await live({ interval: "year", amount: 39900, mp: "pre-y2" });
    expect(await act.switchToYearlyAction()).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("syncMySubscription: relê a preapproval, ativa e devolve a visão", async () => {
    await act.startSubscriptionAction(input());
    const [s] = await rows();
    gw.getPreapproval.mockResolvedValue({
      id: "pre-new",
      status: "authorized",
      externalReference: s.id,
      amountCents: 3990,
      currency: "BRL",
      interval: "month",
      nextPaymentAt: new Date("2027-01-07T12:00:00Z"),
    } satisfies MpPreapproval);
    const r = await act.syncMySubscriptionAction();
    expect(r).toMatchObject({ ok: true, data: { state: "active", planId: "individual", amountCents: 3990 } });
    expect((await rows())[0].status).toBe("active");
  });

  it("loadPlanView: off, courtesy, none, pending", async () => {
    // O plano da conta vem em todo estado, inclusive com a cobrança desligada (Meu plano abre assim)
    expect(await view.loadPlanView(T, "x@y.local", {})).toMatchObject({ state: "off", accountPlan: "individual" });
    await admin`update tenants set plan = 'empresa' where id = ${T}`;
    expect((await view.loadPlanView(T, "x@y.local", {})).accountPlan).toBe("empresa");
    await admin`update tenants set plan = 'individual' where id = ${T}`;
    const on = { BILLING_ENABLED: "true" };
    // Teste já vencido e sem assinatura: "none" (o job leva a só consulta); o estado "trial" tem teste próprio
    await admin`update tenants set trial_ends_at = now() - interval '1 day' where id = ${T}`;
    expect(await view.loadPlanView(T, "Dona@teste.local", on)).toMatchObject({
      state: "none",
      planId: null,
      defaultPayerEmail: "Dona@teste.local",
    });
    const courtesy = { ...on, BILLING_COURTESY_EMAILS: "DONA@teste.local " };
    expect((await view.loadPlanView(T, "x@y.local", courtesy)).state).toBe("courtesy");
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${T}, 'individual', 'month', 'pending', 3990)`;
    expect(await view.loadPlanView(T, "x@y.local", on)).toMatchObject({ state: "pending", amountCents: 3990 });
  });

  describe("só consulta e conta encerrada", () => {
    const PURGE = new Date("2027-04-07T03:00:00Z");
    const readOnly = () =>
      admin`update tenants set read_only_since = '2027-01-07T03:00:00Z', purge_at = ${PURGE} where id = ${T}`;
    const closed = () => admin`update tenants set closed_at = now(), name = 'Estabelecimento encerrado' where id = ${T}`;
    const canceled = () =>
      admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end, canceled_at, cancel_at_period_end)
        values (${T}, 'individual', 'month', 'canceled', 3990, '2027-01-07T03:00:00Z', now(), true)`;
    const tenantRow = async () => (await admin`select * from tenants where id = ${T}`)[0];

    it("loadPlanView: read_only com o plano anterior e a data da limpeza; a pendente não o esconde", async () => {
      const on = { BILLING_ENABLED: "true" };
      await canceled();
      await readOnly();
      await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
        values (${T}, 'individual', 'month', 'pending', 3990)`;
      expect(await view.loadPlanView(T, "x@y.local", on)).toMatchObject({
        state: "read_only",
        planId: "individual",
        interval: "month",
        amountCents: 3990,
        readOnlyUntil: PURGE.toISOString(),
      });
    });

    it("cancelada com período pago: a assinatura nova só começa quando ele acaba", async () => {
      const paidUntil = new Date(Date.now() + 20 * 24 * 3_600_000);
      await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end, canceled_at, cancel_at_period_end)
        values (${T}, 'individual', 'month', 'canceled', 3990, ${paidUntil}, now(), true)`;
      await admin`update tenants set trial_ends_at = '2026-01-01T00:00:00Z' where id = ${T}`;
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
      expect(gw.createPreapproval).toHaveBeenCalledWith(expect.objectContaining({ startAt: paidUntil }));
    });

    it("plano estornado, cancelado e assinado de novo: cobra na hora", async () => {
      const end = new Date(Date.now() + 300 * 24 * 3_600_000);
      const [{ id }] = await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end, canceled_at, cancel_at_period_end)
        values (${T}, 'individual', 'year', 'canceled', 39900, ${end}, now(), true) returning id`;
      await admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status)
        values (${T}, ${id}, 'pay-refunded', 39900, 'refunded')`;
      await admin`update tenants set trial_ends_at = '2026-01-01T00:00:00Z' where id = ${T}`;
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: true });
      expect(gw.createPreapproval.mock.calls[0][0].startAt).toBeUndefined();
    });

    it("reativar em só consulta cria a linha pending normal e abre o checkout", async () => {
      await canceled();
      await readOnly();
      const r = await act.startSubscriptionAction(input());
      expect(r).toEqual({ ok: true, data: { url: "https://mp.test/checkout/pre-new" } });
      expect((await rows()).map((x) => x.status)).toEqual(["canceled", "pending"]);
    });

    it("conta encerrada não assina antes de começar de novo", async () => {
      await closed();
      expect(await act.startSubscriptionAction(input())).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
      expect(gw.createPreapproval).not.toHaveBeenCalled();
    });

    it("restartAccountAction: só com closed_at; zera as datas, refaz a entrada e devolve o redirect", async () => {
      expect(await act.restartAccountAction()).toMatchObject({ ok: false, code: "VALIDATION" }); // não está encerrada
      await readOnly();
      expect(await act.restartAccountAction()).toMatchObject({ ok: false, code: "VALIDATION" }); // só consulta não reinicia
      expect((await tenantRow()).read_only_since).not.toBeNull();

      await canceled();
      await admin`update memberships set onboarding_done_at = now(), tour_done_at = now(), page_tours_seen = '{clientes,financeiro}' where tenant_id = ${T}`;
      await admin`update tenants set closed_at = now(), purge_warned_at = now() where id = ${T}`;
      expect(await act.restartAccountAction()).toEqual({ ok: true, data: { redirect: "/primeiro-acesso" } });
      const t = await tenantRow();
      expect([t.closed_at, t.read_only_since, t.purge_at, t.purge_warned_at]).toEqual([null, null, null, null]);
      const [m] = await admin`select onboarding_done_at, tour_done_at, page_tours_seen from memberships where tenant_id = ${T} limit 1`;
      expect([m.onboarding_done_at, m.tour_done_at]).toEqual([null, null]);
      expect(m.page_tours_seen).toEqual([]);
      expect((await rows()).map((x) => x.status)).toEqual(["expired"]);
      // Segunda vez (duplo clique): nada a fazer
      expect(await act.restartAccountAction()).toMatchObject({ ok: false, code: "VALIDATION" });
    });

    it("depois de começar de novo, o job não usa o cancelamento antigo; o teste já usado leva a só consulta (precisa assinar)", async () => {
      await canceled();
      await closed();
      await act.restartAccountAction();
      const [{ trial_ends_at: fimDoTeste }] = await admin`select trial_ends_at from tenants where id = ${T}`;
      const run = await import("@/features/billing/closure-run");
      const r = await run.runAccountClosure({ sendEmail: async () => true, purge: async () => undefined, pushTenant: async () => 0 }, new Date("2027-06-01T12:00:00Z"));
      expect(r).toMatchObject({ enteredReadOnly: 0, trialEnded: 1 }); // sem teste novo: o antigo já venceu
      const t = await tenantRow();
      expect(t.read_only_since).toEqual(fimDoTeste);
      expect(t.purge_at).toEqual(new Date("2027-08-30T12:00:00Z")); // 90 dias a partir de agora, não do fim do teste (já passou)
    });

    it("restartAccountAction com a chave desligada: BILLING_UNAVAILABLE", async () => {
      await closed();
      vi.stubEnv("BILLING_ENABLED", "");
      expect(await act.restartAccountAction()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
      expect((await tenantRow()).closed_at).not.toBeNull();
    });
  });
});
