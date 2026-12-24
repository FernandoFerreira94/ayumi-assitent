// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PushRun } from "@/features/push/core";
import type { PushPayload } from "@/features/push/port";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-20T12:00:00Z");
const JANUARY = new Date("2027-01-05T12:00:00Z");
const SENT: PushRun = { sent: 1, removed: 0, failed: 0 };
const WARN: PushPayload = {
  title: "bubbly",
  body: "Você já usou 80% das mensagens deste mês.",
  url: "/ajustes/whatsapp",
  tag: "saldo-80",
};
const STOP: PushPayload = {
  title: "bubbly",
  body: "Suas mensagens pararam. Toque para ver.",
  url: "/ajustes/whatsapp",
  tag: "saldo-100",
};

d("runWaAlerts: push dos 80% e dos 100% do saldo (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let alerts: typeof import("@/features/billing/wa-alerts");
  let pushes: { tenantId: string; msg: PushPayload }[];
  let push: (tenantId: string) => Promise<PushRun>;

  const run = (now = NOW) =>
    alerts.runWaAlerts(
      {
        pushOwners: async (tenantId, msg) => {
          const result = await push(tenantId);
          pushes.push({ tenantId, msg });
          return result;
        },
      },
      now,
    );
  const salon = async (provider = "gupshup", status = "active") => {
    const [{ id }] = await admin`insert into tenants (name, plan, whatsapp_provider)
      values ('Studio Lia', 'empresa', ${provider}) returning id`;
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${id}, 'empresa_2_3', 'month', ${status}, 9990)`;
    return id as string;
  };
  const used = (tenantId: string, units: number, at = NOW) =>
    admin`insert into wa_usage (tenant_id, kind, units, franchise, status, created_at)
      values (${tenantId}, 'notice', ${units}, 1200, 'sent', ${at})`;
  const marks = async (tenantId: string) =>
    (await admin`select level from wa_usage_alerts where tenant_id = ${tenantId}`).map((r) => r.level);
  const messagesTo = (tenantId: string) => pushes.filter((p) => p.tenantId === tenantId).map((p) => p.msg);

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    alerts = await import("@/features/billing/wa-alerts");
    // A rodada varre todos os salões: marca antes os que já existem, para as contagens serem só de cada caso
    pushes = [];
    push = async () => SENT;
    await run(NOW);
    await run(JANUARY);
  });
  beforeEach(() => {
    pushes = [];
    push = async () => SENT;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("80%: um push só à dona, e a segunda rodada não repete", async () => {
    const t = await salon();
    await used(t, 960);
    expect(await run()).toEqual({ warned: 1, stopped: 0, failed: 0 });
    expect(await run()).toEqual({ warned: 0, stopped: 0, failed: 0 });
    expect(messagesTo(t)).toEqual([WARN]);
  });

  it("abaixo de 80%: nada", async () => {
    const t = await salon();
    await used(t, 959);
    await run();
    expect(messagesTo(t)).toEqual([]);
    expect(await marks(t)).toEqual([]);
  });

  it("duas rodadas juntas mandam um push só", async () => {
    const t = await salon();
    await used(t, 960);
    await Promise.all([run(), run()]);
    expect(messagesTo(t)).toEqual([WARN]);
  });

  it("direto nos 100%: só o aviso de parada", async () => {
    const t = await salon();
    await used(t, 1200);
    expect(await run()).toEqual({ warned: 0, stopped: 1, failed: 0 });
    await run();
    expect(messagesTo(t)).toEqual([STOP]);
  });

  it("parou e um envio falho devolveu saldo: não manda o dos 80% depois", async () => {
    const t = await salon();
    await used(t, 1200);
    await run();
    await admin`update wa_usage set units = 1199 where tenant_id = ${t}`;
    await run();
    expect(messagesTo(t)).toEqual([STOP]);
  });

  it("comprou 500 e o pacote também acabou: avisa a parada de novo", async () => {
    const t = await salon();
    await used(t, 1200);
    await run();
    await admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status, paid_at, valid_until)
      values (${t}, 'msgs_500', 500, 4490, 'approved', '2026-12-10T12:00:00Z', '2027-02-01T03:00:00Z')`;
    await used(t, 500);
    await run();
    expect(messagesTo(t)).toEqual([STOP, STOP]);
  });

  it("na virada do mês volta a avisar", async () => {
    const t = await salon();
    await used(t, 960);
    await run();
    await used(t, 960, JANUARY);
    await run(JANUARY);
    expect(messagesTo(t)).toEqual([WARN, WARN]);
  });

  const broken: [string, () => Promise<PushRun>][] = [
    ["o envio lança", () => Promise.reject(new Error("push fora"))],
    ["todos os aparelhos falham", async () => ({ sent: 0, removed: 0, failed: 2 })],
  ];
  it.each(broken)("%s: não prende a marca, e a rodada seguinte envia", async (_case, fail) => {
    const t = await salon();
    await used(t, 960);
    push = fail;
    expect(await run()).toEqual({ warned: 0, stopped: 0, failed: 1 });
    expect(await marks(t)).toEqual([]);
    push = async () => SENT;
    expect(await run()).toEqual({ warned: 1, stopped: 0, failed: 0 });
    expect(await marks(t)).toEqual(["warn"]);
  });

  it("dona sem aparelho: a marca fica", async () => {
    const t = await salon();
    await used(t, 960);
    push = async () => ({ sent: 0, removed: 0, failed: 0 });
    await run();
    await run();
    expect(messagesTo(t)).toEqual([WARN]);
    expect(await marks(t)).toEqual(["warn"]);
  });

  it.each(["evolution", "meta"])("salão %s: nada", async (provider) => {
    const t = await salon(provider);
    await used(t, 1200);
    await run();
    expect(messagesTo(t)).toEqual([]);
  });

  it.each(["read_only_since", "closed_at"])("conta com %s: nada", async (column) => {
    const t = await salon();
    await used(t, 1200);
    await admin`update tenants set ${admin(column)} = now() where id = ${t}`;
    await run();
    expect(messagesTo(t)).toEqual([]);
  });

  it("pagamento atrasado: sem push de saldo (o aviso é o da cobrança)", async () => {
    const t = await salon("gupshup", "past_due");
    await used(t, 1200);
    // Só é negado com a cobrança valendo para a conta
    await admin`update tenants set billing_test = true where id = ${t}`;
    await run();
    expect(messagesTo(t)).toEqual([]);
    expect(await marks(t)).toEqual([]);
  });

  it("falha num salão não impede o outro", async () => {
    const down = await salon();
    const ok = await salon();
    await used(down, 960);
    await used(ok, 960);
    push = async (tenantId) => (tenantId === down ? Promise.reject(new Error("push fora")) : SENT);
    expect(await run()).toEqual({ warned: 1, stopped: 0, failed: 1 });
    expect(messagesTo(ok)).toEqual([WARN]);
    expect(await marks(down)).toEqual([]);
  });
});
