// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MpApiError, type BillingGateway } from "@/features/billing/gateway";
import { assertTestDatabase } from "../db-guard";

const notifyOwner = vi.fn().mockResolvedValue({ ntfy: true, pushed: false });
vi.mock("@/features/admin/notify-owner", () => ({ notifyOwner }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DAY = 86_400_000;
const ago = (n: number) => new Date(Date.now() - n * DAY);
const noDeps = { revokeGoogle: async () => undefined, revokeApple: async () => undefined, disconnect: async () => undefined };

d("excluir conta com plano (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let exit: typeof import("@/features/billing/exit");
  let deleteAccountData: typeof import("@/features/salon/delete-account").deleteAccountData;

  const gw = {
    getPreapproval: vi.fn(),
    cancelPreapproval: vi.fn(),
    listAuthorizedPayments: vi.fn(),
    getPayment: vi.fn(),
    refundPayment: vi.fn(),
  };
  const gateway = gw as unknown as BillingGateway;
  const link = (status: string) => ({ id: "mp-x", status });
  const charge = (paymentId: string, paidAt: Date, paymentStatus = "approved") => ({ paymentId, paidAt, paymentStatus });
  const tasks = () => admin`select * from billing_exit_tasks order by created_at, mp_payment_id`;

  /** Conta com assinatura ativa paga há `days` dias. */
  const seed = async (days: number) => {
    await admin`insert into "user" (id, name, email) values ('exit-a', 'A', 'exit-a@t.test')`;
    const [{ id }] = await admin`insert into tenants (name) values ('A') returning id`;
    await admin`insert into memberships (user_id, tenant_id, role) values ('exit-a', ${id}, 'owner')`;
    const [{ id: sub }] = await admin`
      insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, current_period_end)
      values (${id}, 'individual', 'month', 'active', 3990, 'mp-sub', ${new Date(Date.now() + 10 * DAY)}) returning id`;
    await admin`
      insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status, paid_at)
      values (${id}, ${sub}, 'pay-1', 3990, 'approved', ${ago(days)})`;
  };

  beforeAll(async () => {
    assertTestDatabase(url!);
    exit = await import("@/features/billing/exit");
    ({ deleteAccountData } = await import("@/features/salon/delete-account"));
    admin = postgres(url!, { max: 1 });
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    vi.clearAllMocks();
    await admin`truncate tenants cascade`;
    await admin`truncate billing_exit_tasks`;
    await admin`delete from "user" where id = 'exit-a'`;
    gw.getPreapproval.mockResolvedValue(link("authorized"));
    gw.listAuthorizedPayments.mockResolvedValue([]);
    gw.getPayment.mockResolvedValue({ status: "approved" });
  });

  it("MP fora do ar: a conta some, a tarefa fica e a rodada seguinte cancela", async () => {
    await seed(20);
    const ids = await deleteAccountData("exit-a", noDeps);
    expect(ids).toHaveLength(1);
    expect(await admin`select 1 from "user" where id = 'exit-a'`).toHaveLength(0);
    gw.getPreapproval.mockRejectedValueOnce(new MpApiError(500));
    expect(await exit.runExitTasks(gateway, new Date(), ids)).toEqual({ done: 0, failed: 1, open: 0 });
    expect((await tasks())[0]).toMatchObject({ attempts: 1, done_at: null });
    expect(await exit.runExitTasks(gateway)).toEqual({ done: 1, failed: 0, open: 0 });
    expect(gw.cancelPreapproval).toHaveBeenCalledWith("mp-sub");
  });

  it("falhando há mais de 1 h avisa o admin", async () => {
    await seed(20);
    await deleteAccountData("exit-a", noDeps);
    gw.getPreapproval.mockRejectedValue(new MpApiError(500));
    await exit.runExitTasks(gateway, new Date(Date.now() + 2 * 3_600_000));
    expect(notifyOwner).toHaveBeenCalledTimes(1);
  });

  it("fora dos 7 dias: cobrança antiga fica; a que sair depois da exclusão volta", async () => {
    await seed(20);
    await deleteAccountData("exit-a", noDeps);
    gw.listAuthorizedPayments.mockResolvedValue([charge("pay-1", ago(20)), charge("pay-2", new Date(Date.now() + 60_000))]);
    await exit.runExitTasks(gateway);
    expect(gw.refundPayment.mock.calls).toEqual([["pay-2"]]);
  });

  it("no arrependimento devolve, inclusive o que o aviso ainda não tinha registrado", async () => {
    await seed(2);
    await deleteAccountData("exit-a", noDeps);
    gw.listAuthorizedPayments.mockResolvedValue([charge("pay-1", ago(2)), charge("pay-novo", ago(1))]);
    await exit.runExitTasks(gateway);
    expect(gw.refundPayment.mock.calls).toEqual([["pay-1"], ["pay-novo"]]);
  });

  it("não devolve duas vezes; pagamento em análise deixa a tarefa aberta", async () => {
    await seed(2);
    await deleteAccountData("exit-a", noDeps);
    gw.listAuthorizedPayments.mockResolvedValue([charge("pay-1", ago(2)), charge("pay-2", ago(1), "pending")]);
    gw.getPayment.mockImplementation(async (id: string) => ({ status: id === "pay-1" ? "refunded" : "pending" }));
    expect(await exit.runExitTasks(gateway)).toEqual({ done: 0, failed: 0, open: 1 });
    expect(gw.refundPayment).not.toHaveBeenCalled();
    gw.getPayment.mockImplementation(async (id: string) => ({ status: id === "pay-1" ? "refunded" : "approved" }));
    expect(await exit.runExitTasks(gateway)).toEqual({ done: 1, failed: 0, open: 0 });
    expect(gw.refundPayment.mock.calls).toEqual([["pay-2"]]);
  });

  it("o papel do app não lê a fila", async () => {
    const [{ ok }] = await admin`select has_table_privilege('app_user', 'billing_exit_tasks', 'select') as ok`;
    expect(ok).toBe(false);
  });
});
