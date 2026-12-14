// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as R from "@/features/waitlist/answer-rules";
import { fakePort } from "../fake-port";

// Mensagem de agendamento e Google saem pela rede: aqui só importa se foram chamados
const booking = vi.hoisted(() => ({ send: vi.fn(async () => "sent" as const), sync: vi.fn(async () => "ok" as const) }));
vi.mock("@/features/messaging/booking-send", async (orig) => ({
  ...(await orig<typeof import("@/features/messaging/booking-send")>()),
  sendBookingMessage: booking.send,
}));
vi.mock("@/features/google/server", async (orig) => ({
  ...(await orig<typeof import("@/features/google/server")>()),
  syncAppointmentSafe: booking.sync,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-16"; // quinta
const SLOT = new Date(`${DATE}T14:00:00-03:00`);

d("resposta da cliente à oferta da lista de espera (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string, curto: string;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  const NOW = new Date("2030-05-14T12:00:00-03:00");
  const sent: string[] = [];
  const pushes: { title: string; body: string; url: string; tag?: string }[] = [];
  let seq = 0;
  const classify = vi.fn();
  const extractDate = vi.fn();
  const deps = () => ({
    portFor: async () =>
      fakePort({
        sendText: async (_to: string, body: string) => {
          sent.push(body);
          return { id: `out-${++seq}` };
        },
      }),
    push: { send: async (_s: unknown, p: { title: string; body: string; url: string; tag?: string }) => void pushes.push(p) },
    classify,
    extractDate,
    now: NOW,
  });
  const say = (text: string, over: object = {}, now = NOW) =>
    handleInbound(
      { tenantId: T, externalId: `in-${++seq}`, fromMe: false, phoneDigits: "5511977400001", text, ...over },
      { ...deps(), now } as never,
    );

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance, ai_enabled) values ('Estúdio Resposta','inst-resp', true) returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977400001') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Lima','+5511977400002') returning id`;
    [{ id: curto }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${T},4,'14:00','17:00')`;
    await admin`insert into "user" (id, name, email) values ('wl-answer-u', 'Dona', 'dona-wl-answer@t.test')`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'wl-answer-u','https://push.test/dona','k','a')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin`delete from "user" where id = 'wl-answer-u'`;
    await admin.end();
  });
  beforeEach(async () => {
    await admin`delete from waitlist_entries where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from messages where tenant_id = ${T}`;
    sent.length = 0;
    pushes.length = 0;
    classify.mockReset();
    extractDate.mockReset();
    booking.send.mockClear();
    booking.sync.mockClear();
  });

  /** Entrada da Ana + oferta aberta (pergunta feita 1 h antes de NOW). */
  const open = async (stage = "offered", over: { deposit?: number | null; ageH?: number; slot?: Date } = {}) => {
    const [e] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at)
      values (${T},${ana},${[curto]}::uuid[],'{4}','{tarde}','2030-06-10') returning id`;
    const at = new Date(NOW.getTime() - (over.ageH ?? 1) * 3_600_000);
    const [o] = await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage,question_at,question_external_id,deposit_cents,service_ids)
      values (${T},${e.id},${over.slot ?? SLOT},${stage},${at},'q-1',${over.deposit ?? null},${[curto]}::uuid[]) returning id`;
    // Mensagem da oferta (kind waitlist), de onde sai a contagem das respostas automáticas
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,external_id,created_at) values (${T},${ana},'out','waitlist','oferta',${"w-" + ++seq},${at})`;
    return { entry: e.id as string, offer: o.id as string };
  };
  const offerRow = async (id: string) => (await admin`select * from waitlist_offers where id = ${id}`)[0];
  const entryRow = async (id: string) => (await admin`select * from waitlist_entries where id = ${id}`)[0];
  const apps = () => admin`select * from appointments where tenant_id = ${T} and client_id = ${ana}`;

  it('"1" agenda, tira da fila, manda a mensagem de agendamento e avisa a dona', async () => {
    const { entry, offer } = await open("offered", { deposit: 1500 });
    const r = await say("1");
    expect(r).toMatchObject({ handled: true, intent: null });
    const [a] = await apps();
    expect(a.starts_at.getTime()).toBe(SLOT.getTime());
    expect(a.deposit_requested_cents).toBe(1500);
    expect((await entryRow(entry)).status).toBe("booked");
    expect(await offerRow(offer)).toMatchObject({ stage: "accepted", appointment_id: a.id });
    expect(booking.send).toHaveBeenCalledWith(T, a.id, NOW);
    expect(booking.sync).toHaveBeenCalledWith(T, a.id);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ title: "Ana aceitou qui 16/05 · 14h", url: "/vagas", tag: "waitlist-answer" });
    expect(sent).toEqual([]);
  });

  it('"1" com o horário já ocupado responde TAKEN e não agenda', async () => {
    const { entry, offer } = await open();
    await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${T},${bia},${curto},5000,${SLOT},${new Date(SLOT.getTime() + 3_600_000)},${new Date(SLOT.getTime() + 3_600_000)},'confirmed')`;
    await say("1");
    expect(await apps()).toHaveLength(0);
    expect(sent).toEqual([R.TAKEN_TEXT]);
    expect((await entryRow(entry)).status).toBe("waiting");
    expect((await offerRow(offer)).stage).toBe("taken");
    expect(booking.send).not.toHaveBeenCalled();
    expect(pushes[0]).toMatchObject({ title: "Ana quis qui 16/05 · 14h", body: "Já estava ocupado. Continua na lista." });
  });

  it('"quero sim!!" com IA confirm 0,95 aceita; com 0,7 vira handoff sem resposta', async () => {
    const a = await open();
    classify.mockResolvedValueOnce({ intent: "confirm", confidence: 0.95 });
    await say("quero sim!!");
    expect((await offerRow(a.offer)).stage).toBe("accepted");
    expect(await apps()).toHaveLength(1);

    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from waitlist_entries where tenant_id = ${T}`;
    const b = await open();
    classify.mockResolvedValueOnce({ intent: "confirm", confidence: 0.7 });
    sent.length = 0;
    pushes.length = 0;
    await say("quero sim!!");
    expect((await offerRow(b.offer)).stage).toBe("handoff");
    expect(await apps()).toHaveLength(0);
    expect(sent).toEqual([]);
    expect(pushes[0].title).toBe("Ana respondeu a oferta: confira a conversa");
  });

  it('"não vai dar" (IA cancel 0,95) pergunta KEEP_OR_CHANGE; depois "1" mantém', async () => {
    const { entry, offer } = await open();
    classify.mockResolvedValueOnce({ intent: "cancel", confidence: 0.95 });
    await say("ai amiga, hoje não rola mesmo");
    expect(sent).toEqual([R.KEEP_OR_CHANGE_TEXT]);
    const o = await offerRow(offer);
    expect(o.stage).toBe("declined");
    expect(o.question_external_id).toMatch(/^out-/);
    await say("1");
    expect((await offerRow(offer)).stage).toBe("kept");
    expect(sent.at(-1)).toBe(R.KEPT_TEXT);
    expect((await entryRow(entry)).status).toBe("waiting");
  });

  it('"2" pergunta o dia e "terça ou quinta de manhã" muda a preferência', async () => {
    const { entry, offer } = await open("declined");
    await say("2");
    expect((await offerRow(offer)).stage).toBe("ask_day");
    expect(sent).toEqual([R.ASK_DAY_TEXT]);
    await say("terça ou quinta de manhã");
    const e = await entryRow(entry);
    expect(e.weekdays).toEqual([2, 4]);
    expect(e.shifts).toEqual(["manha"]);
    expect(e.expires_at.getTime()).toBe(NOW.getTime() + 30 * 86_400_000);
    expect((await offerRow(offer)).stage).toBe("changed");
    expect(sent.at(-1)).toBe(R.changedText([2, 4], ["manha"]));
    expect(pushes.at(-1)?.title).toBe("Ana mudou para ter/qui de manhã");
  });

  it('"pode me tirar da lista" em declined remove a entrada', async () => {
    const { entry, offer } = await open("declined");
    await say("pode me tirar da lista");
    expect((await entryRow(entry)).status).toBe("removed");
    expect((await offerRow(offer)).stage).toBe("removed");
    expect(sent).toEqual([R.REMOVED_TEXT]);
    expect(pushes[0].title).toBe("Ana saiu da lista de espera");
  });

  it("ask_day sem regra: a IA lê o dia; sem entender vira handoff", async () => {
    const a = await open("ask_day");
    extractDate.mockResolvedValueOnce({ date: "2030-05-18", time: null, period: "tarde" }); // sábado
    await say("quando der, perto do fim da semana");
    const e = await entryRow(a.entry);
    expect(e.weekdays).toEqual([6]);
    expect(e.shifts).toEqual(["tarde"]);
    expect((await offerRow(a.offer)).stage).toBe("changed");

    await admin`delete from waitlist_entries where tenant_id = ${T}`;
    const b = await open("ask_day");
    extractDate.mockResolvedValueOnce(null);
    sent.length = 0;
    await say("depende da minha mãe");
    expect((await offerRow(b.offer)).stage).toBe("handoff");
    expect(sent).toEqual([]);
  });

  it('"boa tarde" na oferta não vira preferência (handoff, entrada intacta)', async () => {
    const { entry, offer } = await open();
    classify.mockResolvedValueOnce({ intent: "other", confidence: 0.99 });
    await say("boa tarde");
    expect((await offerRow(offer)).stage).toBe("handoff");
    expect((await entryRow(entry)).shifts).toEqual(["tarde"]);
    expect(sent).toEqual([]);
  });

  it('"boa tarde" em declined e em ask_day não muda a preferência nem manda CHANGED', async () => {
    for (const stage of ["declined", "ask_day"]) {
      const { entry, offer } = await open(stage);
      extractDate.mockResolvedValueOnce(null);
      sent.length = 0;
      await say("boa tarde");
      const e = await entryRow(entry);
      expect(e.weekdays).toEqual([4]);
      expect(e.shifts).toEqual(["tarde"]);
      expect((await offerRow(offer)).stage).toBe("handoff");
      expect(sent).toEqual([]);
      await admin`delete from waitlist_entries where tenant_id = ${T}`;
    }
  });

  it('"bom dia, tudo bem?" em declined vira handoff sem mudar nada', async () => {
    const { entry, offer } = await open("declined");
    await say("bom dia, tudo bem?");
    expect((await entryRow(entry)).shifts).toEqual(["tarde"]);
    expect((await offerRow(offer)).stage).toBe("handoff");
    expect(sent).toEqual([]);
  });

  it('"boa tarde! pode ser quinta à tarde" em ask_day muda para quinta/tarde', async () => {
    const { entry, offer } = await open("ask_day");
    await say("boa tarde! pode ser quinta à tarde");
    const e = await entryRow(entry);
    expect(e.weekdays).toEqual([4]);
    expect(e.shifts).toEqual(["tarde"]);
    expect((await offerRow(offer)).stage).toBe("changed");
  });

  it("recusa com preferência=true e o dia no texto vai direto para changed", async () => {
    const { entry, offer } = await open();
    classify.mockResolvedValueOnce({ intent: "cancel", confidence: 0.95, preference: true });
    extractDate.mockResolvedValueOnce({ date: "2030-05-18", time: null, period: null }); // sábado
    await say("não posso nesse, só sábado");
    expect((await entryRow(entry)).weekdays).toEqual([6]);
    expect((await offerRow(offer)).stage).toBe("changed");
    expect(sent).toEqual([R.changedText([6], [])]);
  });

  it("mídia numa oferta aberta vira handoff sem resposta", async () => {
    const { offer } = await open();
    await say("[áudio]", { media: true });
    expect((await offerRow(offer)).stage).toBe("handoff");
    expect(sent).toEqual([]);
    expect(pushes[0]).toMatchObject({ title: "Ana respondeu a oferta: confira a conversa", body: "" });
  });

  it("o aviso de handoff não leva o texto da cliente", async () => {
    await open();
    classify.mockResolvedValueOnce({ intent: "other", confidence: 0.99 });
    await say("depende do meu segredo");
    expect(pushes[0].body).toBe("");
  });

  it("recado longo é conversa: nada muda, nada sai", async () => {
    const { offer } = await open();
    await say("x".repeat(250));
    expect((await offerRow(offer)).stage).toBe("offered");
    expect(sent).toEqual([]);
    expect(pushes).toEqual([]);
  });

  describe("oferta x lembrete", () => {
    const reminder = async (sentAt: Date) =>
      (
        await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status,reminder_sent_at)
          values (${T},${ana},${curto},5000,'2030-05-20T13:00:00Z','2030-05-20T14:00:00Z','2030-05-20T14:00:00Z','pending_confirmation',${sentAt}) returning id`
      )[0].id as string;

    it('lembrete aberto mais novo que a oferta: "1" vai para o lembrete', async () => {
      const { offer } = await open("offered", { ageH: 3 });
      const id = await reminder(new Date(NOW.getTime() - 3_600_000));
      await say("1");
      expect((await offerRow(offer)).stage).toBe("offered");
      expect((await admin`select status from appointments where id = ${id}`)[0].status).toBe("confirmed");
    });

    it('oferta mais nova: "1" vai para a oferta', async () => {
      const { offer } = await open("offered", { ageH: 1 });
      const id = await reminder(new Date(NOW.getTime() - 5 * 3_600_000));
      await say("1");
      expect((await offerRow(offer)).stage).toBe("accepted");
      expect((await admin`select status from appointments where id = ${id}`)[0].status).toBe("pending_confirmation");
    });

    it("citando o lembrete, a oferta não vence mesmo sendo mais nova", async () => {
      const { offer } = await open("offered", { ageH: 1 });
      const id = await reminder(new Date(NOW.getTime() - 5 * 3_600_000));
      await admin`insert into messages (tenant_id,client_id,appointment_id,direction,kind,body,external_id,created_at)
        values (${T},${ana},${id},'out','reminder','lembrete','rem-1',${new Date(NOW.getTime() - 5 * 3_600_000)})`;
      await say("1", { quotedId: "rem-1" });
      expect((await offerRow(offer)).stage).toBe("offered");
    });
  });

  it("dona escreveu depois da oferta: nada automático", async () => {
    const { offer } = await open();
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,created_at)
      values (${T},${ana},'out','phone','oi, ana',${new Date(NOW.getTime() - 30 * 60_000)})`;
    await say("1");
    expect((await offerRow(offer)).stage).toBe("offered");
    expect(await apps()).toHaveLength(0);
    expect(sent).toEqual([]);
    expect(pushes).toEqual([]);
  });

  it("mesma mensagem duas vezes (mesmo externalId) agenda uma vez só", async () => {
    await open();
    const msg = { tenantId: T, externalId: "dup-1", fromMe: false, phoneDigits: "5511977400001", text: "1" };
    await Promise.all([handleInbound(msg, deps() as never), handleInbound(msg, deps() as never)]);
    expect(await apps()).toHaveLength(1);
    expect(booking.send).toHaveBeenCalledTimes(1);
  });

  it("duas mensagens diferentes ao mesmo tempo agendam uma vez só", async () => {
    await open();
    await Promise.all([say("1"), say("sim")]);
    expect(await apps()).toHaveLength(1);
  });

  it("resposta 13 h depois da oferta não é tratada", async () => {
    const { offer } = await open("offered", { ageH: 13 });
    await say("1");
    expect((await offerRow(offer)).stage).toBe("offered");
    expect(await apps()).toHaveLength(0);
  });

  it("oferta a menos de 2 h do horário não vale", async () => {
    const { offer } = await open("offered", { slot: new Date(NOW.getTime() + 90 * 60_000) });
    await say("1");
    expect((await offerRow(offer)).stage).toBe("offered");
  });

  it("no máximo 3 respostas automáticas por oferta: a 4ª vira handoff", async () => {
    const { offer } = await open("declined");
    for (let i = 0; i < 3; i++)
      await admin`insert into messages (tenant_id,client_id,direction,kind,body,created_at)
        values (${T},${ana},'out','auto_reply','x',${new Date(NOW.getTime() - 30 * 60_000 + i)})`;
    await say("2");
    expect((await offerRow(offer)).stage).toBe("handoff");
    expect(sent).toEqual([]);
  });
});
