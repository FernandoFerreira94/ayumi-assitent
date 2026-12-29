// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

const sent = vi.hoisted(() => [] as string[]);
const seq = vi.hoisted(() => ({ n: 0, failNext: false, noBalanceNext: false }));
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
      if (seq.noBalanceNext) {
        seq.noBalanceNext = false;
        const { MessagingQuotaError } = await import("@/features/messaging/port");
        throw new MessagingQuotaError("no_balance");
      }
      sent.push(text);
      return { id: `bk${++seq.n}` };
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
// Fora do silêncio da noite, para o lembrete poder sair no teste
vi.mock("@/features/reminders/quiet", () => ({ isQuietHour: () => false, QUIET_FROM_HOUR: 21, QUIET_UNTIL_HOUR: 6, nextSendable: (t: Date) => t }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("confirmação do agendamento x 1º aviso (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio B', 'studio-b') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia','+5511987655555') returning id`;
  });
  afterAll(async () => admin.end());

  const appt = async (h: number) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(h)},${at(h + 1)},10000,'pending_confirmation') returning id`
    )[0].id as string;

  it("agendou dentro da janela do 1º aviso: o agendamento pede a confirmação, vale como 1º aviso e o lembrete não sai em seguida", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const { sendReminders } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    const id = await appt(2);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent[0]).toContain("Se precisar remarcar ou cancelar");
    const [row] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(row.reminder_sent_at).not.toBeNull();
    expect((await admin`select kind from messages where appointment_id = ${id}`)[0].kind).toBe("reminder");
    const port = fakePort({ sendText: async (_: string, t: string) => (sent.push(t), { id: "r1" }) });
    expect(await withTenant(T, (tx) => sendReminders(tx, port, new Date(now.getTime() + 5 * 60_000)))).toMatchObject({
      sent: 0,
    });
    expect(sent).toHaveLength(1);
  });

  it("mensagem ao agendar desligada: nada sai ao agendar e o 1º aviso sai depois, sem a frase do SAIR", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const { sendReminders } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    await admin`delete from messages where client_id = ${C}`;
    await admin`update tenants set booking_notice = false where id = ${T}`;
    const id = await appt(5);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("skipped");
    expect(sent).toHaveLength(0);
    const port = fakePort({ sendText: async (_: string, t: string) => (sent.push(t), { id: "r-off" }) });
    expect(await withTenant(T, (tx) => sendReminders(tx, port, now))).toMatchObject({ sent: 1 });
    expect(sent[0]).toContain("Se precisar remarcar ou cancelar");
    expect(sent[0]).not.toContain("SAIR");
    await admin`update tenants set booking_notice = true where id = ${T}`;
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
  });

  it("mensagem ao agendar desligada, mas com sinal pendente: sai como antes, com o valor do sinal", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    await admin`update tenants set booking_notice = false where id = ${T}`;
    const id = await appt(72);
    await admin`update appointments set deposit_requested_cents = 3000 where id = ${id}`;
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent[0]).toContain("falta só o sinal de");
    await admin`update tenants set booking_notice = true where id = ${T}`;
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
  });

  it("agendou para daqui a dias: confirmação sem opções; o 1º aviso sai no tempo dele", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const id = await appt(72);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent[0]).not.toContain("Se precisar remarcar ou cancelar");
    expect((await admin`select reminder_sent_at from appointments where id = ${id}`)[0].reminder_sent_at).toBeNull();
    expect((await admin`select kind from messages where appointment_id = ${id}`)[0].kind).toBe("auto_reply");
  });

  it("horário que já passou (atendimento lançado depois) não manda mensagem", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const id = await appt(-3);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("skipped");
    expect(sent).toHaveLength(0);
  });

  it("1º aviso de quem já confirmou só lembra, sem pedir confirmação", async () => {
    const { sendReminders } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    const id = await appt(20);
    await admin`update appointments set status = 'confirmed' where id = ${id}`;
    const texts: string[] = [];
    const port = fakePort({ sendText: async (_: string, t: string) => (texts.push(t), { id: "c1" }) });
    expect(await withTenant(T, (tx) => sendReminders(tx, port, now))).toMatchObject({ sent: 1 });
    expect(texts[0]).not.toMatch(/carinho/i);
    expect(texts[0]).not.toContain("Se precisar remarcar ou cancelar");
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
  });

  it("sinal pendente: sem pedir confirmação mesmo na janela, e o Pix copia e cola vai numa 2ª mensagem", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    await admin`update tenants set pix_key = 'salao@pix.com', address_city = 'São José dos Campos' where id = ${T}`;
    const id = await appt(3);
    await admin`update appointments set deposit_requested_cents = 3000 where id = ${id}`;
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatch(/^Oi! Reservei seu horário de Gel/);
    expect(sent[0]).toContain("O Pix copia e cola vai na próxima mensagem.");
    expect(sent[0]).not.toContain("Se precisar remarcar ou cancelar");
    expect(sent[1]).toMatch(/^000201.*540530\.00.*6304[0-9A-F]{4}$/);
    expect((await admin`select reminder_sent_at from appointments where id = ${id}`)[0].reminder_sent_at).toBeNull();
    expect(await admin`select body from messages where appointment_id = ${id}`).toHaveLength(2);
    await admin`update tenants set pix_key = null where id = ${T}`;
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
  });

  it("nenhuma mensagem automática fala do SAIR (decisão 03/12)", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const [{ id: C2 }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Nova','+5511987650000') returning id`;
    const mk = async (h: number) =>
      (
        await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
        values (${T},${C2},${S},${at(h)},${at(h + 1)},10000,'pending_confirmation') returning id`
      )[0].id as string;
    sent.length = 0;
    expect(await sendBookingMessage(T, await mk(100), now)).toBe("sent");
    expect(await sendBookingMessage(T, await mk(120), now)).toBe("sent");
    expect(sent[0]).not.toContain("SAIR");
    expect(sent[1]).not.toContain("SAIR");
  });

  it("falha por instabilidade: o worker tenta de novo em 5 min; recusado não repete", async () => {
    const { sendBookingMessage, sendDueBookingRetries } = await import("@/features/messaging/booking-send");
    const id = await appt(80);
    seq.failNext = true;
    expect(await sendBookingMessage(T, id, now)).toBe("failed");
    const [{ booking_retry_at }] = await admin`select booking_retry_at from appointments where id = ${id}`;
    expect(booking_retry_at).not.toBeNull();
    sent.length = 0;
    // Antes da hora nada; depois, sai uma vez e limpa
    expect(await sendDueBookingRetries(T, now)).toEqual({ sent: 0, failed: 0 });
    const later = new Date(now.getTime() + 6 * 60_000);
    expect(await sendDueBookingRetries(T, later)).toEqual({ sent: 1, failed: 0 });
    expect(await sendDueBookingRetries(T, later)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    expect((await admin`select booking_retry_at from appointments where id = ${id}`)[0].booking_retry_at).toBeNull();
  });

  it("WhatsApp desconectado: tenta de novo, envia uma vez ao reconectar e desiste depois de 1 h", async () => {
    const { sendBookingMessage, sendDueBookingRetries } = await import("@/features/messaging/booking-send");
    const id = await appt(85);
    const retryAt = async () => (await admin`select booking_retry_at from appointments where id = ${id}`)[0].booking_retry_at;
    await admin`update tenants set whatsapp_instance = null where id = ${T}`;
    expect(await sendBookingMessage(T, id, now)).toBe("skipped");
    expect(await retryAt()).not.toBeNull();
    await admin`update tenants set whatsapp_instance = 'studio-b' where id = ${T}`;
    sent.length = 0;
    expect((await sendDueBookingRetries(T, new Date(now.getTime() + 6 * 60_000))).sent).toBe(1);
    expect(sent).toHaveLength(1);

    const old = await appt(86);
    await admin`update tenants set whatsapp_instance = null where id = ${T}`;
    await sendBookingMessage(T, old, new Date(now.getTime() + 2 * 3_600_000));
    expect((await admin`select booking_retry_at from appointments where id = ${old}`)[0].booking_retry_at).toBeNull();
    await admin`update tenants set whatsapp_instance = 'studio-b' where id = ${T}`;
  });

  it("sem saldo de mensagens: o agendamento tenta de novo e o lembrete volta para a fila", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const { sendReminders } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    const { MessagingQuotaError } = await import("@/features/messaging/port");
    const id = await appt(90);
    seq.noBalanceNext = true;
    expect(await sendBookingMessage(T, id, now)).toBe("failed");
    const [{ booking_retry_at }] = await admin`select booking_retry_at from appointments where id = ${id}`;
    expect(booking_retry_at).not.toBeNull();

    const due = await appt(10);
    const noBalance = fakePort({
      sendText: async (): Promise<{ id: string }> => {
        throw new MessagingQuotaError("no_balance");
      },
    });
    await withTenant(T, (tx) => sendReminders(tx, noBalance, now));
    expect((await admin`select reminder_sent_at from appointments where id = ${due}`)[0].reminder_sent_at).toBeNull();
    await admin`update appointments set status = 'cancelled', booking_retry_at = null where id in (${id}, ${due})`;
  });

  it("cancelar, faltar ou concluir apaga a resposta guardada da noite (não sai às 6h com data velha)", async () => {
    const { setStatus } = await import("@/features/appointments/core");
    const { withTenant } = await import("@/db/client");
    const id = await appt(30);
    await admin`update appointments set pending_reply = 'Oba, confirmado' where id = ${id}`;
    expect(await withTenant(T, (tx) => setStatus(tx, id, "cancelled", now))).toMatchObject({ ok: true });
    expect((await admin`select pending_reply from appointments where id = ${id}`)[0].pending_reply).toBeNull();
  });
  it("1º aviso só até 2 h antes: em cima da hora (ex.: WhatsApp reconectado) não pede confirmação", async () => {
    const { claimDue } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    await admin`delete from appointments where tenant_id = ${T}`;
    const near = await appt(1.5);
    const ok = await appt(3);
    const ids = (await withTenant(T, (tx) => claimDue(tx, now))).map((r) => r.id);
    expect(ids).toContain(ok);
    expect(ids).not.toContain(near);
    expect((await admin`select reminder_sent_at from appointments where id = ${near}`)[0].reminder_sent_at).toBeNull();
  });
  it("evento da agenda virou agendamento e a dona escolheu não avisar: nada sai agora e o 1º aviso sai depois", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const { sendReminders } = await import("@/features/reminders/core");
    const { withTenant } = await import("@/db/client");
    const id = await appt(6);
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now, { onlyDeposit: true })).toBe("skipped");
    expect(sent).toHaveLength(0);
    const port = fakePort({ sendText: async (_: string, t: string) => (sent.push(t), { id: "r-quiet" }) });
    await withTenant(T, (tx) => sendReminders(tx, port, now));
    expect(sent.some((t) => t.includes("Se precisar remarcar ou cancelar"))).toBe(true);
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
  });

  it("não avisar com sinal pedido: o pedido de sinal sai mesmo assim (senão a cliente não tem como pagar)", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const id = await appt(72);
    await admin`update appointments set deposit_requested_cents = 3000 where id = ${id}`;
    sent.length = 0;
    expect(await sendBookingMessage(T, id, now, { onlyDeposit: true })).toBe("sent");
    expect(sent[0]).toContain("falta só o sinal de");
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
  });

  // Todo aviso do arquivo passou pela porta com as variáveis completas do modelo (a porta falsa confere TEMPLATE_VARS)
  it("avisos do salão saem como sendNotice, com o tipo e as variáveis do modelo", async () => {
    const { TEMPLATE_VARS } = await import("@/features/messaging/notice");
    expect(notices.length).toBeGreaterThan(0);
    for (const n of notices) expect(Object.keys(n.vars)).toEqual([...TEMPLATE_VARS[n.kind as keyof typeof TEMPLATE_VARS]]);
    const kinds = new Set(notices.map((n) => n.kind));
    for (const k of ["agendamento_confirmado"]) expect(kinds).toContain(k);
  });
});
