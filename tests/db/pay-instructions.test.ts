// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const seq = vi.hoisted(() => ({ n: 0, calls: 0, failCall: 0, mode: "ok" as "ok" | "offline" }));
const pushes = vi.hoisted(() => [] as { title: string; body: string; tag?: string }[]);

type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (_to: string, text: string) => {
      seq.calls++;
      const port = await import("@/features/messaging/port");
      if (seq.mode === "offline") throw new port.MessagingOfflineError("off");
      if (seq.failCall && seq.calls === seq.failCall) throw new port.MessagingTransientError("503");
      sent.push(text);
      return { id: `pi${++seq.n}` };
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
vi.mock("@/features/push/core", () => ({
  sendToAll: async (_tx: unknown, _port: unknown, p: { title: string; body: string; tag?: string }) => {
    pushes.push(p);
    return { sent: 1, removed: 0, failed: 0 };
  },
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const pushPort = { send: async () => {} };

d("instruções de pagamento automáticas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();
  const later = (min: number) => new Date(now.getTime() + min * 60_000);

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, address_city) values ('Estúdio P', 'studio-p', 'São José dos Campos') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Maria Souza','+5511987654321') returning id`;
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    sent.length = 0;
    pushes.length = 0;
    seq.calls = 0;
    seq.failCall = 0;
    seq.mode = "ok";
    await admin`update tenants set pix_key = null where id = ${T}`;
    // A rodada só olha reservas abertas: cada teste começa sem as dos anteriores
    await admin`update appointments set status = 'cancelled' where tenant_id = ${T}`;
  });

  /** Reserva com sinal de R$ 30 pendente, `h` horas à frente. */
  const reserved = async (h: number) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents)
      values (${T},${C},${S},${at(h)},${at(h + 1)},10000,'pending_confirmation',3000) returning id`
    )[0].id as string;
  const state = async (id: string) =>
    (
      await admin`select pay_instructions_state s, pay_instructions_tries t, pay_instructions_notified_at n, pay_instructions_retry_at r from appointments where id = ${id}`
    )[0];

  it("A: sem Pix nem Mercado Pago a reserva sai sem a promessa e fica marcada como 'nopay'", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    const id = await reserved(72);
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("falta só o sinal de");
    expect(sent[0]).not.toContain("Já te passo");
    expect((await state(id)).s).toBe("nopay");
  });

  it("D: o Pix copia e cola que falha fica marcado como 'code' com nova tentativa", async () => {
    const { sendBookingMessage } = await import("@/features/messaging/booking-send");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    seq.failCall = 2; // a 2ª mensagem (o código) falha
    expect(await sendBookingMessage(T, id, now)).toBe("sent");
    expect(sent).toHaveLength(1);
    const s = await state(id);
    expect(s.s).toBe("code");
    expect(s.r).not.toBeNull();
  });

  it("B: sem forma de pagar a rodada avisa a responsável uma única vez e não manda nada à cliente", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'nopay' where id = ${id}`;
    expect(await sendDuePayInstructions(T, now, pushPort)).toEqual({ sent: 0, failed: 0 });
    expect(await sendDuePayInstructions(T, later(10), pushPort)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(0);
    expect(pushes).toHaveLength(1);
    expect(pushes[0].title).toContain("Cadastre");
    const s = await state(id);
    expect(s.s).toBe("nopay");
    expect(s.n).not.toBeNull();
  });

  it("C: cadastrou a chave Pix: a rodada manda como pagar (e o código) sozinha e limpa o estado", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'nopay' where id = ${id}`;
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    expect(await sendDuePayInstructions(T, now, null)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("Pix: salao@pix.com");
    expect(sent[1]).toMatch(/^000201/);
    expect((await state(id)).s).toBeNull();
  });

  it("E: o código Pix que falhou é reenviado sozinho, sem repetir a mensagem toda", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'code', pay_instructions_retry_at = ${later(5).toISOString()} where id = ${id}`;
    expect(await sendDuePayInstructions(T, now, null)).toEqual({ sent: 0, failed: 0 }); // ainda não é a hora
    expect(await sendDuePayInstructions(T, later(6), null)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^000201/);
    expect((await state(id)).s).toBeNull();
  });

  it("F: mensagem com delivery 'failed' é reenviada; falhando 3 vezes desiste e avisa a responsável", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    await admin`insert into messages (tenant_id,client_id,appointment_id,direction,kind,body,delivery)
      values (${T},${C},${id},'out','auto_reply','x','failed')`;
    const failAll = () => admin`update messages set delivery = 'failed' where appointment_id = ${id}`;
    // A trava de 60 s entre envios do mesmo horário: cada rodada acontece mais de 1 min depois da anterior
    expect((await sendDuePayInstructions(T, now, null)).sent).toBe(1);
    expect((await state(id)).t).toBe(1);
    await failAll();
    expect((await sendDuePayInstructions(T, later(6), null)).sent).toBe(1);
    await failAll();
    expect((await sendDuePayInstructions(T, later(12), null)).sent).toBe(1);
    expect((await state(id)).t).toBe(3);
    await failAll();
    sent.length = 0;
    await sendDuePayInstructions(T, later(18), pushPort);
    expect(sent).toHaveLength(0);
    expect((await state(id)).s).toBe("failed");
    expect(pushes.at(-1)?.body).toContain("3 vezes");
  });

  it("G: WhatsApp desconectado não repete: vira 'failed' e avisa para reconectar", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(72);
    await admin`update appointments set pay_instructions_state = 'resend' where id = ${id}`;
    seq.mode = "offline";
    expect(await sendDuePayInstructions(T, now, pushPort)).toEqual({ sent: 0, failed: 1 });
    expect((await state(id)).s).toBe("failed");
    expect(pushes.at(-1)?.body).toContain("Reconecte");
  });

  it("H: horário a menos de 2 h não recebe tentativa", async () => {
    const { sendDuePayInstructions } = await import("@/features/messaging/pay-instructions");
    await admin`update tenants set pix_key = 'salao@pix.com' where id = ${T}`;
    const id = await reserved(1);
    await admin`update appointments set pay_instructions_state = 'resend' where id = ${id}`;
    expect(await sendDuePayInstructions(T, now, null)).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });

  // Todo aviso do arquivo passou pela porta com as variáveis completas do modelo (a porta falsa confere TEMPLATE_VARS)
  it("avisos do salão saem como sendNotice, com o tipo e as variáveis do modelo", async () => {
    const { TEMPLATE_VARS } = await import("@/features/messaging/notice");
    expect(notices.length).toBeGreaterThan(0);
    for (const n of notices) expect(Object.keys(n.vars)).toEqual([...TEMPLATE_VARS[n.kind as keyof typeof TEMPLATE_VARS]]);
    const kinds = new Set(notices.map((n) => n.kind));
    for (const k of ["cobranca"]) expect(kinds).toContain(k);
  });
});
