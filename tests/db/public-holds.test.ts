// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment } from "@/features/payments/gateway";
import { fakePort } from "../fake-port";

const h = vi.hoisted(() => ({ texts: [] as string[], pushes: [] as { title: string; body: string; url: string; tag: string }[] }));
vi.mock("@/features/messaging/evolution", async () => {
  const { fakePort } = await import("../fake-port");
  return {
    messagingForInstance: () =>
      fakePort({
        sendText: async (_to: string, text: string) => {
          h.texts.push(text);
          return { id: `m${h.texts.length}` };
        },
      }),
  };
});
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => ({ send: async () => {} }) }));
vi.mock("@/features/push/core", () => ({
  sendToAll: async (_tx: unknown, _port: unknown, payload: { title: string; body: string; url: string; tag: string }) => {
    h.pushes.push(payload);
    return { sent: 1, removed: 0, failed: 0 };
  },
}));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  nextSendable: (d: Date) => d,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T15:00:00Z");
const STARTS = "2030-05-14T13:00:00Z"; // terça 10h (Brasília)
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);
const port = async () =>
  fakePort({
    sendText: async (_to: string, t: string) => {
      h.texts.push(t);
      return { id: `r${h.texts.length}` };
    },
  });

d("agendamento online: reserva do link vence e pagamento zera a reserva (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string;
  let releaseExpiredHolds: typeof import("@/features/public-booking/holds").releaseExpiredHolds;
  let ch: typeof import("@/features/payments/charges");
  let withTenant: typeof import("@/db/client").withTenant;
  const push = { send: async () => {} } as never;

  const hold = async (holdUntil: Date | null, over: { status?: string; reminder?: Date | null } = {}) => {
    const [a] = await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,booked_via,deposit_requested_cents,public_hold_until,reminder_sent_at)
      values (${T},${cli},${svc},8000,${STARTS},${new Date(Date.parse(STARTS) + 3600_000).toISOString()},${over.status ?? "pending_confirmation"},'public',3000,${holdUntil},${over.reminder ?? null}) returning id`;
    const [c] = await admin`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,link_token_hash,expires_at)
      values (${T},${a.id},${cli},3000,${"h" + Math.random()},${holdUntil ?? min(30)}) returning id`;
    return { id: a.id as string, chargeId: c.id as string };
  };
  const row = async (id: string) =>
    (await admin`select status, public_hold_until, deposit_notice_at, reply_at, reminder_sent_at, nudge_sent_at, no_reply_at from appointments where id = ${id}`)[0];
  const pay = (chargeId: string): MpPayment => ({
    id: String(Math.floor(Math.random() * 1e9)),
    status: "approved",
    amountCents: 3000,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
  });

  beforeAll(async () => {
    ({ releaseExpiredHolds } = await import("@/features/public-booking/holds"));
    ch = await import("@/features/payments/charges");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 2 });
    await admin`delete from tenants`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, deposit_mode) values ('Studio Ana','inst-a','mercadopago') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Limpeza',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511987655555') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r',false,${new Date(NOW.getTime() + 100 * 86_400_000)})`;
  });
  beforeEach(async () => {
    h.texts.length = 0;
    h.pushes.length = 0;
    await admin`delete from payments_online`;
    await admin`delete from client_ledger`;
    await admin`delete from appointments`;
  });
  afterAll(async () => admin.end());

  it("hold vencido há menos de 5 min ainda espera (folga para o Pix tardio); depois libera", async () => {
    const { id } = await hold(min(-4));
    expect(await releaseExpiredHolds(NOW, push)).toEqual({ released: 0 });
    expect(await row(id)).toMatchObject({ status: "pending_confirmation" });
    expect(h.pushes).toHaveLength(0);
    expect(await releaseExpiredHolds(min(2), push)).toEqual({ released: 1 });
    expect(await row(id)).toMatchObject({ status: "cancelled", public_hold_until: null });
  });

  it("libera hold vencido não pago: cancela, zera a reserva, cancela a cobrança e avisa a dona", async () => {
    const { id, chargeId } = await hold(min(-6));
    expect(await releaseExpiredHolds(NOW, push)).toEqual({ released: 1 });
    expect(await row(id)).toMatchObject({ status: "cancelled", public_hold_until: null });
    expect((await admin`select status from payments_online where id = ${chargeId}`)[0].status).toBe("cancelled");
    expect(h.pushes).toEqual([
      { title: "Bia não pagou", body: "O horário de ter 14/05 · 10h ficou livre de novo.", url: "/agenda?d=2030-05-14", tag: "reserva-link-vencida" },
    ]);
    expect(h.texts).toHaveLength(0);
  });

  it("não mexe em hold ainda no prazo", async () => {
    const { id, chargeId } = await hold(min(10));
    expect(await releaseExpiredHolds(NOW, push)).toEqual({ released: 0 });
    expect(await row(id)).toMatchObject({ status: "pending_confirmation" });
    expect((await row(id)).public_hold_until).not.toBeNull();
    expect((await admin`select status from payments_online where id = ${chargeId}`)[0].status).toBe("open");
    expect(h.pushes).toHaveLength(0);
  });

  it("não mexe em hold pago: só tira a marca e o horário segue", async () => {
    const { id } = await hold(min(-6));
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,amount_cents,kind,reason,method)
      values (${T},${cli},${id},3000,'payment','Sinal pelo Mercado Pago','pix')`;
    expect(await releaseExpiredHolds(NOW, push)).toEqual({ released: 0 });
    expect(await row(id)).toMatchObject({ status: "pending_confirmation", public_hold_until: null });
    expect(h.pushes).toHaveLength(0);
  });

  it("pagamento aprovado zera public_hold_until, confirma e o 'Recebi seu sinal' sai", async () => {
    const { id, chargeId } = await hold(min(10));
    const r = await withTenant(T, (tx) => ch.applyProviderPayment(tx, pay(chargeId), { mpUserId: "777" }, NOW));
    expect(r).toBe("confirmed");
    expect(await row(id)).toMatchObject({ status: "confirmed", public_hold_until: null });
    expect(await releaseExpiredHolds(min(60), push)).toEqual({ released: 0 });
    const { sendDepositNoticesNow } = await import("@/features/payments/notify");
    await sendDepositNoticesNow(T, NOW);
    expect(h.texts.some((t) => /^Recebi seu sinal de R\$\s?30,00 ✅\nSeu horário de Limpeza .* está confirmado\.$/.test(t))).toBe(true);
  });

  it("pagamento depois da liberação vira crédito e não reabre o horário", async () => {
    const { id, chargeId } = await hold(min(-6));
    await releaseExpiredHolds(NOW, push);
    const r = await withTenant(T, (tx) => ch.applyProviderPayment(tx, pay(chargeId), { mpUserId: "777" }, NOW));
    expect(r).toBe("late_credit");
    expect(await row(id)).toMatchObject({ status: "cancelled", public_hold_until: null });
    expect(await admin`select 1 from client_ledger where client_id = ${cli} and appointment_id is null`).toHaveLength(1);
  });

  it("Cobrar sinal da dona numa reserva do link: o novo link não passa do fim da reserva; vencida, sem link (Pix)", async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    const { sendDepositDue } = await import("@/features/reminders/deposit-due");
    const due = (id: string) =>
      withTenant(T, (tx) =>
        sendDepositDue(
          tx,
          id,
          { client: "Bia Souza", service: "Limpeza", startsAt: new Date(STARTS), deposit: { cents: 3000 } },
          {},
          NOW,
          async () => ({ id: "x" }),
        ),
      );
    await admin`update tenants set pix_key = '11987654321' where id = ${T}`;
    const open = await hold(min(10));
    const r1 = await due(open.id);
    expect(r1.text).toContain("/p/");
    expect((await admin`select expires_at from payments_online where id = ${open.chargeId}`)[0].expires_at.getTime()).toBe(min(10).getTime());
    await admin`update appointments set starts_at = starts_at + interval '3 hours', ends_at = ends_at + interval '3 hours' where id = ${open.id}`;
    const past = await hold(min(-1));
    const r2 = await due(past.id);
    expect(r2.text).not.toContain("/p/");
    expect((await admin`select expires_at from payments_online where id = ${past.chargeId}`)[0].expires_at.getTime()).toBe(min(-1).getTime());
  });

  // Duas conexões de verdade: `admin.begin` segura a trava da linha do horário enquanto o outro caminho roda em paralelo.
  const settledWithin = async <T,>(p: Promise<T>, ms: number) =>
    Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);
  const holdingLock = async (id: string, work: (tx: postgres.TransactionSql) => Promise<void>, during: () => Promise<void>) => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const ready = new Promise<void>((r) => (locked = r));
    const tx = admin.begin(async (sql) => {
      await sql`select 1 from appointments where id = ${id} for update`;
      locked();
      await gate;
      await work(sql);
    });
    await ready;
    try {
      await during();
    } finally {
      release();
    }
    await tx;
  };

  describe("webhook e worker se serializam pela trava do horário", () => {
    it("worker liberando primeiro: o pagamento que chega junto vê o horário cancelado e vira crédito", async () => {
      const { id, chargeId } = await hold(min(10));
      let applied: Promise<string> | undefined;
      await holdingLock(
        id,
        async (sql) => {
          await sql`update appointments set status = 'cancelled', public_hold_until = null where id = ${id}`;
        },
        async () => {
          applied = withTenant(T, (tx) => ch.applyProviderPayment(tx, pay(chargeId), { mpUserId: "777" }, NOW));
          // enquanto a trava está presa, o pagamento espera (sem a trava ele leria "pendente" e confirmaria)
          expect(await settledWithin(applied, 400)).toBe(false);
        },
      );
      expect(await applied).toBe("late_credit");
      expect(await row(id)).toMatchObject({ status: "cancelled" });
      expect(await admin`select 1 from client_ledger where client_id = ${cli} and appointment_id is null`).toHaveLength(1);
    });

    it("pagamento gravando primeiro: o worker espera, relê o pago e não cancela", async () => {
      const { id } = await hold(min(-6));
      let released: Promise<{ released: number }> | undefined;
      await holdingLock(
        id,
        async (sql) => {
          await sql`insert into client_ledger (tenant_id,client_id,appointment_id,amount_cents,kind,reason,method)
            values (${T},${cli},${id},3000,'payment','Sinal pelo Mercado Pago','pix')`;
        },
        async () => {
          released = releaseExpiredHolds(NOW, push);
          expect(await settledWithin(released, 400)).toBe(false);
        },
      );
      expect(await released).toEqual({ released: 0 });
      expect(await row(id)).toMatchObject({ status: "pending_confirmation", public_hold_until: null });
      expect(h.pushes).toHaveLength(0);
    });
  });

  describe("rotinas automáticas ignoram a reserva em andamento", () => {
    it("lembrete (1º aviso): só sai sem a reserva", async () => {
      const { runReminders } = await import("@/features/reminders/run");
      const { id } = await hold(min(20));
      await runReminders(port, NOW);
      expect(h.texts).toHaveLength(0);
      expect((await row(id)).reminder_sent_at).toBeNull();
      await admin`update appointments set public_hold_until = null where id = ${id}`;
      await runReminders(port, NOW);
      expect(h.texts).toHaveLength(1);
    });

    it("reforço (2º aviso): não sai", async () => {
      const { runReminders } = await import("@/features/reminders/run");
      const { id } = await hold(new Date("2030-05-14T11:50:00Z"), { reminder: new Date("2030-05-13T18:00:00Z") });
      await runReminders(port, new Date("2030-05-14T11:30:00Z"));
      expect(h.texts).toHaveLength(0);
      expect((await row(id)).nudge_sent_at).toBeNull();
    });

    it("'sem resposta': não marca nem lista", async () => {
      const { claimNoReplies, listNoReplies } = await import("@/features/reminders/no-reply");
      const now = new Date("2030-05-14T12:30:00Z");
      const { id } = await hold(new Date("2030-05-14T12:45:00Z"), { reminder: new Date("2030-05-13T18:00:00Z") });
      expect(await withTenant(T, (tx) => claimNoReplies(tx, now, null))).toEqual([]);
      await admin`update appointments set no_reply_at = ${now.toISOString()} where id = ${id}`;
      expect(await withTenant(T, (tx) => listNoReplies(tx, now))).toEqual([]);
      await admin`update appointments set public_hold_until = null where id = ${id}`;
      expect(await withTenant(T, (tx) => listNoReplies(tx, now))).toHaveLength(1);
    });

    it("resposta '1' da cliente não confirma horário com reserva em andamento", async () => {
      const { handleInbound } = await import("@/features/messaging/inbound");
      const { id } = await hold(min(20), { reminder: NOW });
      const deps = { portFor: port, push: null, now: NOW };
      const msg = { tenantId: T, externalId: "in-1", fromMe: false, phoneDigits: "5511987655555", text: "1" };
      await handleInbound(msg, deps);
      expect(await row(id)).toMatchObject({ status: "pending_confirmation", reply_at: null });
    });
  });
});
