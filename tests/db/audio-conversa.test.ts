// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/features/team/permissions";

let me: ({ tenantId: string } & Actor) | null = null;
vi.mock("@/lib/tenant", () => ({ findMembership: vi.fn(async () => me) }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("áudio da conversa (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, ana: string, bia: string, client: string;
  let audio: string, typed: string, mine: string;
  let GET: typeof import("@/app/api/conversas/audio/[id]/route").GET;
  const evolution = vi.fn();
  const open = (id: string) => GET(new Request("http://x"), { params: Promise.resolve({ id }) });
  const owner = (tenantId = T) => ({ tenantId, role: "owner" as const, professionalId: null });

  beforeAll(async () => {
    ({ GET } = await import("@/app/api/conversas/audio/[id]/route"));
    admin = postgres(url!, { max: 1 });
    const sfx = Date.now();
    [{ id: T }] = await admin`insert into tenants (name,whatsapp_instance) values ('Áudio',${`audio-${sfx}`}) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id,display_name,position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id,display_name,position) values (${T},'Bia',1) returning id`;
    [{ id: client }] = await admin`insert into clients (tenant_id,name,phone_e164,created_by_professional_id)
      values (${T},'Maria',${`+55119${String(sfx).slice(-8)}`},${ana}) returning id`;
    const msg = async (direction: string, body: string, ext: string | null) =>
      (await admin`insert into messages (tenant_id,client_id,direction,kind,body,external_id)
        values (${T},${client},${direction},${direction === "in" ? "client" : "phone"},${body},${ext}) returning id`)[0].id as string;
    audio = await msg("in", "[áudio]", "WA-1");
    typed = await msg("in", "oi", "WA-2");
    mine = await msg("out", "[áudio]", "WA-3");
    vi.stubEnv("EVOLUTION_URL", "https://evo.test");
    vi.stubEnv("EVOLUTION_API_KEY", "k");
    vi.stubGlobal("fetch", evolution);
  });
  beforeEach(() => {
    me = owner();
    evolution.mockReset().mockImplementation(async () => Response.json({ base64: Buffer.from("som").toString("base64"), mimetype: "audio/mp4" }));
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await admin.end();
  });

  it("baixa o som convertido para o iPhone e não deixa guardar em cache", async () => {
    const res = await open(audio);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mp4");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.text()).toBe("som");
    expect(JSON.parse(evolution.mock.calls[0][1].body)).toEqual({ message: { key: { id: "WA-1" } }, convertToMp4: true });
  });

  it("sem login, outro salão, texto e áudio que o salão mandou não baixam nada", async () => {
    me = null;
    expect((await open(audio)).status).toBe(401);
    me = owner(other);
    expect((await open(audio)).status).toBe(404);
    me = owner();
    expect((await open(typed)).status).toBe(404);
    expect((await open(mine)).status).toBe(404);
    expect((await open("1")).status).toBe(404);
    expect(evolution).not.toHaveBeenCalled();
  });

  it("profissional ouve só as clientes dela", async () => {
    me = { tenantId: T, role: "professional", professionalId: bia };
    expect((await open(audio)).status).toBe(404);
    me = { tenantId: T, role: "professional", professionalId: ana };
    expect((await open(audio)).status).toBe(200);
  });

  it("WhatsApp sem resposta ou arquivo que não é som: 502", async () => {
    evolution.mockResolvedValueOnce(new Response(null, { status: 400 }));
    expect((await open(audio)).status).toBe(502);
    evolution.mockResolvedValueOnce(Response.json({ base64: "eA==", mimetype: "text/html" }));
    expect((await open(audio)).status).toBe(502);
  });

  it("a conversa marca só o áudio que dá para tocar, e nenhum pela API oficial", async () => {
    const { withTenant } = await import("@/db/client");
    const { listConversation } = await import("@/features/messaging/store");
    const flagged = async () => (await withTenant(T, (tx) => listConversation(tx, client))).filter((m) => m.audio).map((m) => m.id);
    expect(await flagged()).toEqual([audio]);
    await admin`update tenants set whatsapp_provider = 'meta' where id = ${T}`;
    expect(await flagged()).toEqual([]);
  });
});
