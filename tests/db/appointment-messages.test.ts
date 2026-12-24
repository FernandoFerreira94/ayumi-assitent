// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

const sent = vi.hoisted(() => [] as string[]);
const seq = vi.hoisted(() => ({ n: 0, failNext: false }));
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (_to: string, text: string) => {
      if (seq.failNext) {
        seq.failNext = false;
        const { MessagingTransientError } = await import("@/features/messaging/port");
        throw new MessagingTransientError("503");
      }
      sent.push(text);
      return { id: `mm${++seq.n}` };
    },
  };
    return {
      ...p,
      sendNotice: async (to: string, n: NoticeLike) => {
        (await import("@/features/messaging/notice")).assertNoticeVars(n);
        notices.push(n);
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

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("mensagens ao cliente pelo cartão do agendamento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, Out: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio M', 'studio-m') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511987650001') returning id`;
    [{ id: Out }] =
      await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${T},'Bia','+5511987650002',now()) returning id`;
  });
  afterAll(async () => admin.end());

  const appt = async (h: number, client = C, status = "pending_confirmation") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${client},${S},${at(h)},${at(h + 1)},8000,${status}) returning id`
    )[0].id as string;

  it("agendamento automático que saiu grava booking_sent_at", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const id = await appt(72);
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    const [r] = await admin`select booking_sent_at from appointments where id = ${id}`;
    expect(r.booking_sent_at).not.toBeNull();
  });

  it("Enviar agora sai mesmo com a mensagem de agendamento desligada na Central", async () => {
    const { sendBookingMessage, sendBookingNow } = await import("@/features/messaging/booking-send");
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    await admin`update tenants set booking_notice = false where id = ${T}`;
    const id = await appt(74);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("skipped");
    const before = await loadAppointmentMessages(T, id, now);
    expect(before.ok && before.data.booking.sentLabel).toBe(null);
    expect(before.ok && before.data.confirm.autoLabel).toBeTruthy();
    expect(await sendBookingNow(T, id, now)).toEqual({ ok: true, data: undefined });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Escova");
    const after = await loadAppointmentMessages(T, id, now);
    expect(after.ok && after.data.booking.sentLabel).toMatch(/^hoje às /);
    await admin`update tenants set booking_notice = true where id = ${T}`;
  });

  it("cliente com SAIR não recebe (o motivo volta para a tela); horário que já passou recebe, pois foi pedido", async () => {
    const { sendBookingNow } = await import("@/features/messaging/booking-send");
    const { sendConfirmRequestNow } = await import("@/features/messaging/appointment-messages");
    const out = await appt(76, Out);
    const past = await appt(-2);
    const closed = await appt(78, C, "cancelled");
    sent.length = 0;
    expect(await sendBookingNow(T, out, now)).toMatchObject({ ok: false, code: "CLIENT_OPTED_OUT" });
    expect(await sendConfirmRequestNow(T, out, now)).toMatchObject({ ok: false, code: "CLIENT_OPTED_OUT" });
    expect(await sendBookingNow(T, closed, now)).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
    expect(await sendConfirmRequestNow(T, closed, now)).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
    expect(sent).toHaveLength(0);
    // Manual em horário passado: abre a folha com o texto e envia
    const { loadAppointmentMessages } = await import("@/features/messaging/appointment-messages");
    const sheet = await loadAppointmentMessages(T, past, now);
    expect(sheet.ok && sheet.data.confirm.preview).toBeTruthy();
    expect(await sendBookingNow(T, past, now)).toEqual({ ok: true, data: undefined });
    expect(await sendConfirmRequestNow(T, past, now)).toEqual({ ok: true, data: undefined });
    expect(sent).toHaveLength(2);
  });

  it("Pedir confirmação vale como 1º aviso: pergunta, lembrete na conversa e o worker não manda de novo", async () => {
    const { sendConfirmRequestNow } = await import("@/features/messaging/appointment-messages");
    const { sendReminders } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    const id = await appt(20);
    sent.length = 0;
    expect(await sendConfirmRequestNow(T, id, now)).toEqual({ ok: true, data: undefined });
    expect(sent[0]).toContain("Se precisar remarcar ou cancelar");
    const [r] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(r.reminder_sent_at).not.toBeNull();
    const msgs = await admin`select kind from messages where appointment_id = ${id}`;
    expect(msgs.map((m) => m.kind)).toEqual(["reminder"]);
    const port = fakePort({ sendText: async (_: string, t: string) => (sent.push(t), { id: "w1" }) });
    await withTenant(T, (tx) => sendReminders(tx, port, now));
    expect(sent.filter((t) => t.includes("Escova") && t.includes("Se precisar remarcar ou cancelar"))).toHaveLength(1);
  });

  it("quem já confirmou recebe só o lembrete, sem pedir confirmação", async () => {
    const { sendConfirmRequestNow } = await import("@/features/messaging/appointment-messages");
    const id = await appt(30, C, "confirmed");
    sent.length = 0;
    expect((await sendConfirmRequestNow(T, id, now)).ok).toBe(true);
    expect(sent[0]).not.toContain("Se precisar remarcar ou cancelar");
  });

  it("falha do WhatsApp no pedido de confirmação devolve o horário para o worker", async () => {
    const { sendConfirmRequestNow } = await import("@/features/messaging/appointment-messages");
    const id = await appt(40);
    seq.failNext = true;
    expect(await sendConfirmRequestNow(T, id, now)).toMatchObject({ ok: false, code: "WHATSAPP_UNAVAILABLE" });
    const [r] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(r.reminder_sent_at).toBeNull();
  });

  it("sem WhatsApp do estabelecimento: WHATSAPP_OFFLINE", async () => {
    const { sendBookingNow } = await import("@/features/messaging/booking-send");
    const { sendConfirmRequestNow } = await import("@/features/messaging/appointment-messages");
    const id = await appt(50);
    await admin`update tenants set whatsapp_instance = null where id = ${T}`;
    expect(await sendBookingNow(T, id, now)).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
    expect(await sendConfirmRequestNow(T, id, now)).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
    await admin`update tenants set whatsapp_instance = 'studio-m' where id = ${T}`;
  });

  // Todo aviso do arquivo passou pela porta com as variáveis completas do modelo (a porta falsa confere TEMPLATE_VARS)
  it("avisos do salão saem como sendNotice, com o tipo e as variáveis do modelo", async () => {
    const { TEMPLATE_VARS } = await import("@/features/messaging/notice");
    expect(notices.length).toBeGreaterThan(0);
    for (const n of notices) expect(Object.keys(n.vars)).toEqual([...TEMPLATE_VARS[n.kind as keyof typeof TEMPLATE_VARS]]);
    const kinds = new Set(notices.map((n) => n.kind));
    for (const k of ["lembrete"]) expect(kinds).toContain(k);
  });
});
