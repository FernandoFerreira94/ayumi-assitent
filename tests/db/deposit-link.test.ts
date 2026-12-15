// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
const ids = vi.hoisted(() => ({ n: 0 }));
const failWith = vi.hoisted(() => ({ kind: null as null | "transient" | "offline" | "rejected" }));
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (_to: string, text: string) => {
      if (failWith.kind) {
        const m = await import("@/features/messaging/port");
        if (failWith.kind === "transient") throw new m.MessagingTransientError("503");
        if (failWith.kind === "offline") throw new m.MessagingOfflineError("off");
        throw new m.MessagingRejectedError("no");
      }
      sent.push(text);
      return { id: `dl${++ids.n}` };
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
// Só para forçar uma exceção inesperada no meio do envio
const urlBoom = vi.hoisted(() => ({ on: false }));
vi.mock("@/features/payments/urls", async (orig) => {
  const m = await orig<typeof import("@/features/payments/urls")>();
  return {
    ...m,
    payLinkUrl: (t: string) => {
      if (urlBoom.on) throw new Error("boom");
      return m.payLinkUrl(t);
    },
  };
});
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("agendar com link do pagamento agendado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  let actions: typeof import("@/features/appointments/actions");
  let dates: typeof import("@/lib/dates");

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    actions = await import("@/features/appointments/actions");
    dates = await import("@/lib/dates");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    failWith.kind = null;
    urlBoom.on = false;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance, pix_key) values ('Studio Link','mercadopago','link','chave@pix.com') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r','TEST-pk',false,${new Date(Date.now() + 100 * 86_400_000)})`;
    session.tenantId = T;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  const day = (n: number) => dates.addDays(dates.todayStr(), n);
  const form = (over: Record<string, string>) => {
    const fd = new FormData();
    const base: Record<string, string> = {
      clientId: C,
      serviceIds: S,
      date: day(10),
      time: "14:00",
      paid: "request",
      depositAmount: "30,00",
      ...over,
    };
    for (const [k, v] of Object.entries(base)) fd.set(k, v);
    return fd;
  };
  const row = async () =>
    (await admin`select id, deposit_link_at, deposit_requested_cents from appointments where tenant_id = ${T}`)[0];

  it("agendar com link agendado grava deposit_link_at e não abre cobrança", async () => {
    const r = await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    expect(r.ok).toBe(true);
    const a = await row();
    expect(a.deposit_requested_cents).toBe(3000);
    expect(new Date(a.deposit_link_at).toISOString()).toBe(dates.toInstant(day(3), "09:00").toISOString());
    expect(Number((await admin`select count(*) from payments_online`)[0].count)).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/chega na \p{L}{3}, \d{1,2}\/\d{2}\./u);
    expect(sent[0]).not.toContain("Pix:");
    expect(sent[0]).not.toContain("/p/");
  });

  it("sem link agendado continua mandando o link na hora", async () => {
    const r = await actions.createAppointment(null, form({}));
    expect(r.ok).toBe(true);
    expect((await row()).deposit_link_at).toBeNull();
    expect(Number((await admin`select count(*) from payments_online`)[0].count)).toBe(1);
    expect(sent[0]).toContain("/p/");
  });

  it("mensagem de agendamento desligada na Central: nada sai agora", async () => {
    await admin`update tenants set booking_notice = false where id = ${T}`;
    const r = await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(0);
    expect((await row()).deposit_link_at).not.toBeNull();
  });

  it("data no dia do horário (ou depois) → VALIDATION em depositLinkDate", async () => {
    for (const date of [day(10), day(11)]) {
      expect(
        await actions.createAppointment(null, form({ depositLinkDate: date, depositLinkTime: "09:00" })),
      ).toMatchObject({ ok: false, code: "VALIDATION", field: "depositLinkDate" });
    }
    expect((await admin`select id from appointments`).length).toBe(0);
  });

  it("reenvio com a hora do link já passada manda a cobrança e não deixa o worker mandar de novo", async () => {
    await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    sent.length = 0;
    await admin`update appointments set deposit_link_at = ${new Date(Date.now() - 60_000)} where tenant_id = ${T}`;
    const send = await import("@/features/messaging/booking-send");
    const [{ id }] = await admin`select id from appointments where tenant_id = ${T}`;
    expect(await send.sendBookingNow(T, id)).toMatchObject({ ok: true });
    expect(sent[0]).toContain("/p/");
    const [a] = await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${id}`;
    expect(a.deposit_link_at).toBeNull();
    expect(a.deposit_link_sent_at).not.toBeNull();
  });

  it("reenvio com a hora do link no futuro não mexe no agendamento do link", async () => {
    await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    sent.length = 0;
    const send = await import("@/features/messaging/booking-send");
    const [{ id }] = await admin`select id from appointments where tenant_id = ${T}`;
    expect(await send.sendBookingNow(T, id)).toMatchObject({ ok: true });
    expect(sent[0]).not.toContain("/p/");
    const [a] = await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${id}`;
    expect(a.deposit_link_at).not.toBeNull();
    expect(a.deposit_link_sent_at).toBeNull();
  });

  it("a prévia da Central avisa o dia do link, como a mensagem que sai", async () => {
    await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    const send = await import("@/features/messaging/booking-send");
    const [{ id }] = await admin`select id from appointments where tenant_id = ${T}`;
    const preview = await send.bookingPreview(T, id);
    expect(preview).toMatch(/chega na \p{L}{3}, \d{1,2}\/\d{2}\./u);
    expect(preview).not.toContain("/p/");
  });

  it("sem pedido ao cliente, os campos do link são ignorados", async () => {
    const r = await actions.createAppointment(
      null,
      form({ paid: "deposit", depositLinkDate: day(3), depositLinkTime: "09:00" }),
    );
    expect(r.ok).toBe(true);
    expect((await row()).deposit_link_at).toBeNull();
  });

  describe("worker: link agendado", () => {
    // Agenda com link na qua (day 3, 9h); `at` = um minuto depois da hora marcada
    const schedule = async () => {
      const r = await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
      expect(r.ok).toBe(true);
      sent.length = 0;
      const a = await row();
      return { id: a.id as string, at: new Date(new Date(a.deposit_link_at).getTime() + 60_000) };
    };
    const sched = () => import("@/features/payments/scheduled-link");
    const state = async (id: string) =>
      (await admin`select deposit_link_at, deposit_link_sent_at, status from appointments where id = ${id}`)[0];
    const push = () => {
      const calls: { title: string; tag?: string }[] = [];
      return { calls, port: { send: async (_s: unknown, p: { title: string; tag?: string }) => void calls.push(p) } };
    };
    const clearAppointments = async () => {
      await admin`delete from client_ledger where tenant_id = ${T}`;
      await admin`delete from appointments where tenant_id = ${T}`;
    };

    it("manda na hora certa e uma vez só", async () => {
      const { id, at } = await schedule();
      const m = await sched();
      expect(await m.sendDueDepositLinks(T, new Date(at.getTime() - 5 * 60_000))).toEqual({
        sent: 0,
        failed: 0,
        skipped: 0,
      });
      expect(sent).toHaveLength(0);
      expect(await m.sendDueDepositLinks(T, at)).toEqual({ sent: 1, failed: 0, skipped: 0 });
      expect(await m.sendDueDepositLinks(T, at)).toEqual({ sent: 0, failed: 0, skipped: 0 });
      expect(sent).toHaveLength(1);
      expect(sent[0].replace(/ /g, " ")).toMatch(
        /^Oi! Segue o link para o sinal de R\$ 30,00 do seu horário de Gel .* às 14:00\. Com ele pago, seu horário fica confirmado\.\nhttps:\/\/app\.teste\/p\/[\w-]{20,}$/,
      );
      const s = await state(id);
      expect(s.deposit_link_at).toBeNull();
      expect(s.deposit_link_sent_at).not.toBeNull();
      expect(
        await admin`select kind from messages where appointment_id = ${id} and body like 'Oi! Segue o link%'`,
      ).toEqual([{ kind: "auto_reply" }]);
    });

    it("MP: abre a cobrança com prazo de 24 h a partir do envio", async () => {
      const { id, at } = await schedule();
      await (await sched()).sendDueDepositLinks(T, at);
      const [c] = await admin`select status, amount_cents, expires_at from payments_online where appointment_id = ${id}`;
      expect(c.status).toBe("open");
      expect(c.amount_cents).toBe(3000);
      expect(new Date(c.expires_at).getTime()).toBe(at.getTime() + 24 * 3_600_000);
    });

    it("sem Mercado Pago: Pix com a chave e o copia e cola em outra mensagem", async () => {
      await admin`update tenants set deposit_mode = 'pix_key', pix_key = '11999998888', address_city = 'Sao Paulo' where id = ${T}`;
      const { at } = await schedule();
      await (await sched()).sendDueDepositLinks(T, at);
      expect(sent[0]).toContain("Pix: 11999998888");
      expect(sent[0]).not.toContain("/p/");
      expect(sent).toHaveLength(2);
      expect(sent[1]).toMatch(/^0002/);
      expect(await admin`select id from payments_online`).toHaveLength(0);
    });

    it("não manda se pagou, cancelou ou o cliente pediu SAIR", async () => {
      const preps = [
        (id: string) => admin`update appointments set status = 'confirmed' where id = ${id}`,
        (id: string) => admin`update appointments set status = 'cancelled' where id = ${id}`,
        (id: string) =>
          admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${C},${id},'payment',3000,'pix')`,
        () => admin`update clients set opted_out_at = now() where id = ${C}`,
      ];
      for (const prep of preps) {
        await clearAppointments();
        await admin`update clients set opted_out_at = null where id = ${C}`;
        const { id, at } = await schedule();
        await prep(id);
        expect((await (await sched()).sendDueDepositLinks(T, at)).sent).toBe(0);
        expect(sent).toHaveLength(0);
        expect((await state(id)).deposit_link_at).toBeNull(); // consumido: não tenta de novo
      }
    });

    it("horário que já passou não recebe o link", async () => {
      const { id, at } = await schedule();
      await admin`update appointments set starts_at = ${new Date(at.getTime() - 3_600_000)}, ends_at = ${at} where id = ${id}`;
      await (await sched()).sendDueDepositLinks(T, at);
      expect(sent).toHaveLength(0);
    });

    it("falha temporária volta em 5 min enquanto faltar 6 h ou mais; depois avisa o responsável", async () => {
      const { id, at } = await schedule();
      const m = await sched();
      failWith.kind = "transient";
      expect(await m.sendDueDepositLinks(T, at)).toEqual({ sent: 0, failed: 1, skipped: 0 });
      expect(new Date((await state(id)).deposit_link_at).getTime()).toBe(at.getTime() + 5 * 60_000);
      expect((await state(id)).deposit_link_sent_at).toBeNull();
      failWith.kind = null;
      expect((await m.sendDueDepositLinks(T, new Date(at.getTime() + 6 * 60_000))).sent).toBe(1);

      // Menos de 6 h para o horário: não repete, o responsável é avisado
      await clearAppointments();
      await admin`insert into "user" (id,name,email) values ('u1','Dona','u1@t.test') on conflict do nothing`;
      await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'u1','https://push.test/dl','k','a')`;
      const b = await schedule();
      await admin`update appointments set starts_at = ${new Date(b.at.getTime() + 3 * 3_600_000)}, ends_at = ${new Date(b.at.getTime() + 4 * 3_600_000)} where id = ${b.id}`;
      failWith.kind = "transient";
      const p = push();
      await m.sendDueDepositLinks(T, b.at, p.port);
      expect((await state(b.id)).deposit_link_at).toBeNull();
      expect(p.calls).toEqual([
        expect.objectContaining({ title: "Não consegui mandar o link de Ana", tag: "link-agendado" }),
      ]);
    });

    it("WhatsApp desconectado ou número recusado: não repete e avisa o responsável", async () => {
      await admin`insert into "user" (id,name,email) values ('u1','Dona','u1@t.test') on conflict do nothing`;
      await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'u1','https://push.test/dl2','k','a')`;
      for (const kind of ["offline", "rejected"] as const) {
        await clearAppointments();
        const { id, at } = await schedule();
        failWith.kind = kind;
        const p = push();
        expect(await (await sched()).sendDueDepositLinks(T, at, p.port)).toEqual({ sent: 0, failed: 1, skipped: 0 });
        expect((await state(id)).deposit_link_at).toBeNull();
        expect(p.calls).toHaveLength(1);
        expect(p.calls[0]).toMatchObject({ title: "Não consegui mandar o link de Ana", tag: "link-agendado" });
      }
    });

    it("sendDepositLinkNow manda mesmo antes da hora e limpa o agendado", async () => {
      const { id, at } = await schedule();
      const r = await (await sched()).sendDepositLinkNow(T, id, new Date(at.getTime() - 86_400_000));
      expect(r).toMatchObject({ r: "sent" });
      expect(sent).toHaveLength(1);
      const s = await state(id);
      expect(s.deposit_link_at).toBeNull();
      expect(s.deposit_link_sent_at).not.toBeNull();
    });

    const withPush = async () => {
      await admin`insert into "user" (id,name,email) values ('u1','Dona','u1@t.test') on conflict do nothing`;
      await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'u1','https://push.test/dl3','k','a')`;
      return push();
    };

    it("cliente que pediu SAIR ou ficou sem telefone: não manda e avisa a dona; horário fechado não avisa", async () => {
      const preps: [string, () => Promise<unknown>][] = [
        ["SAIR", () => admin`update clients set opted_out_at = now() where id = ${C}`],
        ["sem telefone", () => admin`update clients set phone_e164 = null where id = ${C}`],
      ];
      await withPush(); // uma inscrição só; cada rodada usa uma porta nova
      for (const [, prep] of preps) {
        await clearAppointments();
        await admin`update clients set opted_out_at = null, phone_e164 = '+5511987650000' where id = ${C}`;
        const { at } = await schedule();
        await prep();
        const p = push();
        expect(await (await sched()).sendDueDepositLinks(T, at, p.port)).toEqual({ sent: 0, failed: 0, skipped: 1 });
        expect(sent).toHaveLength(0);
        expect(p.calls).toEqual([expect.objectContaining({ title: "Não mandei o link de Ana", tag: "link-agendado" })]);
      }
      await clearAppointments();
      await admin`update clients set opted_out_at = null, phone_e164 = '+5511987650000' where id = ${C}`;
      const { id, at } = await schedule();
      await admin`update appointments set status = 'cancelled' where id = ${id}`;
      const p = push();
      await (await sched()).sendDueDepositLinks(T, at, p.port);
      expect(p.calls).toHaveLength(0);
    });

    it("pedido coberto por qualquer caminho limpa o link agendado (o lembrete segue o fluxo normal)", async () => {
      const { id } = await schedule();
      await admin`update appointments set deposit_link_at = ${new Date(Date.now() + 3 * 86_400_000)} where id = ${id}`;
      const [a] = await admin`select deposit_requested_cents as r from appointments where id = ${id}`;
      // Pago pela metade: o pedido ainda não foi coberto, o agendamento fica
      await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${C},${id},'payment',${Math.floor(a.r / 2)},'pix')`;
      const core = await import("@/features/appointments/core");
      const { withTenant } = await import("@/db/client");
      await withTenant(T, (tx) => core.afterPaymentChange(tx, id, true, false));
      expect((await state(id)).deposit_link_at).not.toBeNull();
      // O resto chega: coberto, o agendamento some
      await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${C},${id},'payment',${a.r - Math.floor(a.r / 2)},'pix')`;
      await withTenant(T, (tx) => core.afterPaymentChange(tx, id, true, false));
      expect((await state(id)).deposit_link_at).toBeNull();
    });

    it("sem WhatsApp do estabelecimento: falha com aviso, não some em silêncio", async () => {
      const { id, at } = await schedule();
      await admin`update tenants set whatsapp_instance = null where id = ${T}`;
      const p = await withPush();
      expect(await (await sched()).sendDueDepositLinks(T, at, p.port)).toEqual({ sent: 0, failed: 1, skipped: 0 });
      expect(p.calls).toEqual([
        expect.objectContaining({ title: "Não consegui mandar o link de Ana", tag: "link-agendado" }),
      ]);
      expect((await state(id)).deposit_link_sent_at).toBeNull();
    });

    it("exceção inesperada: avisa com o nome da cliente e solta a trava", async () => {
      const { id, at } = await schedule();
      urlBoom.on = true;
      const p = await withPush();
      expect(await (await sched()).sendDueDepositLinks(T, at, p.port)).toEqual({ sent: 0, failed: 1, skipped: 0 });
      expect(sent).toHaveLength(0);
      expect(p.calls).toEqual([
        expect.objectContaining({ title: "Não consegui mandar o link de Ana", tag: "link-agendado" }),
      ]);
      expect((await state(id)).deposit_link_sent_at).toBeNull();
    });

    it("falha de envio não deixa a trava: o botão manda de novo logo em seguida", async () => {
      const { id, at } = await schedule();
      const m = await sched();
      failWith.kind = "offline";
      expect(await m.sendDepositLinkNow(T, id, at)).toMatchObject({ r: "failed" });
      expect((await state(id)).deposit_link_sent_at).toBeNull();
      failWith.kind = null;
      expect(await m.sendDepositLinkNow(T, id, at)).toMatchObject({ r: "sent" });
    });

    it("sem Mercado Pago e sem chave Pix: falha com aviso e não grava link enviado", async () => {
      await admin`update tenants set deposit_mode = 'pix_key', pix_key = null where id = ${T}`;
      const { id, at } = await schedule();
      const p = await withPush();
      expect(await (await sched()).sendDueDepositLinks(T, at, p.port)).toEqual({ sent: 0, failed: 1, skipped: 0 });
      expect(sent).toHaveLength(0);
      expect(p.calls).toHaveLength(1);
      expect((await state(id)).deposit_link_sent_at).toBeNull();
    });

    it("botão Mandar agora sem Mercado Pago e sem chave Pix: erro claro (PAY_NO_WAY), nada sai", async () => {
      await admin`update tenants set deposit_mode = 'pix_key', pix_key = null where id = ${T}`;
      const { id } = await schedule();
      const c = await import("@/features/payments/charge-actions");
      expect(await c.sendDepositLinkNowAction(id)).toMatchObject({ ok: false, code: "PAY_NO_WAY" });
      expect(sent).toHaveLength(0);
      expect((await state(id)).deposit_link_sent_at).toBeNull();
    });

    it("retry de 5 min só vale se o link continua sem agendamento, sem envio e em aberto", async () => {
      const m = await sched();
      // estado igual ao do claim do worker (deposit_link_at zerado): o retry agenda
      let { id, at } = await schedule();
      await admin`update appointments set deposit_link_at = null where id = ${id}`;
      await m.rescheduleDepositLink(T, id, at);
      expect(new Date((await state(id)).deposit_link_at).getTime()).toBe(at.getTime() + 5 * 60_000);

      // estado mudado entre o claim e o retry: nada é sobrescrito
      const changes: Array<[string, (id: string) => Promise<unknown>]> = [
        ["dona agendou outro dia", (i) => admin`update appointments set deposit_link_at = now() + interval '2 days' where id = ${i}`],
        ["já enviado", (i) => admin`update appointments set deposit_link_at = null, deposit_link_sent_at = now() where id = ${i}`],
        ["cancelado", (i) => admin`update appointments set deposit_link_at = null, status = 'cancelled' where id = ${i}`],
      ];
      for (const [label, change] of changes) {
        await clearAppointments();
        ({ id, at } = await schedule());
        await change(id);
        const before = await state(id);
        await m.rescheduleDepositLink(T, id, at);
        const after = await state(id);
        expect(after.deposit_link_at, label).toEqual(before.deposit_link_at);
        expect(after.deposit_link_sent_at, label).toEqual(before.deposit_link_sent_at);
      }
    });

    it("Mandar agora e o worker juntos: o link sai uma vez só", async () => {
      const { id, at } = await schedule();
      const m = await sched();
      const [a, b] = await Promise.all([m.sendDepositLinkNow(T, id, at), m.sendDepositLinkNow(T, id, at)]);
      expect([a.r, b.r].sort()).toEqual(["sent", "skipped"]);
      expect(sent.filter((s) => s.startsWith("Oi! Segue o link"))).toHaveLength(1);
      expect(await admin`select id from payments_online where appointment_id = ${id}`).toHaveLength(1);
    });

    it("worker e Mandar agora juntos: o link sai uma vez só", async () => {
      const { id, at } = await schedule();
      const m = await sched();
      await Promise.all([m.sendDueDepositLinks(T, at), m.sendDepositLinkNow(T, id, at)]);
      expect(sent.filter((s) => s.startsWith("Oi! Segue o link"))).toHaveLength(1);
    });

    it("depositLinkText: pagamento total e Pix", async () => {
      const m = await sched();
      const base = { service: "Gel", startsAt: new Date("2030-04-02T17:00:00Z"), cents: 12000, full: true };
      const now = new Date("2030-04-01T15:00:00Z");
      expect(m.depositLinkText(base, { payUrl: "https://x/p/abc" }, now).replace(/ /g, " ")).toBe(
        "Oi! Segue o link para o pagamento de R$ 120,00 do seu horário de Gel amanhã às 14:00. Com ele pago, seu horário fica confirmado.\nhttps://x/p/abc",
      );
      expect(m.depositLinkText({ ...base, full: false }, { pixKey: "k@pix", copyPaste: true }, now)).toContain(
        "Pix: k@pix\nO Pix copia e cola vai na próxima mensagem.\nPode me mandar o comprovante por aqui 😊",
      );
    });
  });

  describe("cartão do horário: Mandar agora, Mudar dia e telas que limpam o agendado", () => {
    const schedule = async () => {
      const r = await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
      expect(r.ok).toBe(true);
      sent.length = 0;
      return (await row()).id as string;
    };
    const charge = () => import("@/features/payments/charge-actions");
    const linkAt = async (id: string) =>
      (await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${id}`)[0];

    it("Mandar agora manda o link e limpa o agendado", async () => {
      const id = await schedule();
      const r = await (await charge()).sendDepositLinkNowAction(id);
      expect(r.ok).toBe(true);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("/p/");
      const a = await linkAt(id);
      expect(a.deposit_link_at).toBeNull();
      expect(a.deposit_link_sent_at).not.toBeNull();
    });

    it("Mandar agora com o WhatsApp fora devolve o erro e mantém o agendado", async () => {
      const id = await schedule();
      failWith.kind = "offline";
      const r = await (await charge()).sendDepositLinkNowAction(id);
      expect(r).toMatchObject({ ok: false, code: "WHATSAPP_OFFLINE" });
      expect((await linkAt(id)).deposit_link_at).not.toBeNull();
    });

    it("Mandar novo link (reenvio) limpa o agendado e não sai duas vezes junto com o worker", async () => {
      const id = await schedule();
      await admin`update appointments set deposit_link_at = ${new Date(Date.now() - 60_000)} where id = ${id}`;
      const sched = await import("@/features/payments/scheduled-link");
      const c = await charge();
      const [, r] = await Promise.all([sched.sendDueDepositLinks(T, new Date()), c.resendDepositLinkAction(id)]);
      expect(sent.filter((s) => s.startsWith("Oi! Segue o link"))).toHaveLength(1);
      expect(r.ok || r.code === "MESSAGE_JUST_SENT").toBe(true);
      expect((await linkAt(id)).deposit_link_at).toBeNull();
    });

    it("Mudar dia grava a nova data; véspera inválida e dia do horário recusam", async () => {
      const id = await schedule();
      const c = await charge();
      const r = await c.setDepositLinkAtAction(id, day(5), "12:00");
      expect(r).toMatchObject({ ok: true });
      const at = dates.toInstant(day(5), "12:00");
      expect(r.ok && r.data.linkAt).toBe(at.toISOString());
      expect(new Date((await linkAt(id)).deposit_link_at).toISOString()).toBe(at.toISOString());
      for (const date of [day(10), day(11), dates.addDays(dates.todayStr(), -1)]) {
        expect(await c.setDepositLinkAtAction(id, date, "09:00")).toMatchObject({
          ok: false,
          code: "VALIDATION",
          field: "depositLinkDate",
        });
      }
      expect(new Date((await linkAt(id)).deposit_link_at).toISOString()).toBe(at.toISOString());
    });

    it("Mudar dia sem link agendado (já saiu) não grava nada", async () => {
      const id = await schedule();
      await admin`update appointments set deposit_link_at = null, deposit_link_sent_at = now() where id = ${id}`;
      const r = await (await charge()).setDepositLinkAtAction(id, day(5), "12:00");
      expect(r).toMatchObject({ ok: false, code: "MESSAGE_JUST_SENT" });
      expect((await linkAt(id)).deposit_link_at).toBeNull();
    });

    it("Cobrar sinal limpa o agendado", async () => {
      const id = await schedule();
      const { sendConfirmRequestNow } = await import("@/features/messaging/appointment-messages");
      expect(await sendConfirmRequestNow(T, id)).toMatchObject({ ok: true });
      expect((await linkAt(id)).deposit_link_at).toBeNull();
    });

    it("remarcar para antes da data do link limpa o agendado e devolve linkCleared", async () => {
      const id = await schedule();
      const r = await actions.rescheduleAppointment(id, day(2), "14:00", 60);
      expect(r).toMatchObject({ ok: true, data: { moved: true, linkCleared: true } });
      expect((await linkAt(id)).deposit_link_at).toBeNull();
    });

    it("remarcar para um dia em que o link ainda é véspera mantém o agendado", async () => {
      const id = await schedule();
      const r = await actions.rescheduleAppointment(id, day(12), "14:00", 60);
      expect(r).toMatchObject({ ok: true, data: { linkCleared: false } });
      expect((await linkAt(id)).deposit_link_at).not.toBeNull();
    });

    it("mudar só a hora no mesmo dia mantém o agendado", async () => {
      const id = await schedule();
      const r = await actions.rescheduleAppointment(id, day(10), "16:00", 60);
      expect(r).toMatchObject({ ok: true, data: { linkCleared: false } });
      expect((await linkAt(id)).deposit_link_at).not.toBeNull();
    });

    it("Editar (dia/horário) para antes da data do link limpa e devolve linkCleared", async () => {
      const id = await schedule();
      const r = await actions.editAppointmentAction({ id, serviceId: S, date: day(2), time: "14:00" });
      expect(r).toMatchObject({ ok: true, data: { linkCleared: true } });
      expect((await linkAt(id)).deposit_link_at).toBeNull();
    });

    it("Editar detalhes com outro dia antes da data do link limpa e devolve linkCleared", async () => {
      const id = await schedule();
      const r = await actions.editAppointmentDetailsAction({
        id,
        durationMin: 60,
        discountKind: null,
        discountRaw: "",
        extraRaw: "",
        extraLabel: "",
        notes: "",
        date: day(2),
        time: "14:00",
      });
      expect(r).toMatchObject({ ok: true, data: { linkCleared: true } });
      expect((await linkAt(id)).deposit_link_at).toBeNull();
    });
  });

  // Todo aviso do arquivo passou pela porta com as variáveis completas do modelo (a porta falsa confere TEMPLATE_VARS)
  it("avisos do salão saem como sendNotice, com o tipo e as variáveis do modelo", async () => {
    const { TEMPLATE_VARS } = await import("@/features/messaging/notice");
    expect(notices.length).toBeGreaterThan(0);
    for (const n of notices) expect(Object.keys(n.vars)).toEqual([...TEMPLATE_VARS[n.kind as keyof typeof TEMPLATE_VARS]]);
    const kinds = new Set(notices.map((n) => n.kind));
    for (const k of ["agendamento_confirmado", "cobranca"]) expect(kinds).toContain(k);
  });
});
