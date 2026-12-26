// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

// Push falso: nenhum aviso sai para a rede
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => ({ send: async () => {} }) }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const HOUR = 3_600_000;
const PHONE = "+5511999990001";
const DIGITS = "5511999990001";

const ENV: Record<string, string> = {
  BETTER_AUTH_SECRET: "segredo-de-teste-para-cifrar-0123456789",
  BILLING_ENABLED: "true",
  WHATSAPP_GUPSHUP_ENABLED: "1",
  GUPSHUP_PARTNER_TOKEN: "geral-falso",
};

type Salon = { id: string; client: string; appId: string; wabaId: string; pn: string; secret: string };

d("webhook da Gupshup (Postgres real, sem rede)", () => {
  let admin: ReturnType<typeof postgres>;
  let POST: typeof import("@/app/api/whatsapp/gupshup/webhook/route").POST;
  let SALON_HEADER: string;
  let SECRET_HEADER: string;
  let usage: typeof import("@/features/messaging/usage");
  let writeToken: typeof import("@/features/google/token-crypto").writeToken;
  const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  const fetchFake = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
  let ackSeq = 0;

  beforeAll(async () => {
    assertTestDatabase();
    Object.assign(process.env, ENV);
    ({ POST } = await import("@/app/api/whatsapp/gupshup/webhook/route"));
    ({ SALON_HEADER, SECRET_HEADER } = await import("@/features/messaging/gupshup-webhook"));
    usage = await import("@/features/messaging/usage");
    ({ writeToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  }, 30_000);
  beforeEach(async () => {
    // Só a resposta automática pode sair, e ela é respondida aqui: nenhum teste chega à rede
    fetchFake.mockReset().mockImplementation(async () => Response.json({ messages: [{ id: `gs-ack-${++ackSeq}` }] }));
    vi.stubGlobal("fetch", fetchFake);
    process.env.WHATSAPP_GUPSHUP_ENABLED = "1";
    await admin`truncate tenants cascade`;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    for (const [k, v] of Object.entries(before))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  /** Salão conectado, com assinatura ativa e uma cliente (o mesmo telefone em todos os salões). */
  const salon = async (tag: "a" | "b", { disconnected = false } = {}): Promise<Salon> => {
    const s = { appId: `app-${tag}`, wabaId: `waba-${tag}`, pn: `pn-${tag}`, secret: `segredo-do-salao-${tag}` };
    const [{ id }] = await admin`insert into tenants (name, plan, whatsapp_provider)
      values (${`Studio ${tag}`}, 'empresa', 'gupshup') returning id`;
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${id}, 'empresa_2_3', 'month', 'active', 9990)`;
    await admin`insert into whatsapp_gupshup_accounts
      (tenant_id, app_id, waba_id, phone_number_id, webhook_secret, app_token, app_token_expires_at, connected_at, disconnected_at)
      values (${id}, ${s.appId}, ${s.wabaId}, ${s.pn}, ${await writeToken(s.secret)}, ${await writeToken("sk_app")},
        ${new Date(Date.now() + 20 * HOUR)}, ${new Date()}, ${disconnected ? new Date() : null})`;
    const [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164)
      values (${id}, 'Bia', ${PHONE}) returning id`;
    return { id, client, ...s };
  };

  /** Envio já gravado (mensagem e saldo), com o id que a Gupshup devolveu. */
  const sentNotice = async (s: Salon, gsId: string, appointmentId: string | null = null) => {
    await admin`insert into messages (tenant_id, client_id, appointment_id, direction, kind, body, external_id, delivery, created_at)
      values (${s.id}, ${s.client}, ${appointmentId}, 'out', ${appointmentId ? "reminder" : "manual"}, 'Aviso', ${gsId},
        'sent', ${new Date(Date.now() - HOUR / 2)})`;
    await admin`insert into wa_usage (tenant_id, kind, units, franchise, status, external_id)
      values (${s.id}, 'notice', 1, 1200, 'sent', ${gsId})`;
  };

  /** Horários com lembrete aberto, cada um daqui a tantos dias. */
  const openReminders = async (s: Salon, ...daysAhead: number[]) => {
    const [{ id: service }] = await admin`insert into services (tenant_id, name, duration_min, price_cents)
      values (${s.id}, 'Gel', 60, 10000) returning id`;
    const ids: string[] = [];
    for (const days of daysAhead) {
      const start = new Date(Date.now() + days * 24 * HOUR);
      const [{ id }] = await admin`insert into appointments
        (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, reminder_sent_at)
        values (${s.id}, ${s.client}, ${service}, ${start}, ${new Date(start.getTime() + HOUR)}, 10000,
          'pending_confirmation', ${new Date(Date.now() - HOUR)}) returning id`;
      ids.push(id as string);
    }
    return ids;
  };

  const envelope = (s: { appId: string; wabaId: string; pn: string }, value: object, field = "messages") => ({
    gs_app_id: s.appId,
    object: "whatsapp_business_account",
    entry: [{ id: s.wabaId, changes: [{ field, value: { metadata: { phone_number_id: s.pn }, ...value } }] }],
  });
  const text = (id: string, body: string, quoted?: string) => ({
    messages: [{ from: DIGITS, id, type: "text", text: { body }, ...(quoted ? { context: { id: quoted } } : {}) }],
  });
  const status = (s: object) => ({ statuses: [s] });
  const removed = (wabaId: string) => ({
    event: "PARTNER_REMOVED",
    waba_info: { waba_id: wabaId },
    disconnection_info: { reason: "PRIMARY_INACTIVITY" },
  });

  const send = (body: unknown, headers: Record<string, string>) =>
    POST(
      new Request("http://localhost/api/whatsapp/gupshup/webhook", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
  const auth = (s: Salon) => ({ [SALON_HEADER]: s.id, [SECRET_HEADER]: s.secret });
  const post = async (s: Salon, body: unknown) => expect((await send(body, auth(s))).status).toBe(200);

  const conversation = (s: Salon) =>
    admin`select direction, kind, body, external_id, delivery from messages where tenant_id = ${s.id} order by created_at, external_id`;
  const rowsOfUsage = (s: Salon) =>
    admin`select external_id, status from wa_usage where tenant_id = ${s.id} order by external_id`;
  const remaining = async (s: Salon) => (await usage.loadWaBalance(s.id, new Date())).balance.remaining;
  const account = async (s: Salon) =>
    (await admin`select disconnected_at, disconnect_reason from whatsapp_gupshup_accounts where tenant_id = ${s.id}`)[0];
  const stored = async () =>
    (
      await admin`select (select count(*) from messages)::int as messages,
        (select count(*) from whatsapp_gupshup_ids)::int as ids`
    )[0];

  it("sem cabeçalhos, salão que não é uuid, segredo errado ou app de outro salão: 401 e nada gravado", async () => {
    const a = await salon("a");
    const b = await salon("b");
    const event = envelope(a, { ...text("wamid.in", "oi"), ...status({ id: "wamid.1", gs_id: "gs-1", status: "sent" }) });
    const attempts: [unknown, Record<string, string>][] = [
      [event, {}],
      [event, { [SALON_HEADER]: "salao-a", [SECRET_HEADER]: a.secret }],
      [event, { [SALON_HEADER]: a.id, [SECRET_HEADER]: "errado" }],
      [event, { [SALON_HEADER]: a.id, [SECRET_HEADER]: b.secret }],
      [{ ...event, gs_app_id: b.appId }, auth(a)],
    ];
    for (const [body, headers] of attempts) expect((await send(body, headers)).status).toBe(401);
    expect(await stored()).toEqual({ messages: 0, ids: 0 });
  });

  it("chave geral desligada: 200 e nada gravado", async () => {
    const a = await salon("a");
    process.env.WHATSAPP_GUPSHUP_ENABLED = "0";
    await post(a, envelope(a, { ...text("wamid.in", "oi"), ...status({ id: "wamid.1", gs_id: "gs-1", status: "sent" }) }));
    expect(await stored()).toEqual({ messages: 0, ids: 0 });
  });

  it("mensagem de texto vira conversa do salão; o mesmo evento duas vezes grava uma só", async () => {
    const a = await salon("a");
    const b = await salon("b");
    const event = envelope(a, text("wamid.in", "Oi, tudo bem?"));
    await post(a, event);
    await post(a, event);
    expect(await conversation(a)).toEqual([
      { direction: "in", kind: "client", body: "Oi, tudo bem?", external_id: "wamid.in", delivery: null },
    ]);
    expect(await conversation(b)).toEqual([]);
  });

  it("entrega pelo gs_id e '1' citando o wamid confirmam o horário daquele lembrete, não o outro", async () => {
    const a = await salon("a");
    // O citado é o horário mais distante: escolher "o próximo" confirmaria o errado
    const [later, sooner] = await openReminders(a, 3, 2);
    await sentNotice(a, "gs-1", later);
    await sentNotice(a, "gs-2", sooner);

    await post(a, envelope(a, status({ id: "wamid.1", gs_id: "gs-1", status: "delivered" })));
    const deliveries = await admin`select external_id, delivery from messages where tenant_id = ${a.id} order by external_id`;
    expect(deliveries).toEqual([
      { external_id: "gs-1", delivery: "delivered" },
      { external_id: "gs-2", delivery: "sent" },
    ]);

    await post(a, envelope(a, text("wamid.reply", "1", "wamid.1")));
    const after = await admin`select id, status, reply_at is not null as replied from appointments where tenant_id = ${a.id}`;
    expect(Object.fromEntries(after.map((r) => [r.id, [r.status, r.replied]]))).toEqual({
      [later]: ["confirmed", true],
      [sooner]: ["pending_confirmation", false],
    });
  });

  it("'failed' só com gs_id, repetido: o saldo volta uma vez só", async () => {
    const a = await salon("a");
    await sentNotice(a, "gs-1");
    await sentNotice(a, "gs-2");
    const start = await remaining(a);
    const event = envelope(a, status({ gs_id: "gs-1", status: "failed" }));

    await post(a, event);
    expect(await remaining(a)).toBe(start + 1);
    await post(a, event);

    expect(await remaining(a)).toBe(start + 1);
    expect(await rowsOfUsage(a)).toEqual([
      { external_id: "gs-1", status: "released" },
      { external_id: "gs-2", status: "sent" },
    ]);
  });

  it("eco do celular (smb_message_echoes) entra como mensagem da dona", async () => {
    const a = await salon("a");
    const echo = { from: "5511900000000", to: DIGITS, id: "wamid.eco", type: "text", text: { body: "já te respondo" } };
    await post(a, envelope(a, { message_echoes: [echo] }, "smb_message_echoes"));
    expect(await conversation(a)).toEqual([
      { direction: "out", kind: "phone", body: "já te respondo", external_id: "wamid.eco", delivery: null },
    ]);
  });

  it("PARTNER_REMOVED desconecta só a conta do próprio salão; waba de outro salão não muda nada", async () => {
    const a = await salon("a");
    const b = await salon("b");
    const connected = { disconnected_at: null, disconnect_reason: null };

    await post(a, envelope(a, removed(b.wabaId), "account_update"));
    expect(await account(a)).toEqual(connected);
    expect(await account(b)).toEqual(connected);

    await post(a, envelope(a, removed(a.wabaId), "account_update"));
    expect(await account(a)).toEqual({ disconnected_at: expect.any(Date), disconnect_reason: "PRIMARY_INACTIVITY" });
    expect(await account(b)).toEqual(connected);
  });

  it("evento autenticado como A com gs_id e phone_number_id de B não mexe nas mensagens nem no saldo de B", async () => {
    const a = await salon("a");
    const b = await salon("b");
    await sentNotice(b, "gs-b");
    const messagesBefore = await conversation(b);
    const fromB = { appId: a.appId, wabaId: b.wabaId, pn: b.pn };

    await post(a, envelope(fromB, status({ id: "wamid.b", gs_id: "gs-b", status: "delivered" })));
    await post(a, envelope(fromB, status({ gs_id: "gs-b", status: "failed" })));
    await post(a, envelope(fromB, text("wamid.in", "oi")));

    expect(await conversation(b)).toEqual(messagesBefore);
    expect(await rowsOfUsage(b)).toEqual([{ external_id: "gs-b", status: "sent" }]);
    // A mensagem recebida vale para quem se autenticou, não para o dono do phone_number_id
    expect((await conversation(a)).map((m) => m.external_id)).toEqual(["wamid.in"]);
  });

  it("salão desconectado ainda acerta uma falha atrasada", async () => {
    const a = await salon("a", { disconnected: true });
    await sentNotice(a, "gs-1");

    await post(a, envelope(a, status({ gs_id: "gs-1", status: "failed" })));

    expect((await conversation(a))[0].delivery).toBe("failed");
    expect(await rowsOfUsage(a)).toEqual([{ external_id: "gs-1", status: "released" }]);
  });

  it("salão que voltou para a Evolution não trata o que chega; a falha atrasada ainda devolve o saldo", async () => {
    const a = await salon("a");
    await sentNotice(a, "gs-1");
    await admin`update tenants set whatsapp_provider = 'evolution', whatsapp_instance = 'studio-a' where id = ${a.id}`;
    // Com a Evolution configurada, tratar o "SAIR" mandaria a resposta automática pelo outro número
    vi.stubEnv("EVOLUTION_URL", "http://evolution.invalid");
    vi.stubEnv("EVOLUTION_API_KEY", "chave-falsa");
    const sent = await conversation(a);

    await post(a, envelope(a, text("wamid.in", "SAIR")));

    expect(await conversation(a)).toEqual(sent);
    expect((await admin`select opted_out_at from clients where id = ${a.client}`)[0].opted_out_at).toBeNull();
    expect(fetchFake).not.toHaveBeenCalled();

    await post(a, envelope(a, status({ gs_id: "gs-1", status: "failed" })));

    expect((await conversation(a))[0].delivery).toBe("failed");
    expect(await rowsOfUsage(a)).toEqual([{ external_id: "gs-1", status: "released" }]);
  });

  it("citação do wamid do salão B não é traduzida no salão A", async () => {
    const a = await salon("a");
    const b = await salon("b");
    await post(b, envelope(b, status({ id: "wamid.b", gs_id: "gs-b", status: "sent" })));
    // A tem um lembrete com o mesmo gs_id: uma tradução vazada o confirmaria
    const [first, second] = await openReminders(a, 3, 2);
    await sentNotice(a, "gs-b", first);
    await sentNotice(a, "gs-a", second);

    await post(a, envelope(a, text("wamid.reply", "1", "wamid.b")));

    const after = await admin`select status from appointments where tenant_id = ${a.id}`;
    expect(after.map((r) => r.status)).toEqual(["pending_confirmation", "pending_confirmation"]);
  });

  it("o mesmo wamid vale em dois salões e o aviso repetido não falha", async () => {
    const a = await salon("a");
    const b = await salon("b");
    const event = (s: Salon, gsId: string) => envelope(s, status({ id: "wamid.1", gs_id: gsId, status: "delivered" }));

    await post(a, event(a, "gs-a"));
    await post(b, event(b, "gs-b"));
    await post(a, event(a, "gs-a"));

    const pairs = await admin`select tenant_id, gs_id from whatsapp_gupshup_ids where wamid = 'wamid.1' order by gs_id`;
    expect(pairs).toEqual([
      { tenant_id: a.id, gs_id: "gs-a" },
      { tenant_id: b.id, gs_id: "gs-b" },
    ]);
  });

  it("'failed' de envio que só tem linha no saldo (sem mensagem) devolve uma vez", async () => {
    const a = await salon("a");
    await admin`insert into wa_usage (tenant_id, kind, units, franchise, status, external_id)
      values (${a.id}, 'notice', 1, 1200, 'sent', 'gs-solto')`;
    const start = await remaining(a);
    const event = envelope(a, status({ gs_id: "gs-solto", status: "failed" }));

    await post(a, event);
    await post(a, event);

    expect(await remaining(a)).toBe(start + 1);
    expect(await rowsOfUsage(a)).toEqual([{ external_id: "gs-solto", status: "released" }]);
  });
});
