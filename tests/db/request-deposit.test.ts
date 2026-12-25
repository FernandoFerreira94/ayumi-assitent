// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const ids = vi.hoisted(() => ({ n: 0 }));
const failWith = vi.hoisted(() => ({ offline: false }));
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
      sendText: async (_to: string, text: string) => {
        if (failWith.offline) {
          const m = await import("@/features/messaging/port");
          throw new m.MessagingOfflineError("off");
        }
        sent.push(text);
        return { id: `rq${++ids.n}` };
      },
    };
    return {
      ...p,
      sendNotice: async (to: string, n: NoticeLike) => {
        (await import("@/features/messaging/notice")).assertNoticeVars(n);
        return p.sendText(to, n.text);
      },
    };
  },
}));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
  nextSendable: (t: Date) => t,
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

d("Pedir sinal depois de agendar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

  beforeAll(async () => {
    process.env.BETTER_AUTH_URL = "https://app.teste";
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    failWith.offline = false;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance, pix_key) values ('Studio Sinal','pix_key','sinal','ana@pix.com') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977772222') returning id`;
    session.tenantId = T;
  });
  afterAll(async () => admin.end());

  const appt = async (h = 48, status = "pending_confirmation") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(h)},${at(h + 1)},8000,${status}) returning id`
    )[0].id as string;
  const requested = async (id: string) =>
    (await admin`select deposit_requested_cents, deposit_link_sent_at from appointments where id = ${id}`)[0];
  const core = () => import("@/features/payments/request-deposit");

  it("Pix próprio: grava o pedido e manda a chave + o copia e cola", async () => {
    const id = await appt();
    expect(await (await core()).requestDepositNow(T, id, 2400, now)).toEqual({ ok: true, data: undefined });
    const r = await requested(id);
    expect(r.deposit_requested_cents).toBe(2400);
    expect(r.deposit_link_sent_at).not.toBeNull();
    expect(sent[0]).toContain("Pix: ana@pix.com");
    expect(sent[0]).toContain("R$");
  });

  it("depois de pedido, a folha mostra Cobrar sinal e não oferece pedir de novo", async () => {
    const id = await appt();
    await (await core()).requestDepositNow(T, id, 2400, now);
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const m = await loadAppointmentMessages(T, id, now);
    expect(m.ok && m.data.confirm.deposit).toMatchObject({ cents: 2400, online: false });
    expect(m.ok && m.data.request).toBeNull();
    expect(await (await core()).requestDepositNow(T, id, 2400, now)).toMatchObject({
      ok: false,
      code: "DEPOSIT_ALREADY_REQUESTED",
    });
  });

  it("sem chave Pix e sem Mercado Pago: PAY_NO_WAY e nada gravado", async () => {
    await admin`update tenants set pix_key = null where id = ${T}`;
    const id = await appt();
    expect(await (await core()).requestDepositNow(T, id, 2400, now)).toMatchObject({ ok: false, code: "PAY_NO_WAY" });
    expect((await requested(id)).deposit_requested_cents).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("WhatsApp fora: devolve o erro e desfaz o pedido (pode tentar de novo)", async () => {
    const id = await appt();
    failWith.offline = true;
    const r = await (await core()).requestDepositNow(T, id, 2400, now);
    expect(r.ok).toBe(false);
    const row = await requested(id);
    expect(row.deposit_requested_cents).toBeNull();
    expect(row.deposit_link_sent_at).toBeNull();
  });

  it("valor fora da faixa ou horário fechado (cancelado, passado) não grava", async () => {
    const id = await appt();
    const m = await core();
    expect(await m.requestDepositNow(T, id, 0, now)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await m.requestDepositNow(T, id, 8001, now)).toMatchObject({ ok: false, code: "VALIDATION" });
    const cancelled = await appt(50, "cancelled");
    expect(await m.requestDepositNow(T, cancelled, 2400, now)).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
    const past = await appt(-3);
    expect(await m.requestDepositNow(T, past, 2400, now)).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
    expect(sent).toHaveLength(0);
  });

  it("pela ação da folha (which = deposit), com validação do valor", async () => {
    const id = await appt();
    const a = await import("@/features/messaging/actions");
    expect(await a.sendAppointmentMessageAction(id, "deposit")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await a.sendAppointmentMessageAction(id, "deposit", 2400)).toEqual({ ok: true, data: undefined });
    expect((await requested(id)).deposit_requested_cents).toBe(2400);
  });

  it("estabelecimento de outro estúdio não pede sinal em horário alheio", async () => {
    const id = await appt();
    const [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    expect(await (await core()).requestDepositNow(other, id, 2400, now)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("folha oferece Pedir sinal com a % do estabelecimento e diz se tem chave Pix", async () => {
    await admin`update tenants set deposit_pct = 50 where id = ${T}`;
    const id = await appt();
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const m = await loadAppointmentMessages(T, id, now);
    expect(m.ok && m.data.request).toEqual({ suggestedCents: 4000, maxCents: 8000, canSend: true });
    expect(m.ok && m.data.pixKey).toBe(true);
    await admin`update tenants set pix_key = null where id = ${T}`;
    const off = await loadAppointmentMessages(T, id, now);
    expect(off.ok && off.data.request).toMatchObject({ canSend: false });
    expect(off.ok && off.data.pixKey).toBe(false);
  });

  it("horário confirmado também oferece Pedir sinal", async () => {
    const id = await appt(50, "confirmed");
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const m = await loadAppointmentMessages(T, id, now);
    expect(m.ok && m.data.request).toEqual({ suggestedCents: 2400, maxCents: 8000, canSend: true });
  });

  describe("horário já confirmado", () => {
    const status = async (id: string) =>
      (await admin`select status, reminder_sent_at from appointments where id = ${id}`)[0];

    it("manda só o sinal: segue confirmado, sem pedir confirmação nem falar em reserva", async () => {
      const id = await appt(50, "confirmed");
      expect(await (await core()).requestDepositNow(T, id, 2400, now)).toEqual({ ok: true, data: undefined });
      expect((await requested(id)).deposit_requested_cents).toBe(2400);
      const row = await status(id);
      expect(row.status).toBe("confirmed");
      expect(row.reminder_sent_at).toBeNull();
      expect(sent[0]).toContain("Pix: ana@pix.com");
      expect(sent[0]).toContain("continua confirmado");
      expect(sent.join("\n")).not.toMatch(/fica confirmado|Confirmado · 2|reservado|liberado|Pode me confirmar/i);
    });

    it("pela ação da folha (which = deposit)", async () => {
      const id = await appt(50, "confirmed");
      const a = await import("@/features/messaging/actions");
      expect(await a.sendAppointmentMessageAction(id, "deposit", 2400)).toEqual({ ok: true, data: undefined });
      expect((await status(id)).status).toBe("confirmed");
    });

    it("Cobrar sinal: a folha oferece e reenvia o sinal sem virar pedido de confirmação", async () => {
      const id = await appt(50, "confirmed");
      await (await core()).requestDepositNow(T, id, 2400, now);
      sent.length = 0;
      const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
      const m = await loadAppointmentMessages(T, id, now);
      expect(m.ok && m.data.confirm.deposit).toMatchObject({ cents: 2400 });
      expect(m.ok && m.data.confirm.preview).toContain("está confirmado");
      expect(m.ok && m.data.confirm.preview).not.toMatch(/liberado|reservado/);
      const a = await import("@/features/messaging/actions");
      expect(await a.sendAppointmentMessageAction(id, "confirm")).toEqual({ ok: true, data: undefined });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("Falta só o sinal");
      expect(sent[0]).toContain("Pix: ana@pix.com");
      expect(sent[0]).not.toMatch(/Confirmado · 2|reservado|liberado|Pode me confirmar|Se precisar remarcar ou cancelar/i);
      expect((await status(id)).status).toBe("confirmed");
    });

    it("confirmado sem sinal pedido segue com o lembrete de sempre (nada de Cobrar sinal)", async () => {
      const id = await appt(50, "confirmed");
      const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
      const m = await loadAppointmentMessages(T, id, now);
      expect(m.ok && m.data.confirm.deposit).toBeNull();
    });

    it("a reserva do link público que vence NÃO cancela horário confirmado com sinal pedido depois", async () => {
      const id = await appt(50, "confirmed");
      await (await core()).requestDepositNow(T, id, 2400, now);
      await admin`update appointments set public_hold_until = ${new Date(now.getTime() - 3_600_000).toISOString()} where id = ${id}`;
      const { releaseExpiredHolds } = await import("@/features/public-booking/holds");
      expect(await releaseExpiredHolds(now, null)).toEqual({ released: 0 });
      expect((await status(id)).status).toBe("confirmed");
    });

    it("link agendado que vence depois de a dona confirmar o horário continua não saindo (não muda)", async () => {
      const id = await appt(50, "confirmed");
      await admin`update appointments set deposit_requested_cents = 2400, deposit_link_at = ${new Date(now.getTime() - 60_000).toISOString()} where id = ${id}`;
      const { sendDueDepositLinks } = await import("@/features/payments/scheduled-link");
      expect(await sendDueDepositLinks(T, now)).toMatchObject({ sent: 0, skipped: 1 });
      expect(sent).toHaveLength(0);
    });
  });
});
