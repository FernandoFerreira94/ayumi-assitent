// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

// O Google sai pela rede: aqui só importa se foi chamado
vi.mock("@/features/google/server", async (orig) => ({
  ...(await orig<typeof import("@/features/google/server")>()),
  syncAppointmentSafe: vi.fn(async () => "ok" as const),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const NOW = new Date("2030-05-14T12:00:00-03:00");
const slot = (iso: string) => ({ startsAt: new Date(iso), endsAt: new Date(new Date(iso).getTime() + 3_600_000) });
const S1 = slot("2030-05-16T14:00:00-03:00");
const S2 = slot("2030-05-16T16:00:00-03:00");
const S3 = slot("2030-05-17T10:00:00-03:00");

d("oferta de horários para remarcar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, svc: string, A: string;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  let withTenant: typeof import("@/db/client").withTenant;
  let send: typeof import("@/features/reschedule-offers/send");
  let expire: typeof import("@/features/reschedule-offers/expire");
  let core: typeof import("@/features/appointments/core");
  const sent: string[] = [];
  const pushes: { title: string }[] = [];
  let seq = 0;
  const port = () =>
    fakePort({
      sendText: async (_to: string, body: string) => {
        sent.push(body);
        return { id: `out-${++seq}` };
      },
    });
  const deps = (now = NOW) => ({
    portFor: async () => port(),
    push: { send: async (_s: unknown, p: { title: string }) => void pushes.push(p) },
    now,
  });
  const say = (text: string, over: object = {}, now = NOW) =>
    handleInbound(
      { tenantId: T, externalId: `in-${++seq}`, fromMe: false, phoneDigits: "5511977500001", text, ...over },
      deps(now) as never,
    );
  const offer = (slots = [S1, S2, S3], now = NOW) =>
    withTenant(T, (tx) => send.sendRescheduleOffer(tx, T, A, slots, port(), now));
  const appt = async (id = A) =>
    (await admin`select starts_at, status from appointments where id = ${id}`)[0];
  const offers = async () => await admin`select status, chosen_index from reschedule_offers where tenant_id = ${T} order by created_at`;

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    ({ withTenant } = await import("@/db/client"));
    send = await import("@/features/reschedule-offers/send");
    expire = await import("@/features/reschedule-offers/expire");
    core = await import("@/features/appointments/core");
    admin = postgres(url!, { max: 1 });
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio Opções','inst-opc') returning id`;
    [{ id: ana }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977500001') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    await admin`insert into "user" (id, name, email) values ('opc-u', 'Dona', 'dona-opc@t.test')`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'opc-u','https://push.test/opc','k','a')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin`delete from "user" where id = 'opc-u'`;
    await admin.end();
  });
  beforeEach(async () => {
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from messages where tenant_id = ${T}`;
    await admin`update tenants set reschedule_offer_auto = true, reschedule_notice = true where id = ${T}`;
    // O pedido de remarcar pela cliente, sem aviso em aberto
    [{ id: A }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reply_at,reminder_sent_at)
      values (${T},${ana},${svc},'2030-05-15T13:00:00Z','2030-05-15T14:00:00Z',5000,'reschedule_requested',${NOW.toISOString()},${new Date(NOW.getTime() - 3_600_000).toISOString()}) returning id`;
    sent.length = 0;
    pushes.length = 0;
  });

  it("a oferta sai numa mensagem só, com as opções numeradas", async () => {
    expect(await offer()).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Tenho estes horários para o seu Corte");
    expect(sent[0]).toContain("1 - Qui 16/05 às 14:00");
    expect(sent[0]).toContain("3 - Sex 17/05 às 10:00");
    expect(await offers()).toMatchObject([{ status: "open" }]);
  });

  it("livre com 'remarcar sozinho': o horário muda, a cliente recebe 'foi remarcado' e a oferta fecha como aceita", async () => {
    await offer();
    sent.length = 0;
    await say("2", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe(S2.startsAt.toISOString());
    expect(sent.some((t) => t.includes("foi remarcado"))).toBe(true);
    expect(await offers()).toMatchObject([{ status: "accepted", chosen_index: 1 }]);
  });

  it("horário ocupado: nada muda, a oferta fica 'chosen' e a profissional é avisada", async () => {
    await offer();
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${ana},${svc},${S1.startsAt.toISOString()},${S1.endsAt.toISOString()},5000,'confirmed')`;
    await say("1", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe("2030-05-15T13:00:00.000Z");
    expect(await offers()).toMatchObject([{ status: "chosen", chosen_index: 0 }]);
    expect(pushes.map((p) => p.title)).toEqual([expect.stringContaining("ocupado")]);
  });

  it("modo 'me avisar': não move, guarda a escolha e avisa a profissional", async () => {
    await admin`update tenants set reschedule_offer_auto = false where id = ${T}`;
    await offer();
    await say("3", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe("2030-05-15T13:00:00.000Z");
    expect(await offers()).toMatchObject([{ status: "chosen", chosen_index: 2 }]);
    expect(pushes[0].title).toContain("escolheu");
    expect(pushes[0].title).not.toContain("ocupado");
  });

  it("número fora das opções ('5' numa oferta de 3): conversa, a oferta segue aberta e nada move", async () => {
    await offer();
    await say("5", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe("2030-05-15T13:00:00.000Z");
    expect(await offers()).toMatchObject([{ status: "open" }]);
    expect(pushes).toHaveLength(0);
  });

  it("sem saldo ou com envios pausados: o resultado diz o motivo, não 'offline'", async () => {
    const { MessagingQuotaError } = await import("@/features/messaging/port");
    for (const reason of ["no_balance", "paused"] as const) {
      const blocked = fakePort({
        sendText: async (): Promise<{ id: string }> => {
          throw new MessagingQuotaError(reason);
        },
      });
      const r = await withTenant(T, (tx) => send.sendRescheduleOffer(tx, T, A, [S1, S2], blocked, NOW));
      expect(r).toBe(reason);
    }
  });

  it("a oferta termina com a opção 'nenhum desses' (número seguinte aos horários)", async () => {
    await offer();
    expect(sent[0]).toContain("4 - Nenhum desses dá para mim");
  });

  it("'nenhum desses' fecha a oferta como recusada, pede outro dia à cliente e avisa a profissional", async () => {
    await offer();
    sent.length = 0;
    await say("4", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe("2030-05-15T13:00:00.000Z");
    expect((await appt()).status).toBe("reschedule_requested");
    expect(await offers()).toMatchObject([{ status: "declined", chosen_index: null }]);
    expect(sent).toEqual([expect.stringContaining("qual dia e horário")]);
    expect(pushes.map((p) => p.title)).toEqual([expect.stringContaining("nenhum")]);
    const [m] = await admin`select appointment_id from messages where tenant_id = ${T} and direction = 'out' and body like '%qual dia e horário%'`;
    expect(m.appointment_id).toBe(A);
    // O dia pedido em seguida é lido como preferência do remarcar
    await say("Pode ser sexta à tarde?", {}, new Date(NOW.getTime() + 120_000));
    const [p] = await admin`select reschedule_pref_date from appointments where id = ${A}`;
    expect(new Date(p.reschedule_pref_date).toISOString().slice(0, 10)).toBe("2030-05-17");
  });

  it("'nenhum' por extenso também recusa; a resposta repetida não avisa duas vezes", async () => {
    await offer();
    sent.length = 0;
    const later = new Date(NOW.getTime() + 60_000);
    const msg = { tenantId: T, externalId: "dup-none", fromMe: false, phoneDigits: "5511977500001", text: "Nenhum desses" };
    await Promise.all([handleInbound(msg, deps(later) as never), handleInbound(msg, deps(later) as never)]);
    expect(await offers()).toMatchObject([{ status: "declined" }]);
    expect(sent).toHaveLength(1);
    expect(pushes).toHaveLength(1);
  });

  it("a mesma resposta entregue duas vezes move uma vez só", async () => {
    await offer();
    const later = new Date(NOW.getTime() + 60_000);
    const msg = { tenantId: T, externalId: "dup-1", fromMe: false, phoneDigits: "5511977500001", text: "1" };
    await Promise.all([handleInbound(msg, deps(later) as never), handleInbound(msg, deps(later) as never)]);
    expect(new Date((await appt()).starts_at).toISOString()).toBe(S1.startsAt.toISOString());
    expect(sent.filter((t) => t.includes("foi remarcado"))).toHaveLength(1);
  });

  it("a profissional remarca por outro caminho antes da resposta: a oferta vira 'replaced' e o '1' não move de novo", async () => {
    await offer();
    await withTenant(T, (tx) =>
      core.moveAppointment(tx, T, A, new Date("2030-05-20T13:00:00Z"), new Date("2030-05-20T14:00:00Z"), "skip"),
    );
    expect(await offers()).toMatchObject([{ status: "replaced" }]);
    await say("1", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe("2030-05-20T13:00:00.000Z");
  });

  it("com um lembrete mais antigo de outro horário em aberto, o número vai para a pergunta mais nova (a oferta)", async () => {
    const [{ id: B }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reminder_sent_at)
      values (${T},${ana},${svc},'2030-05-18T13:00:00Z','2030-05-18T14:00:00Z',5000,'pending_confirmation',${new Date(NOW.getTime() - 2 * 3_600_000).toISOString()}) returning id`;
    await offer();
    await say("1", {}, new Date(NOW.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe(S1.startsAt.toISOString());
    expect((await appt(B)).status).toBe("pending_confirmation");
  });

  it("sem resposta em 12 h: expira e avisa a profissional", async () => {
    await offer();
    const later = new Date(NOW.getTime() + 13 * 3_600_000);
    const n = await withTenant(T, (tx) => expire.expireRescheduleOffers(tx, later, deps(later).push));
    expect(n).toBe(1);
    expect(await offers()).toMatchObject([{ status: "expired" }]);
    expect(pushes[0].title).toContain("não respondeu aos horários");
    // Resposta tardia: conversa, nada move
    await say("1", {}, later);
    expect(new Date((await appt()).starts_at).toISOString()).toBe("2030-05-15T13:00:00.000Z");
  });

  it("de 21h às 6h a oferta fica guardada e sai às 6h", async () => {
    const night = new Date("2030-05-14T22:00:00-03:00");
    expect(await offer([S1, S2], night)).toBe("queued_6h");
    expect(sent).toHaveLength(0);
    const early = new Date("2030-05-15T05:00:00-03:00");
    expect(await withTenant(T, (tx) => send.sendQueuedRescheduleOffers(tx, T, port(), early))).toEqual({ sent: 0, failed: 0 });
    const morning = new Date("2030-05-15T06:05:00-03:00");
    expect(await withTenant(T, (tx) => send.sendQueuedRescheduleOffers(tx, T, port(), morning))).toEqual({ sent: 1, failed: 0 });
    expect(sent[0]).toContain("1 - Qui 16/05 às 14:00");
    // Enviada: agora pode ser respondida
    await say("2", {}, new Date(morning.getTime() + 60_000));
    expect(new Date((await appt()).starts_at).toISOString()).toBe(S2.startsAt.toISOString());
  });
});
