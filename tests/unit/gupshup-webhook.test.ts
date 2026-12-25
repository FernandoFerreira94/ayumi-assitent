// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SALON = "11111111-1111-1111-1111-111111111111";
const m = vi.hoisted(() => ({
  rows: [] as unknown[][],
  saved: [] as unknown[],
  withTenant: vi.fn(),
  handleInbound: vi.fn(),
  applyDeliveries: vi.fn(),
  applyMetaEvents: vi.fn(),
}));

/** Transação falsa: cada consulta devolve a próxima lista de `m.rows`; inserts ficam em `m.saved`. */
const tx = {
  select: () => {
    const where = async () => m.rows.shift() ?? [];
    return { from: () => ({ where, innerJoin: () => ({ where }) }) };
  },
  insert: () => ({ values: (v: unknown) => ({ onConflictDoNothing: async () => void m.saved.push(v) }) }),
};
vi.mock("@/db/client", () => ({ getDb: () => ({}), withTenant: (...a: unknown[]) => m.withTenant(...a) }));
vi.mock("@/features/google/token-crypto", () => ({
  readToken: async (stored: string) => {
    if (stored === "quebrado") throw new Error("decifra");
    return stored;
  },
}));
vi.mock("@/features/messaging/inbound", () => ({ handleInbound: (...a: unknown[]) => m.handleInbound(...a) }));
vi.mock("@/features/messaging/delivery", () => ({ applyDeliveries: (...a: unknown[]) => m.applyDeliveries(...a) }));
vi.mock("@/features/messaging/meta-events", async (original) => ({
  ...(await original<typeof import("@/features/messaging/meta-events")>()),
  applyMetaEvents: (...a: unknown[]) => m.applyMetaEvents(...a),
}));
vi.mock("@/features/messaging/provider", () => ({ loadWaTenant: vi.fn(), messagingForTenant: vi.fn() }));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => null }));
vi.mock("@/features/deposit-proofs/media", () => ({ fetchMedia: vi.fn() }));
vi.mock("@/features/deposit-proofs/read", () => ({ readProof: vi.fn() }));
vi.mock("@/features/messaging/classify", () => ({ classifyReply: vi.fn(), extractDatePref: vi.fn() }));

const { authGupshup, idPairs, SALON_HEADER, SECRET_HEADER } = await import("@/features/messaging/gupshup-webhook");
const { parseMetaWebhook } = await import("@/features/messaging/meta-webhook");
const { POST } = await import("@/app/api/whatsapp/gupshup/webhook/route");

const wrap = (value: Record<string, unknown>) => ({
  gs_app_id: "app-1",
  object: "whatsapp_business_account",
  entry: [{ id: "waba-1", changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN1" }, ...value } }] }],
});
const parse = (value: Record<string, unknown>) => parseMetaWebhook(wrap(value), async () => "T1");

describe("ids da Gupshup no webhook", () => {
  it("o aviso de entrega vale pelo gs_id; sem ele, pelo id", async () => {
    const r = await parse({
      statuses: [
        { id: "wamid.1", gs_id: "gs-1", status: "delivered" },
        { gs_id: "gs-2", status: "failed" },
        { id: "wamid.3", status: "read" },
      ],
    });
    expect(r.deliveries.map((u) => u.externalId)).toEqual(["gs-1", "gs-2", "wamid.3"]);
  });

  it.each([
    ["image", "image/jpeg"],
    ["document", "application/pdf"],
  ])("%s: o anexo aponta para o endereço recebido; sem ele, para o id", async (type, mime) => {
    const url = "https://filemanager.gupshup.io/wa/x";
    const msg = (extra: object) => ({
      messages: [{ from: "5511988887777", id: "wamid.in", type, [type]: { id: "media-1", mime_type: mime, ...extra } }],
    });
    expect((await parse(msg({ url }))).inbound[0].attachment?.externalId).toBe(url);
    expect((await parse(msg({}))).inbound[0].attachment?.externalId).toBe("media-1");
    // Endereço que não é da Gupshup (a Meta também pode mandar `url`): continua valendo o id
    const other = msg({ url: "https://lookaside.fbsbx.com/x" });
    expect((await parse(other)).inbound[0].attachment?.externalId).toBe("media-1");
  });

  it("idPairs: só com os dois ids e diferentes entre si", () => {
    const body = wrap({
      statuses: [
        { id: "wamid.1", gs_id: "gs-1", status: "sent" },
        { gs_id: "gs-2", status: "failed" },
        { id: "wamid.3", status: "read" },
        { id: "igual", gs_id: "igual", status: "read" },
        null,
      ],
    });
    expect(idPairs(body)).toEqual([{ wamid: "wamid.1", gsId: "gs-1" }]);
  });

  it.each([null, "texto", [], {}, { entry: [null] }, { type: "billing-event" }])("idPairs com %j: vazio", (body) => {
    expect(idPairs(body)).toEqual([]);
  });
});

const headers = (salon = SALON, secret = "segredo") => ({ [SALON_HEADER]: salon, [SECRET_HEADER]: secret });
const account = { appId: "app-1", wabaId: "waba-1", webhookSecret: "segredo", provider: "gupshup" };

const reset = () => {
  m.rows = [[account]];
  m.saved = [];
  m.withTenant.mockReset().mockImplementation(async (_id: string, run: (t: typeof tx) => unknown) => run(tx));
  m.handleInbound.mockReset().mockResolvedValue({ handled: true });
  m.applyDeliveries.mockReset().mockResolvedValue(1);
  m.applyMetaEvents.mockReset();
};

describe("authGupshup", () => {
  beforeEach(reset);

  it("segredo certo devolve o salão e o app", async () => {
    expect(await authGupshup(new Headers(headers()))).toEqual({ tenantId: SALON, appId: "app-1", provider: "gupshup" });
  });

  it.each([
    ["sem cabeçalho", {}],
    ["sem segredo", { [SALON_HEADER]: SALON }],
    ["sem salão", { [SECRET_HEADER]: "segredo" }],
    ["salão que não é uuid", headers("abc")],
    ["segredo errado", headers(SALON, "outro")],
    ["segredo com outro tamanho", headers(SALON, "segredo-mais-longo")],
  ])("%s: null", async (_, h) => {
    expect(await authGupshup(new Headers(h as Record<string, string>))).toBeNull();
  });

  it("salão sem conta ou segredo que não decifra: null", async () => {
    m.rows = [[]];
    expect(await authGupshup(new Headers(headers()))).toBeNull();
    m.rows = [[{ ...account, webhookSecret: "quebrado" }]];
    expect(await authGupshup(new Headers(headers(SALON, "quebrado")))).toBeNull();
  });
});

describe("/api/whatsapp/gupshup/webhook", () => {
  beforeEach(() => {
    reset();
    vi.stubEnv("WHATSAPP_GUPSHUP_ENABLED", "1");
  });
  afterEach(() => vi.unstubAllEnvs());

  const post = (body: unknown, h: Record<string, string> = headers()) =>
    POST(
      new Request("https://app.test/api/whatsapp/gupshup/webhook", {
        method: "POST",
        headers: h,
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  const text = (extra: object = {}) =>
    wrap({ messages: [{ from: "5511988887777", id: "wamid.in", type: "text", text: { body: "1" }, ...extra }] });
  const untouched = () => {
    expect(m.handleInbound).not.toHaveBeenCalled();
    expect(m.applyDeliveries).not.toHaveBeenCalled();
    expect(m.applyMetaEvents).not.toHaveBeenCalled();
    expect(m.saved).toEqual([]);
  };

  it("chave geral desligada: 200 sem consultar nem processar", async () => {
    vi.stubEnv("WHATSAPP_GUPSHUP_ENABLED", "0");
    expect((await post(text(), {})).status).toBe(200);
    expect(m.withTenant).not.toHaveBeenCalled();
    untouched();
  });

  it("segredo errado: 401 sem ler o corpo", async () => {
    const req = new Request("https://app.test/x", { method: "POST", headers: headers(SALON, "outro"), body: "{}" });
    expect((await POST(req)).status).toBe(401);
    expect(req.bodyUsed).toBe(false);
    untouched();
  });

  it("gs_app_id de outro salão: 401 e nada gravado; ausente passa", async () => {
    expect((await post({ ...text(), gs_app_id: "app-2" })).status).toBe(401);
    untouched();
    m.rows = [[account]];
    expect((await post({ entry: text().entry })).status).toBe(200);
    expect(m.handleInbound).toHaveBeenCalledTimes(1);
  });

  it("mensagem chega ao tratamento com o salão autenticado e a citação traduzida para o gs_id", async () => {
    m.rows = [[account], [{ gsId: "gs-1" }]];
    expect((await post(text({ context: { id: "wamid.1" } }))).status).toBe(200);
    expect(m.handleInbound.mock.calls[0][0]).toMatchObject({ tenantId: SALON, quotedId: "gs-1", text: "1" });
  });

  it("salão em outro provedor: mensagem recebida não é tratada; a entrega continua valendo", async () => {
    m.rows = [[{ ...account, provider: "evolution" }]];
    const body = wrap({
      messages: [{ from: "5511988887777", id: "wamid.in", type: "text", text: { body: "1" } }],
      statuses: [{ id: "wamid.1", gs_id: "gs-1", status: "failed" }],
    });
    expect((await post(body)).status).toBe(200);
    expect(m.handleInbound).not.toHaveBeenCalled();
    expect(m.saved).toHaveLength(1);
    expect(m.applyDeliveries).toHaveBeenCalledTimes(1);
  });

  it("citação sem tradução segue como veio", async () => {
    m.rows = [[account], []];
    await post(text({ context: { id: "wamid.x" } }));
    expect(m.handleInbound.mock.calls[0][0].quotedId).toBe("wamid.x");
  });

  it("aviso de entrega: grava o par e aplica pelo gs_id", async () => {
    expect((await post(wrap({ statuses: [{ id: "wamid.1", gs_id: "gs-1", status: "delivered" }] }))).status).toBe(200);
    expect(m.saved).toEqual([[{ tenantId: SALON, wamid: "wamid.1", gsId: "gs-1" }]]);
    expect(m.applyDeliveries.mock.calls[0][0]).toEqual([{ tenantId: SALON, externalId: "gs-1", delivery: "delivered" }]);
  });

  it("evento de conta só vale para o wabaId do salão autenticado", async () => {
    const removed = (wabaId: string) => ({
      entry: [
        {
          id: "parceiro",
          changes: [{ field: "account_update", value: { event: "PARTNER_REMOVED", waba_info: { waba_id: wabaId } } }],
        },
      ],
    });
    m.rows = [[account], [{ wabaId: "waba-1" }]];
    expect((await post(removed("waba-2"))).status).toBe(200);
    m.rows = [[account], [{ wabaId: "waba-1" }]];
    expect((await post(removed("waba-1"))).status).toBe(200);
    expect(m.applyMetaEvents.mock.calls.map(([events, , provider]) => [events, provider])).toEqual([
      [[], "gupshup"],
      [[{ wabaId: "waba-1", type: "removed", reason: null }], "gupshup"],
    ]);
  });

  it("JSON inválido e eventos desconhecidos: 200", async () => {
    for (const body of ["{nao-json", "null", { type: "set-callback" }, { type: "billing-event" }]) {
      m.rows = [[account]];
      expect((await post(body)).status).toBe(200);
    }
    expect(m.handleInbound).not.toHaveBeenCalled();
  });

  it("erro inesperado: 500, sem telefone, texto ou segredo no log", async () => {
    m.handleInbound.mockRejectedValue(new Error("db caiu 5511988887777"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post(text())).status).toBe(500);
    const logged = JSON.stringify(log.mock.calls);
    for (const x of ["5511988887777", "segredo", "db caiu"]) expect(logged).not.toContain(x);
    log.mockRestore();
  });
});
