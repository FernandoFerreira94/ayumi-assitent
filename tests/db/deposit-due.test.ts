// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

const sent = vi.hoisted(() => [] as string[]);
const fail = vi.hoisted(() => ({ next: false }));
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (_to: string, text: string) => {
      if (fail.next) {
        fail.next = false;
        const { MessagingTransientError } = await import("@/features/messaging/port");
        throw new MessagingTransientError("503");
      }
      sent.push(text.replace(/\u00a0/g, " "));
      return { id: `dd${sent.length}` };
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

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T15:00:00Z"); // 12h em Brasília (fora do silêncio)
const at = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

d("sinal pendente no lugar do lembrete (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/reminders/core");
  let nudge: typeof import("@/features/reminders/nudge");
  let am: typeof import("@/features/messaging/appointment-messages");
  const port = fakePort({
    sendText: async (_to: string, text: string) => {
      if (fail.next) {
        fail.next = false;
        const { MessagingTransientError } = await import("@/features/messaging/port");
        throw new MessagingTransientError("503");
      }
      sent.push(text.replace(/\u00a0/g, " "));
      return { id: `w${sent.length}` };
    },
  });

  /** Horário com sinal de R$ 30 pedido; `paid` = quanto já entrou no extrato. */
  const appt = async (h: number, opts: { paid?: number; status?: string; reminder?: string | null } = {}) => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents,reminder_sent_at,created_at)
      values (${T},${C},${S},${at(h)},${at(h + 1)},10000,${opts.status ?? "pending_confirmation"}::appointment_status,3000,${opts.reminder ?? null},${at(-48)}) returning id`;
    if (opts.paid)
      await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method)
        values (${T},${C},${id},'payment',${opts.paid},'pix')`;
    return id as string;
  };

  beforeAll(async () => {
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/reminders/core");
    nudge = await import("@/features/reminders/nudge");
    am = await import("@/features/messaging/appointment-messages");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    fail.next = false;
    delete process.env.MP_ENABLED;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance, pix_key, second_reminder_hours) values ('Estúdio S', 'studio-s', 'salao@pix.com', 3) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511987650009') returning id`;
  });
  afterAll(async () => admin.end());

  const first = () => withTenant(T, (tx) => core.sendReminders(tx, port, now));
  const second = (when = now) => withTenant(T, (tx) => nudge.sendNudges(tx, port, when));

  it("1º aviso com sinal pendente vira o aviso do sinal (Pix), nunca o lembrete normal", async () => {
    const id = await appt(20);
    expect((await first()).sent).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("está reservado, mas ainda não foi confirmado: falta o sinal de R$ 30,00");
    expect(sent[0]).toContain("Pix: salao@pix.com");
    expect(sent[0]).not.toMatch(/Passando para lembrar|Se precisar remarcar/);
    const [r] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(r.reminder_sent_at).not.toBeNull();
    const msgs = await admin`select kind, body from messages where appointment_id = ${id}`;
    expect(msgs.map((m) => ({ kind: m.kind, body: m.body.replace(/\u00a0/g, " ") }))).toEqual([
      { kind: "reminder", body: sent[0] },
    ]);
  });

  it("sinal já pago (ou horário confirmado): volta ao lembrete normal", async () => {
    await appt(20, { paid: 3000 });
    await appt(21, { status: "confirmed" });
    await first();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("Passando para lembrar");
    expect(sent[0]).toContain("Se precisar remarcar ou cancelar");
    expect(sent[1]).toContain("Passando para lembrar");
    expect(sent.join()).not.toContain("falta o sinal");
  });

  it("falta só parte do sinal: cobra o que falta", async () => {
    await appt(20, { paid: 1000 });
    await first();
    expect(sent[0]).toContain("falta o sinal de R$ 20,00");
  });

  it("Mercado Pago: abre a cobrança e manda o link; falha no envio desfaz o link e devolve o aviso para a fila", async () => {
    process.env.MP_ENABLED = "true";
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    const id = await appt(20);
    fail.next = true;
    await first();
    expect(sent).toHaveLength(0);
    expect(await admin`select id from payments_online where appointment_id = ${id}`).toHaveLength(0);
    const [r] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(r.reminder_sent_at).toBeNull();

    await first();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/Pague por Pix ou cartão: https:\/\/app\.teste\/p\/[\w-]{20,}\n/);
    const charges = await admin`select status, amount_cents from payments_online where appointment_id = ${id}`;
    expect(charges).toEqual([{ status: "open", amount_cents: 3000 }]);
  });

  it("desligado na Central: quem tem sinal pendente não recebe nada", async () => {
    await admin`update tenants set deposit_due_notice = false where id = ${T}`;
    await appt(20);
    await first();
    expect(sent).toHaveLength(0);
  });

  it("2º aviso com sinal pendente também cobra, mas não logo depois do aviso de link vencido", async () => {
    const id = await appt(2.5, { reminder: at(-20) });
    await admin`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,status,link_token_hash,expires_at,warned_at)
      values (${T},${id},${C},3000,'expired','h1',${at(-1)},${at(-1)})`;
    await second();
    expect(sent).toHaveLength(0);

    const id2 = await appt(1.2, { reminder: at(-20) });
    await second();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("falta o sinal de R$ 30,00");
    expect(sent[0]).not.toContain("Se precisar remarcar ou cancelar");
    const [r] = await admin`select nudge_sent_at from appointments where id = ${id2}`;
    expect(r.nudge_sent_at).not.toBeNull();
  });

  // Produção 04/12: a cliente mandou o comprovante e logo depois recebeu "Sinal pendente" pedindo de novo
  it("comprovante esperando a profissional: vai o lembrete normal, sem cobrar (1º e 2º)", async () => {
    const id = await appt(20);
    await admin`insert into deposit_proofs (tenant_id,client_id,appointment_id,status,reason,created_at)
      values (${T},${C},${id},'unreadable','payee',${at(-1)})`;
    await first();
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("falta o sinal");
    expect(sent[0]).not.toContain("salao@pix.com");

    const id2 = await appt(1.2, { reminder: at(-20) });
    await admin`insert into deposit_proofs (tenant_id,client_id,appointment_id,status,amount_cents,created_at)
      values (${T},${C},${id2},'short',100,${at(-1)})`;
    await second();
    expect(sent).toHaveLength(2);
    expect(sent[1]).not.toContain("falta o sinal");
  });

  it("não seguram a cobrança: comprovante decidido, foto que não é comprovante, Mercado Pago ou de mais de 24 h", async () => {
    const proof = async (id: string, extra: { status?: string; reason: string; created: string; resolved?: string }) =>
      admin`insert into deposit_proofs (tenant_id,client_id,appointment_id,status,reason,created_at,resolved_at)
        values (${T},${C},${id},${extra.status ?? "unreadable"},${extra.reason},${extra.created},${extra.resolved ?? null})`;
    await proof(await appt(20), { status: "dismissed", reason: "payee", created: at(-1), resolved: at(0) });
    await proof(await appt(21), { reason: "not_receipt", created: at(-1) });
    await proof(await appt(22), { reason: "mp_mode", created: at(-1) });
    await proof(await appt(23), { reason: "payee", created: at(-25) });
    await first();
    expect(sent).toHaveLength(4);
    for (const text of sent) expect(text).toContain("falta o sinal de R$ 30,00");
  });

  it("botão do cartão vira 'Cobrar sinal' e manda o aviso do sinal (vale como 1º aviso)", async () => {
    const id = await appt(30);
    const view = await am.loadAppointmentMessages(T, id, now);
    expect(view.ok && view.data.confirm.deposit).toEqual({ cents: 3000, online: false });
    expect(view.ok && view.data.confirm.preview.replace(/\u00a0/g, " ")).toContain("falta o sinal de R$ 30,00");
    expect(await am.sendConfirmRequestNow(T, id, now)).toEqual({ ok: true, data: undefined });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("ainda não foi confirmado");
    expect(sent[0]).not.toContain("Passando para lembrar");
    const [r] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(r.reminder_sent_at).not.toBeNull();
    // O worker não cobra de novo no 1º aviso
    await first();
    expect(sent).toHaveLength(1);
  });

  it("Cobrar sinal com Mercado Pago: prévia sem link de verdade, envio com link novo; falha não troca o link", async () => {
    process.env.MP_ENABLED = "true";
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    const id = await appt(30);
    const view = await am.loadAppointmentMessages(T, id, now);
    expect(view.ok && view.data.confirm.deposit).toEqual({ cents: 3000, online: true });
    expect(view.ok && view.data.confirm.preview).toContain("(link do pagamento)");
    fail.next = true;
    const r1 = await am.sendConfirmRequestNow(T, id, now);
    expect(r1.ok).toBe(false);
    expect(await admin`select id from payments_online where appointment_id = ${id}`).toHaveLength(0);
    const [a] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(a.reminder_sent_at).toBeNull();
    expect((await am.sendConfirmRequestNow(T, id, now)).ok).toBe(true);
    expect(sent[0]).toMatch(/https:\/\/app\.teste\/p\/[\w-]{20,}/);
  });

  it("1º aviso não sai enquanto o link do sinal está agendado (nem lembrete nem sinal pendente)", async () => {
    const id = await appt(20);
    await admin`update appointments set deposit_link_at = ${at(5)} where id = ${id}`;
    await first();
    expect(sent).toHaveLength(0);
    const [r] = await admin`select reminder_sent_at from appointments where id = ${id}`;
    expect(r.reminder_sent_at).toBeNull();
    // Depois que o link sai (agendamento limpo), o aviso volta a valer
    await admin`update appointments set deposit_link_at = null where id = ${id}`;
    await first();
    expect(sent).toHaveLength(1);
  });

  it("Sinal pendente não sai nas 12 h depois do link e sai depois", async () => {
    const id = await appt(2.5, { reminder: at(-20) });
    await admin`update appointments set deposit_link_sent_at = ${at(-1)} where id = ${id}`;
    await second();
    expect(sent).toHaveLength(0);

    const id2 = await appt(1.2, { reminder: at(-20) });
    await admin`update appointments set deposit_link_sent_at = ${at(-13)} where id = ${id2}`;
    await second();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("falta o sinal de R$ 30,00");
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
