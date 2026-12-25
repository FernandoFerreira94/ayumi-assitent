// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

// Horário de silêncio (21h–6h) controlado pelo teste: parte daqui usa o relógio real
const quiet = vi.hoisted(() => ({ on: false }));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => quiet.on,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("resposta da cliente pelo WhatsApp (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, A: string;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  const now = new Date("2026-11-10T15:00:00Z");
  const sent: string[] = [];
  let ackSeq = 0;
  const port = () => (fakePort({
      sendText: async (to: string, t: string) => {
        sent.push(`${to}|${t}`);
        // Id único em todo o arquivo (o sent é zerado entre testes; o id da Evolution nunca se repete)
        return { id: `ack${++ackSeq}` };
      },
    }));
  const deps = { portFor: async () => port(), push: null, now };
  const msg = (id: string, text: string, over: object = {}) => ({
    tenantId: T,
    externalId: id,
    fromMe: false,
    // Sem o nono dígito, como o WhatsApp às vezes manda
    phoneDigits: "551187655555",
    text,
    ...over,
  });

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio R', 'studio-r') returning id`;
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511987655555') returning id`;
    [{ id: A }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reminder_sent_at)
      values (${T},${C},${S},'2026-11-11T13:00:00Z','2026-11-11T14:00:00Z',10000,'pending_confirmation',${now.toISOString()}) returning id`;
  });
  afterAll(async () => admin.end());

  it("número que não é cliente não grava nada", async () => {
    expect(await handleInbound(msg("x1", "oi", { phoneDigits: "5521999998888" }), deps)).toEqual({
      handled: false,
      reason: "client",
    });
    expect(await handleInbound(msg("x2", "oi", { tenantId: "00000000-0000-0000-0000-000000000000" }), deps)).toEqual({
      handled: false,
      reason: "tenant",
    });
    expect((await admin`select count(*)::int as n from messages`)[0].n).toBe(0);
  });

  it("'1' com lembrete em aberto confirma, agradece e entra na conversa", async () => {
    expect(await handleInbound(msg("m1", "1"), deps)).toEqual({ handled: true, intent: "confirm", appointmentId: A });
    const [a] = await admin`select status, reply_at from appointments where id = ${A}`;
    expect(a.status).toBe("confirmed");
    expect(a.reply_at).not.toBeNull();
    expect(sent.at(-1)).toContain("+5511987655555|Prontinho! Seu horário de amanhã às 10:00 está confirmado");
    const conv = await admin`select direction, kind, intent from messages where client_id = ${C} order by created_at`;
    expect(conv.map((m) => `${m.direction}:${m.kind}:${m.intent ?? ""}`)).toEqual([
      "in:client:confirm",
      "out:auto_reply:",
    ]);
  });

  it("webhook repetido não faz nada duas vezes", async () => {
    expect(await handleInbound(msg("m1", "1"), deps)).toEqual({ handled: false, reason: "duplicate" });
    expect(sent).toHaveLength(1);
  });

  it("depois de 2h do fechamento, outra mensagem só entra na conversa (e fica não lida)", async () => {
    // Relativo ao `now` injetado (não ao relógio do banco), senão o teste quebra quando o dia real passa de 15h UTC
    await admin`update appointments set reply_at = ${new Date(now.getTime() - 3 * 3600_000).toISOString()} where id = ${A}`;
    expect(await handleInbound(msg("m2", "2"), deps)).toEqual({ handled: true, intent: null, appointmentId: null });
    expect((await admin`select status from appointments where id = ${A}`)[0].status).toBe("confirmed");
    const unread = await admin`select count(*)::int as n from messages where direction = 'in' and read_at is null`;
    expect(unread[0].n).toBe(2);
  });

  it("eco do que o app mandou não duplica; o que a dona escreve pelo celular entra", async () => {
    expect(await handleInbound(msg("ack1", "Obrigada, Bia!", { fromMe: true }), deps)).toEqual({
      handled: false,
      reason: "duplicate",
    });
    expect(await handleInbound(msg("p1", "Te espero!", { fromMe: true }), deps)).toMatchObject({ handled: true });
    expect((await admin`select kind from messages where external_id = 'p1'`)[0].kind).toBe("phone");
  });

  const reopen = (status = "pending_confirmation") =>
    admin`update appointments set reply_at = null, status = ${status}::appointment_status where id = ${A}`;
  const apptRow = async () => (await admin`select status from appointments where id = ${A}`)[0];

  it("sem IA, texto livre pedindo cancelar vira pedido pela regra: o horário não é cancelado", async () => {
    await reopen();
    await admin`update appointments set ai_handoff_at = null where id = ${A}`;
    sent.length = 0;
    expect(await handleInbound(msg("m3", "cancela por favor"), deps)).toMatchObject({
      handled: true,
      intent: "cancel",
      appointmentId: A,
    });
    expect((await apptRow()).status).toBe("reschedule_requested");
    expect(sent[0]).toContain("Recebi seu pedido para cancelar o horário de amanhã às 10:00");
    await reopen();
    sent.length = 0;
    expect(await handleInbound(msg("m3b", "3"), deps)).toMatchObject({ intent: "cancel", appointmentId: A });
    expect((await apptRow()).status).toBe("reschedule_requested");
    expect(sent[0]).toContain("Recebi seu pedido para cancelar o horário de amanhã às 10:00");
    await admin`update appointments set ai_handoff_at = null where id = ${A}`;
  });

  it("silêncio por padrão: lista, texto longo ou número muito depois do lembrete não têm resposta nem mudam nada", async () => {
    await reopen();
    sent.length = 0;
    const lista = "Contas dezembro\n\nCartão dia 1\n124,95 12/12\n455,81 3/3\n100 gasolina\n\n902,31";
    for (const [id, text] of [
      ["s1", lista],
      ["s2", "ok ".repeat(80)],
    ])
      expect(await handleInbound(msg(id, text), deps), text.slice(0, 20)).toEqual({
        handled: true,
        intent: null,
        appointmentId: null,
      });
    // 13 h depois do lembrete: a pergunta já não está aberta
    expect(await handleInbound(msg("s3", "1"), { ...deps, now: new Date(now.getTime() + 13 * 3_600_000) })).toEqual({
      handled: true,
      intent: null,
      appointmentId: null,
    });
    expect(sent).toHaveLength(0);
    expect((await apptRow()).status).toBe("pending_confirmation");
  });

  it("'2' pede para remarcar sem mexer no horário e recebe a mesma resposta", async () => {
    await reopen("confirmed");
    sent.length = 0;
    expect(await handleInbound(msg("m4", "2"), deps)).toMatchObject({ intent: "reschedule" });
    expect((await apptRow()).status).toBe("reschedule_requested");
    expect(sent[0]).toContain("Recebi seu pedido para remarcar o horário de amanhã às 10:00");
  });

  it("aviso enviado com a ordem antiga (2 Cancelar): o '2' continua sendo cancelar", async () => {
    await reopen();
    sent.length = 0;
    await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, created_at)
      values (${T}, ${C}, ${A}, 'out', 'reminder', ${"Oi!\n\nResponda com o número:\n1 - Confirmo\n2 - Cancelar\n3 - Reagendar"}, ${new Date(now.getTime() - 60_000).toISOString()})`;
    expect(await handleInbound(msg("lg1", "2"), deps)).toMatchObject({ intent: "cancel", appointmentId: A });
    expect(sent[0]).toContain("Recebi seu pedido para cancelar");
    await admin`delete from messages where appointment_id = ${A} and kind = 'reminder'`;
  });

  it("respostas com texto da dona; desligadas, o pedido vale mas nada é respondido", async () => {
    await reopen();
    sent.length = 0;
    await admin`update tenants set reply_confirm_template = 'Oba, {nome}! Até {dia} às {hora}' where id = ${T}`;
    expect(await handleInbound(msg("rp1", "1"), deps)).toMatchObject({ intent: "confirm" });
    expect(sent[0]).toBe("+5511987655555|Oba, Bia! Até amanhã às 10:00");
    await reopen();
    sent.length = 0;
    await admin`update tenants set reply_notice = false where id = ${T}`;
    expect(await handleInbound(msg("rp2", "1"), deps)).toMatchObject({ intent: "confirm" });
    expect((await apptRow()).status).toBe("confirmed");
    expect(sent).toHaveLength(0);
    await admin`update tenants set reply_notice = true, reply_confirm_template = null where id = ${T}`;
  });

  it("a dona escreveu depois do lembrete: '2' ou 'sim' respondem a ela, não mexem no horário", async () => {
    await reopen();
    sent.length = 0;
    const later = new Date(now.getTime() + 10 * 60_000).toISOString();
    await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
      values (${T}, ${C}, 'out', 'phone', 'Quantas unhas vamos fazer?', ${later})`;
    for (const [id, text] of [
      ["d1", "2"],
      ["d2", "sim"],
      ["d3", "não posso falar agora"],
    ])
      expect(await handleInbound(msg(id, text), deps), text).toEqual({
        handled: true,
        intent: null,
        appointmentId: null,
      });
    expect((await apptRow()).status).toBe("pending_confirmation");
    expect(sent).toHaveLength(0);
    // Entra na conversa como mensagem normal
    const rows = await admin`select intent from messages where external_id in ('d1','d2','d3')`;
    expect(rows.map((r) => r.intent)).toEqual([null, null, null]);
  });

  it("2º lembrete depois da conversa com a dona reabre a resposta por número", async () => {
    await reopen();
    sent.length = 0;
    const nudge = new Date(now.getTime() + 20 * 60_000).toISOString();
    await admin`update appointments set nudge_sent_at = ${nudge} where id = ${A}`;
    expect(await handleInbound(msg("d4", "1"), { ...deps, now: new Date(now.getTime() + 25 * 60_000) })).toMatchObject({
      intent: "confirm",
    });
    await admin`update appointments set nudge_sent_at = null where id = ${A}`;
    await admin`delete from messages where external_id like 'd%' or kind = 'phone' and body = 'Quantas unhas vamos fazer?'`;
  });

  it("eco do próprio lembrete gravado como 'phone' logo após o envio não atrapalha", async () => {
    await reopen();
    sent.length = 0;
    const echo = new Date(now.getTime() + 5_000).toISOString();
    await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
      values (${T}, ${C}, 'out', 'phone', 'Oi Bia! Lembrete do seu horário', ${echo})`;
    expect(await handleInbound(msg("d5", "1"), deps)).toMatchObject({ intent: "confirm", appointmentId: A });
    await admin`delete from messages where external_id = 'd5' or body = 'Oi Bia! Lembrete do seu horário'`;
  });

  it("de 21h às 6h confirma na hora, mas a resposta à cliente fica guardada e sai às 6h", async () => {
    const { sendPendingReplies } = await import("@/features/messaging/pending");
    const { withTenant } = await import("@/db/client");
    await reopen();
    sent.length = 0;
    quiet.on = true;
    try {
      expect(await handleInbound(msg("n1", "1"), deps)).toMatchObject({ intent: "confirm" });
      expect((await apptRow()).status).toBe("confirmed");
      expect(sent).toHaveLength(0);
      const wa = port();
      expect(await withTenant(T, (tx) => sendPendingReplies(tx, wa, now))).toMatchObject({ sent: 0 });
    } finally {
      quiet.on = false;
    }
    // Guarda só o pedido; o texto sai montado às 6h do dia do horário ("hoje", não "amanhã")
    expect((await admin`select pending_reply from appointments where id = ${A}`)[0].pending_reply).toBe("@confirm");
    const six = new Date("2026-11-11T09:00:00Z");
    expect(await withTenant(T, (tx) => sendPendingReplies(tx, port(), six))).toMatchObject({ sent: 1 });
    const body = "Prontinho! Seu horário de hoje às 10:00 está confirmado.";
    expect(sent).toEqual([`+5511987655555|${body}`]);
    expect((await admin`select pending_reply from appointments where id = ${A}`)[0].pending_reply).toBeNull();
    expect(
      (
        await admin`select count(*)::int as n from messages where kind = 'auto_reply' and body = ${body} and external_id = ${"ack" + ackSeq}`
      )[0].n,
    ).toBe(1);
  });

  it("resposta guardada não sai se o horário mudou de estado até as 6h", async () => {
    const { sendPendingReplies } = await import("@/features/messaging/pending");
    const { withTenant } = await import("@/db/client");
    await reopen();
    sent.length = 0;
    quiet.on = true;
    try {
      expect(await handleInbound(msg("n2", "1"), deps)).toMatchObject({ intent: "confirm" });
    } finally {
      quiet.on = false;
    }
    // A dona mudou o estado de madrugada (ex.: a cliente pediu para remarcar por outro caminho)
    await admin`update appointments set status = 'reschedule_requested' where id = ${A}`;
    expect(await withTenant(T, (tx) => sendPendingReplies(tx, port(), now))).toMatchObject({ sent: 0 });
    expect(sent).toHaveLength(0);
    expect((await admin`select pending_reply from appointments where id = ${A}`)[0].pending_reply).toBeNull();
  });

  it("texto livre não recebe resposta automática nenhuma", async () => {
    sent.length = 0;
    expect(await handleInbound(msg("f1", "Oi! Vocês fazem unha de fibra?"), deps)).toMatchObject({
      handled: true,
      intent: null,
    });
    expect(sent).toHaveLength(0);
  });

  describe("resposta citando uma mensagem e mais de um horário em aberto", () => {
    let A2: string;
    const reset = async () => {
      sent.length = 0;
      await admin`delete from messages where external_id like 'q%' or external_id like 'out-%'`;
      await admin`update appointments set reply_at = null, ai_handoff_at = null, status = 'pending_confirmation',
        reminder_sent_at = ${now.toISOString()} where id = ${A}`;
    };
    const out = (id: string, kind: string, appt: string | null) =>
      admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, external_id, created_at)
        values (${T}, ${C}, ${appt}, 'out', ${kind}, 'x', ${id}, ${now.toISOString()})`;

    beforeAll(async () => {
      const [{ id: S }] = await admin`select id from services where tenant_id = ${T} limit 1`;
      [{ id: A2 }] =
        await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,reminder_sent_at)
        values (${T},${C},${S},'2026-11-12T14:00:00Z','2026-11-12T15:00:00Z',10000,'pending_confirmation',${now.toISOString()}) returning id`;
    });
    afterAll(async () => {
      await admin`delete from appointments where id = ${A2}`;
      await admin`delete from messages where external_id like 'q%' or external_id like 'out-%'`;
    });

    it("citando a confirmação do agendamento ('esse link não dá'), é conversa com a dona: nada muda, nada sai", async () => {
      await reset();
      await out("out-booking", "auto_reply", A);
      for (const [id, text] of [
        ["q1", "Esse link nao da"],
        ["q2", "2"],
        ["q3", "1"],
      ])
        expect(await handleInbound(msg(id, text, { quotedId: "out-booking" }), deps), text).toEqual({
          handled: true,
          intent: null,
          appointmentId: null,
        });
      expect(sent).toHaveLength(0);
      const rows = await admin`select status from appointments where id in (${A}, ${A2})`;
      expect(rows.map((r) => r.status)).toEqual(["pending_confirmation", "pending_confirmation"]);
    });

    it("dois lembretes em aberto sem citação: não escolhe nenhum, a dona decide", async () => {
      await reset();
      expect(await handleInbound(msg("q4", "1"), deps)).toEqual({ handled: true, intent: null, appointmentId: null });
      expect(sent).toHaveLength(0);
      expect((await apptRow()).status).toBe("pending_confirmation");
    });

    it("citando o lembrete de um dos horários, a resposta vale para aquele horário", async () => {
      await reset();
      await out("out-rem2", "reminder", A2);
      expect(await handleInbound(msg("q5", "1", { quotedId: "out-rem2" }), deps)).toEqual({
        handled: true,
        intent: "confirm",
        appointmentId: A2,
      });
      expect((await admin`select status from appointments where id = ${A2}`)[0].status).toBe("confirmed");
      expect((await apptRow()).status).toBe("pending_confirmation");
    });

    it("citando um lembrete antigo de horário que foi remarcado depois, não aplica nada", async () => {
      await reset();
      await out("out-old", "reminder", A);
      // Remarcado: o lembrete novo (ou nenhum) é mais recente que o citado
      await admin`update appointments set reminder_sent_at = ${new Date(now.getTime() + 60_000).toISOString()} where id = ${A}`;
      expect(await handleInbound(msg("q6", "1", { quotedId: "out-old" }), deps)).toMatchObject({ intent: null });
      expect((await apptRow()).status).toBe("pending_confirmation");
    });
  });

  describe("com a IA ligada (modelo simulado)", () => {
    let verdict: { intent: string; confidence: number; preference?: boolean } | null;
    const ai = {
      ...deps,
      now: new Date(),
      classify: async () => verdict as never,
    };
    const fresh = async () => {
      await admin`delete from messages where kind in ('auto_reply','phone')`;
      // Horário sempre no futuro, já que aqui o "agora" é o relógio real
      await admin`update appointments set reply_at = null, ai_handoff_at = null, status = 'pending_confirmation',
        reminder_sent_at = now(), starts_at = now() + interval '1 day', ends_at = now() + interval '1 day 1 hour' where id = ${A}`;
      sent.length = 0;
    };
    const handoffAt = async () =>
      (await admin`select ai_handoff_at from appointments where id = ${A}`)[0].ai_handoff_at;
    let n = 0;
    const m = (text: string, over: object = {}) => msg(`ai${++n}`, text, over);

    it("desligada, a mensagem que as regras não entendem não recebe resposta", async () => {
      // Ligada por padrão desde a 0022; o interruptor saiu de Ajustes, mas a coluna ainda é respeitada
      await admin`update tenants set ai_enabled = false where id = ${T}`;
      await fresh();
      verdict = { intent: "confirm", confidence: 1 };
      await handleInbound(m("pode contar comigo, até amanhã"), ai);
      expect(sent).toHaveLength(0);
      expect((await apptRow()).status).toBe("pending_confirmation");
    });

    it("com certeza alta confirma sozinha e agradece", async () => {
      await admin`update tenants set ai_enabled = true where id = ${T}`;
      await fresh();
      verdict = { intent: "confirm", confidence: 0.95 };
      expect(await handleInbound(m("pode contar comigo, até amanhã"), ai)).toMatchObject({ intent: "confirm" });
      expect((await apptRow()).status).toBe("confirmed");
      expect(sent[0]).toMatch(/Seu horário de amanhã às \d{2}:\d{2} está confirmado/);
    });

    it("depois de respondido, texto livre é conversa (caso real: lista de contas 1 h depois); o número ainda corrige", async () => {
      sent.length = 0;
      verdict = { intent: "cancel", confidence: 1 };
      // Já respondida, a conversa não volta para a IA: só o pedido claro em palavras ou o número mudam a resposta
      expect(await handleInbound(m("qual o endereço mesmo?"), ai)).toMatchObject({ intent: null });
      expect(await handleInbound(m("Contas dezembro\n\n100 gasolina\n61 akai\n160,55"), ai)).toMatchObject({
        intent: null,
      });
      expect(sent).toHaveLength(0);
      expect((await apptRow()).status).toBe("confirmed");
      expect(await handleInbound(m("2"), ai)).toMatchObject({ intent: "reschedule" });
      expect((await apptRow()).status).toBe("reschedule_requested");
    });

    it("confirmou e mudou de ideia em palavras: vira pedido para a dona, sem IA e sem cancelar o horário", async () => {
      for (const [text, intent] of [
        ["ops, errei, preciso remarcar", "reschedule"],
        ["na verdade não vou conseguir ir", "cancel"],
      ] as const) {
        await fresh();
        verdict = { intent: "confirm", confidence: 0.95 };
        await handleInbound(m("pode contar comigo, até amanhã"), ai);
        expect((await apptRow()).status).toBe("confirmed");
        expect(await handleInbound(m(text), ai)).toMatchObject({ intent });
        expect((await apptRow()).status).toBe("reschedule_requested");
      }
    });

    it("confirmou e mudou de ideia depois de 2 h: a mensagem fica na conversa, sem mexer no horário", async () => {
      await fresh();
      verdict = { intent: "confirm", confidence: 0.95 };
      await handleInbound(m("pode contar comigo, até amanhã"), ai);
      await admin`update appointments set reply_at = now() - interval '3 hours' where id = ${A}`;
      expect(await handleInbound(m("preciso remarcar"), ai)).toMatchObject({ intent: null });
      expect((await apptRow()).status).toBe("confirmed");
    });

    it("IA com certeza de reagendar: vira pedido e a resposta pergunta o dia de preferência", async () => {
      await fresh();
      verdict = { intent: "reschedule", confidence: 0.95, preference: false };
      expect(await handleInbound(m("não vou conseguir ir"), ai)).toMatchObject({
        intent: "reschedule",
        appointmentId: A,
      });
      expect((await apptRow()).status).toBe("reschedule_requested");
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("Tem algum dia ou horário de preferência?");
    });

    it("depois da resposta de reagendar, o dia que ela quer é lido pela regra, guardado e vai para a dona, sem IA", async () => {
      // Ela pediu para remarcar agora há pouco (a resposta com a pergunta de data já saiu)
      await fresh();
      await admin`update appointments set status = 'reschedule_requested', reply_at = ${ai.now.toISOString()} where id = ${A}`;
      const calls = vi.fn(async () => ({ intent: "confirm", confidence: 1 }) as never);
      const extract = vi.fn(async () => null);
      expect(await handleInbound(m("sábado 14h"), { ...ai, classify: calls, extractDate: extract })).toMatchObject({
        intent: null,
      });
      expect(calls).not.toHaveBeenCalled();
      expect(extract).not.toHaveBeenCalled();
      // Uma vez só: "Anotado" com o dia lido; quem decide o horário é a responsável
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatch(/\|Anotado: sábado, \d{2}\/\d{2}, às 14:00\. Vou verificar a agenda/);
      const [row] = await admin`select status, reschedule_pref_date, reschedule_pref_time from appointments where id = ${A}`;
      expect(row.status).toBe("reschedule_requested");
      expect(row.reschedule_pref_time).toBe("14:00");
      expect(row.reschedule_pref_date).not.toBeNull();
      expect(await handoffAt()).not.toBeNull();
      // Também depois das 2 h da correção (ainda dentro das 12 h): a dona lê; o novo dia é guardado, sem 2º "Anotado"
      await admin`update appointments set ai_handoff_at = null where id = ${A}`;
      const later = { ...ai, classify: calls, extractDate: extract, now: new Date(Date.now() + 3 * 3_600_000) };
      expect(await handleInbound(m("ou domingo de manhã"), later)).toMatchObject({ intent: null });
      expect(calls).not.toHaveBeenCalled();
      expect(sent).toHaveLength(1);
      expect((await admin`select reschedule_pref_period from appointments where id = ${A}`)[0].reschedule_pref_period).toBe(
        "manha",
      );
      expect(await handoffAt()).not.toBeNull();
      // Até 2 h, o número continua corrigindo a resposta ("ops, é 1")
      expect(await handleInbound(m("1"), { ...ai, classify: calls })).toMatchObject({ intent: "confirm" });
      expect((await apptRow()).status).toBe("confirmed");
      expect(calls).not.toHaveBeenCalled();
    });

    it("pedido de remarcar e a dona escreveu nas últimas 12 h: a mensagem seguinte fica só na conversa", async () => {
      await fresh();
      // A dona falou com a cliente antes do pedido (depois dele, a mensagem já seria conversa com ela)
      await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
        values (${T}, ${C}, 'out', 'phone', 'Oi Bia!', ${new Date(ai.now.getTime() - 3_600_000).toISOString()})`;
      await admin`update appointments set status = 'reschedule_requested', reply_at = ${ai.now.toISOString()} where id = ${A}`;
      const calls = vi.fn(async () => ({ intent: "confirm", confidence: 1 }) as never);
      expect(await handleInbound(m("sábado 14h"), { ...ai, classify: calls })).toMatchObject({ intent: null });
      expect(calls).not.toHaveBeenCalled();
      expect(sent).toHaveLength(0);
      expect(await handoffAt()).toBeNull();
      expect((await apptRow()).status).toBe("reschedule_requested");
    });

    it("IA com certeza de cancelar: vira pedido (reschedule_requested), o horário não é cancelado", async () => {
      await fresh();
      verdict = { intent: "cancel", confidence: 0.95, preference: false };
      expect(await handleInbound(m("preciso cancelar"), ai)).toMatchObject({ intent: "cancel", appointmentId: A });
      expect((await apptRow()).status).toBe("reschedule_requested");
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("Recebi seu pedido para cancelar");
    });

    it("reagendar já com o dia de preferência: vira pedido, nada é respondido e a dona é avisada", async () => {
      await fresh();
      verdict = { intent: "reschedule", confidence: 0.93, preference: true };
      expect(await handleInbound(m("pode ser sábado à tarde?"), ai)).toMatchObject({ intent: "reschedule" });
      expect((await apptRow()).status).toBe("reschedule_requested");
      // Sem a pergunta de data: só o "Anotado" com o que ela pediu
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatch(/\|Anotado: sábado, \d{2}\/\d{2}, à tarde\./);
      expect(await handoffAt()).not.toBeNull();
    });

    it("modelo falhou (null): a regra de hoje entende o 'confirmo'", async () => {
      await fresh();
      verdict = null;
      expect(await handleInbound(m("confirmo"), ai)).toMatchObject({ intent: "confirm", appointmentId: A });
      expect((await apptRow()).status).toBe("confirmed");
      expect(sent[0]).toMatch(/Seu horário de amanhã às \d{2}:\d{2} está confirmado/);
    });

    it("IA sem certeza para aplicar: a regra de palavras decide como hoje; sem regra, a dona é avisada", async () => {
      for (const [text, v] of [
        ["ok", { intent: "confirm", confidence: 0.85 }],
        ["👍", { intent: "other", confidence: 0.6 }],
      ] as const) {
        await fresh();
        verdict = v;
        expect(await handleInbound(m(text), ai), text).toMatchObject({ intent: "confirm", appointmentId: A });
        expect((await apptRow()).status, text).toBe("confirmed");
        expect(sent[0], text).toMatch(/Seu horário de amanhã às \d{2}:\d{2} está confirmado/);
      }
      await fresh();
      verdict = { intent: "other", confidence: 0.7 };
      expect(await handleInbound(m("não sei se vou"), ai)).toMatchObject({ intent: null });
      expect((await apptRow()).status).toBe("pending_confirmation");
      expect(sent).toHaveLength(0);
      expect(await handoffAt()).not.toBeNull();
    });

    it("regra de reserva responde como hoje: o teto de 3 respostas em 24 h vale só para o que a IA decide", async () => {
      await fresh();
      for (let i = 0; i < 3; i++)
        await admin`insert into messages (tenant_id, client_id, direction, kind, body) values (${T}, ${C}, 'out', 'auto_reply', 'x')`;
      verdict = null;
      expect(await handleInbound(m("confirmo"), ai)).toMatchObject({ intent: "confirm", appointmentId: A });
      expect((await apptRow()).status).toBe("confirmed");
      expect(sent).toHaveLength(1);
    });

    it("IA viu o dia de preferência sem certeza e a regra entende remarcar: sem pergunta de data, a dona é avisada", async () => {
      await fresh();
      verdict = { intent: "reschedule", confidence: 0.8, preference: true };
      expect(await handleInbound(m("quero remarcar pra sábado"), ai)).toMatchObject({
        intent: "reschedule",
        appointmentId: A,
      });
      expect((await apptRow()).status).toBe("reschedule_requested");
      // Sem a pergunta de data: só o "Anotado" com o dia lido pela regra
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatch(/\|Anotado: sábado, \d{2}\/\d{2}\. /);
      expect(await handoffAt()).not.toBeNull();
    });

    it("número respondendo a aviso antigo com menu ('2 - Cancelar'): vale a regra, sem IA", async () => {
      await fresh();
      await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, created_at)
        values (${T}, ${C}, ${A}, 'out', 'reminder', ${"Oi!\n\nResponda com o número:\n1 - Confirmo\n2 - Cancelar\n3 - Reagendar"}, now() - interval '1 minute')`;
      const calls = vi.fn(async () => ({ intent: "confirm", confidence: 1 }) as never);
      expect(await handleInbound(m("2"), { ...ai, classify: calls })).toMatchObject({
        intent: "cancel",
        appointmentId: A,
      });
      expect(calls).not.toHaveBeenCalled();
      expect((await apptRow()).status).toBe("reschedule_requested");
      expect(sent[0]).toContain("Recebi seu pedido para cancelar");
      await admin`delete from messages where appointment_id = ${A} and kind = 'reminder'`;
    });

    it("guarda só a possível resposta não entendida (sem telefone), para o dono rotular", async () => {
      await admin`delete from unclear_replies`;
      await fresh();
      verdict = { intent: "cancel", confidence: 0.6 };
      await handleInbound(m("acho melhor deixar pra outra semana viu"), ai);
      await fresh();
      verdict = { intent: "other", confidence: 0.9 };
      await handleInbound(m("vocês trabalham no sábado?"), ai);
      // Não guarda: lista longa, áudio, confirmação aplicada
      await fresh();
      await handleInbound(m("Contas dezembro\n\nCartão dia 1\n124,95\n455,81\n100 gasolina"), ai);
      await handleInbound(m("[áudio]", { media: true }), ai);
      await fresh();
      verdict = { intent: "confirm", confidence: 0.95 };
      await handleInbound(m("pode contar comigo, até amanhã"), ai);
      const rows = await admin`select client_id, appointment_id, question, body, ai_intent, decision, label
        from unclear_replies order by created_at`;
      expect(rows).toEqual([
        {
          client_id: C,
          appointment_id: A,
          question: "reminder",
          body: "acho melhor deixar pra outra semana viu",
          ai_intent: "cancel",
          decision: "guess",
          label: null,
        },
        {
          client_id: C,
          appointment_id: A,
          question: "reminder",
          body: "vocês trabalham no sábado?",
          ai_intent: "other",
          decision: "alerted",
          label: null,
        },
      ]);
      // A dona na conversa: não guarda
      await admin`delete from unclear_replies`;
      await fresh();
      await handleInbound(m("Oi Bia, tudo bem?", { fromMe: true }), ai);
      verdict = { intent: "other", confidence: 1 };
      await handleInbound(m("tudo sim e vc?"), ai);
      expect(await admin`select 1 from unclear_replies`).toHaveLength(0);
    });

    it("outro assunto, erro do modelo ou áudio logo após o lembrete: nenhuma resposta; a dona é avisada uma vez", async () => {
      for (const [text, v, over] of [
        ["vocês trabalham no sábado?", { intent: "other", confidence: 0.99 }, {}],
        ["vou me atrasar uns minutinhos", null, {}],
        ["[áudio]", { intent: "confirm", confidence: 1 }, { media: true }],
      ] as const) {
        await fresh();
        verdict = v as never;
        await handleInbound(m(text, over), ai);
        expect(sent, text).toHaveLength(0);
        expect(await handoffAt(), text).not.toBeNull();
        expect((await apptRow()).status).toBe("pending_confirmation");
      }
    });

    it("fica quieta se a dona escreveu pelo celular nas últimas 12h", async () => {
      await fresh();
      await handleInbound(m("Oi Bia, tudo bem?", { fromMe: true }), ai);
      verdict = { intent: "confirm", confidence: 1 };
      await handleInbound(m("pode contar comigo, até amanhã"), ai);
      expect(sent).toHaveLength(0);
      expect((await apptRow()).status).toBe("pending_confirmation");
    });

    it("no máximo 3 respostas automáticas por cliente em 24h", async () => {
      await fresh();
      for (let i = 0; i < 3; i++)
        await admin`insert into messages (tenant_id, client_id, direction, kind, body) values (${T}, ${C}, 'out', 'auto_reply', 'x')`;
      verdict = { intent: "other", confidence: 1 };
      await handleInbound(m("vocês trabalham no sábado?"), ai);
      expect(sent).toHaveLength(0);
    });

    it("teto de custo: o modelo lê no máximo 3 mensagens da cliente por lembrete", async () => {
      await fresh();
      await admin`delete from messages where client_id = ${C} and direction = 'in'`;
      const calls = vi.fn(async () => ({ intent: "other", confidence: 1 }) as never);
      const counted = { ...ai, classify: calls };
      for (const t of ["hmm", "deixa eu ver", "talvez", "vou checar"]) await handleInbound(m(t), counted);
      expect(calls).toHaveBeenCalledTimes(3);
      expect((await apptRow()).status).toBe("pending_confirmation");
    });
  });

  describe("pedido de remarcar e a mensagem seguinte (o dia que ela quer)", () => {
    const t0 = now;
    const at = (min: number) => new Date(t0.getTime() + min * 60_000);
    let k = 0;
    const fm = (text: string) => msg(`fu${++k}`, text);
    /** Horário em reschedule_requested desde `replyAt`, sem aviso à dona nem resposta guardada. */
    const asked = async (replyAt: Date) => {
      await admin`delete from messages where client_id = ${C} and kind in ('auto_reply', 'phone', 'manual')`;
      await admin`update appointments set status = 'reschedule_requested', reply_at = ${replyAt.toISOString()},
        ai_handoff_at = null, pending_reply = null, nudge_sent_at = null, reminder_sent_at = ${at(-60).toISOString()},
        starts_at = '2026-11-11T13:00:00Z', ends_at = '2026-11-11T14:00:00Z' where id = ${A}`;
      sent.length = 0;
    };
    const handoff = async () => (await admin`select ai_handoff_at from appointments where id = ${A}`)[0].ai_handoff_at;

    it("as mensagens da continuação ficam ligadas ao horário e o dia pedido é guardado", async () => {
      await asked(t0);
      await admin`delete from messages where client_id = ${C} and direction = 'in'`;
      await admin`update appointments set reschedule_pref_date = null, reschedule_pref_time = null,
        reschedule_pref_period = null, reschedule_pref_at = null where id = ${A}`;
      await handleInbound(fm("Desculpa"), { ...deps, now: at(3) });
      await handleInbound(fm("Pode ser quinta feira?"), { ...deps, now: at(5) });
      const rows = await admin`select body, appointment_id from messages where client_id = ${C} and direction = 'in' order by created_at, id`;
      expect(rows.map((r) => r.appointment_id)).toEqual([A, A]);
      expect(
        (await admin`select reschedule_pref_date::text as d from appointments where id = ${A}`)[0].d,
      ).not.toBeNull();
    });

    it("pedido à noite e o dia logo depois: a pergunta guardada não sai às 6h; a dona é avisada", async () => {
      const { sendPendingReplies } = await import("@/features/messaging/pending");
      const { withTenant } = await import("@/db/client");
      await reopen();
      await admin`update appointments set ai_handoff_at = null, pending_reply = null, starts_at = '2026-11-11T13:00:00Z',
        ends_at = '2026-11-11T14:00:00Z', reminder_sent_at = ${at(-60).toISOString()} where id = ${A}`;
      await admin`delete from messages where client_id = ${C} and kind in ('auto_reply', 'phone', 'manual')`;
      sent.length = 0;
      quiet.on = true;
      try {
        expect(await handleInbound(fm("quero remarcar"), { ...deps, now: t0 })).toMatchObject({ intent: "reschedule" });
        expect((await admin`select pending_reply from appointments where id = ${A}`)[0].pending_reply).toBe(
          "@reschedule",
        );
        expect(await handleInbound(fm("pode ser sábado 14h?"), { ...deps, now: at(1) })).toMatchObject({
          intent: null,
        });
      } finally {
        quiet.on = false;
      }
      expect((await apptRow()).status).toBe("reschedule_requested");
      expect(await handoff()).not.toBeNull();
      expect((await admin`select pending_reply from appointments where id = ${A}`)[0].pending_reply).toBeNull();
      expect(await withTenant(T, (tx) => sendPendingReplies(tx, port(), at(9 * 60)))).toMatchObject({
        sent: 0,
      });
      expect(sent).toHaveLength(0);
    });

    it("a janela conta de quando a pergunta de data saiu (às 6h), não do pedido feito à noite", async () => {
      await asked(t0);
      // A pergunta guardada saiu 8 h depois do pedido
      await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, created_at)
        values (${T}, ${C}, ${A}, 'out', 'auto_reply', 'Tem algum dia ou horário de preferência?', ${at(8 * 60).toISOString()})`;
      expect(await handleInbound(fm("sábado 14h"), { ...deps, now: at(12 * 60 + 30) })).toMatchObject({ intent: null });
      // O dia foi lido: só o "Anotado" sai para a cliente
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("|Anotado: sábado");
      expect(await handoff()).not.toBeNull();
      // Sem a pergunta das 6h, 12h30 depois do pedido já é conversa
      await asked(t0);
      expect(await handleInbound(fm("sábado 14h"), { ...deps, now: at(12 * 60 + 30) })).toMatchObject({ intent: null });
      expect(await handoff()).toBeNull();
    });

    it("o eco da nossa resposta gravado como 'phone' não cala o aviso à dona", async () => {
      await asked(t0);
      await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, created_at)
        values (${T}, ${C}, ${A}, 'out', 'auto_reply', 'Recebi seu pedido', ${t0.toISOString()})`;
      await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
        values (${T}, ${C}, 'out', 'phone', 'Recebi seu pedido', ${new Date(t0.getTime() + 30_000).toISOString()})`;
      expect(await handleInbound(fm("sábado 14h"), { ...deps, now: at(5) })).toMatchObject({ intent: null });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("|Anotado: sábado");
      expect(await handoff()).not.toBeNull(); // Também o eco da pergunta guardada que saiu às 6h (longe do pedido)
      await asked(t0);
      await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, created_at)
        values (${T}, ${C}, ${A}, 'out', 'auto_reply', 'Tem algum dia?', ${at(8 * 60).toISOString()})`;
      await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
        values (${T}, ${C}, 'out', 'phone', 'Tem algum dia?', ${new Date(at(8 * 60).getTime() + 30_000).toISOString()})`;
      expect(await handleInbound(fm("domingo 10h"), { ...deps, now: at(8 * 60 + 5) })).toMatchObject({ intent: null });
      expect(await handoff()).not.toBeNull();
    });

    it("com a IA desligada no salão, a mensagem seguinte também vai para a dona", async () => {
      await admin`update tenants set ai_enabled = false where id = ${T}`;
      try {
        await asked(t0);
        const calls = vi.fn(async () => ({ intent: "confirm", confidence: 1 }) as never);
        expect(await handleInbound(fm("sábado 14h"), { ...deps, classify: calls, now: at(5) })).toMatchObject({
          intent: null,
        });
        expect(calls).not.toHaveBeenCalled();
        // A regra lê o dia mesmo com a IA desligada
        expect(sent).toHaveLength(1);
        expect(sent[0]).toContain("|Anotado: sábado");
        expect(await handoff()).not.toBeNull();
        expect((await apptRow()).status).toBe("reschedule_requested");
      } finally {
        await admin`update tenants set ai_enabled = true where id = ${T}`;
      }
    });

    it("IA desligada: 'não vou conseguir ir' vira pedido pela regra, sem cancelar o horário", async () => {
      await admin`update tenants set ai_enabled = false where id = ${T}`;
      try {
        await asked(t0);
        await reopen();
        expect(await handleInbound(fm("não vou conseguir ir"), { ...deps, now: at(5) })).toMatchObject({
          intent: "cancel",
          appointmentId: A,
        });
        expect((await apptRow()).status).toBe("reschedule_requested");
        expect(sent[0]).toContain("Recebi seu pedido para cancelar");
      } finally {
        await admin`update tenants set ai_enabled = true where id = ${T}`;
      }
    });
  });
  describe("pedido de cancelar fica marcado e a troca 2 e 3 vale", () => {
    const pushes: { title: string }[] = [];
    const pdeps = {
      ...deps,
      push: { send: async (_s: unknown, p: { title: string }) => void pushes.push(p) },
    };
    let n = 0;
    const m = (text: string) => msg(`cx${++n}`, text);
    const state = async () =>
      (await admin`select status, cancel_asked_at from appointments where id = ${A}`)[0];
    const intents = async () =>
      (await admin`select intent from messages where client_id = ${C} and direction = 'in' order by created_at, id`).map(
        (r) => r.intent,
      );
    const fresh = async () => {
      sent.length = 0;
      pushes.length = 0;
      await admin`delete from messages where client_id = ${C}`;
      await admin`update appointments set status = 'pending_confirmation', reply_at = null, cancel_asked_at = null,
        ai_handoff_at = null, reminder_sent_at = ${now.toISOString()} where id = ${A}`;
      await admin`delete from push_subscriptions where tenant_id = ${T}`;
    };

    it("'3' ao lembrete grava cancel_asked_at e a mensagem fica como cancelar", async () => {
      await fresh();
      expect(await handleInbound(m("3"), pdeps)).toMatchObject({ intent: "cancel", appointmentId: A });
      const s = await state();
      expect(s.status).toBe("reschedule_requested");
      expect(s.cancel_asked_at).not.toBeNull();
      expect(await intents()).toEqual(["cancel"]);
    });

    it("'2' e depois '3' dentro de 2 h troca para cancelar", async () => {
      await fresh();
      await handleInbound(m("2"), pdeps);
      expect((await state()).cancel_asked_at).toBeNull();
      const later = { ...pdeps, now: new Date(now.getTime() + 20 * 60_000) };
      expect(await handleInbound(m("3"), later)).toMatchObject({ intent: "cancel", appointmentId: A });
      expect((await state()).cancel_asked_at).not.toBeNull();
      expect(await intents()).toEqual(["reschedule", "cancel"]);
      expect(sent.at(-1)).toContain("Recebi seu pedido para cancelar");
    });

    it("'3' e depois '2' volta para remarcar e limpa o cancel_asked_at", async () => {
      await fresh();
      await handleInbound(m("3"), pdeps);
      const later = { ...pdeps, now: new Date(now.getTime() + 20 * 60_000) };
      expect(await handleInbound(m("2"), later)).toMatchObject({ intent: "reschedule", appointmentId: A });
      const s = await state();
      expect(s.status).toBe("reschedule_requested");
      expect(s.cancel_asked_at).toBeNull();
      expect(await intents()).toEqual(["cancel", "reschedule"]);
    });

    it("'3' e depois '1' confirma e limpa", async () => {
      await fresh();
      await handleInbound(m("3"), pdeps);
      const later = { ...pdeps, now: new Date(now.getTime() + 20 * 60_000) };
      expect(await handleInbound(m("1"), later)).toMatchObject({ intent: "confirm", appointmentId: A });
      const s = await state();
      expect(s.status).toBe("confirmed");
      expect(s.cancel_asked_at).toBeNull();
    });
  });
});
