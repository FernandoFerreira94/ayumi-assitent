// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashApiToken, newApiToken } from "@/features/atalhos/token";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const USERS = ["u-dona-a", "u-prof-a", "u-dona-b", "u-sem-vinculo", "u-prof-sem"];

d("chave e rota do widget (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, P1: string, P2: string;
  let wid: typeof import("@/features/widget/server");
  let atalhos: typeof import("@/features/atalhos/server");
  let n = 0;

  const insertToken = async (tenant: string, user: string | null, scope: "read" | "widget", revoked = false) => {
    const tok = newApiToken();
    await admin`insert into api_tokens (tenant_id,user_id,name,scope,token_hash,last4,revoked_at)
      values (${tenant},${user},'t',${scope},${hashApiToken(tok)},${tok.slice(-4)},${revoked ? new Date() : null})`;
    return tok;
  };
  const call = (tok?: string) =>
    wid.handleWidget(
      new Request("http://x/api/v1/widget/agenda", {
        headers: { ...(tok ? { authorization: `Bearer ${tok}` } : {}), "x-forwarded-for": `10.0.0.${++n}` },
      }),
    );
  const names = async (tok: string) => {
    const res = await call(tok);
    expect(res.status).toBe(200);
    const j = (await res.json()) as { dias: { itens: { cliente: string }[] }[] };
    return j.dias.flatMap((x) => x.itens.map((i) => i.cliente)).sort();
  };
  const setProfessional = (user: string, prof: string | null) =>
    admin`update memberships set professional_id = ${prof} where user_id = ${user}`;

  beforeAll(async () => {
    wid = await import("@/features/widget/server");
    atalhos = await import("@/features/atalhos/server");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin`delete from tenants`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Studio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Studio B') returning id`;
    [{ id: P1 }] =
      await admin`insert into professionals (tenant_id,display_name,position) values (${A},'P1',0) returning id`;
    [{ id: P2 }] =
      await admin`insert into professionals (tenant_id,display_name,position) values (${A},'P2',1) returning id`;
    for (const u of USERS) await admin`insert into "user" (id, name, email) values (${u}, ${u}, ${u + "@t.test"})`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-dona-a',${A},'owner')`;
    await admin`insert into memberships (user_id,tenant_id,role,professional_id) values ('u-prof-a',${A},'professional',${P1})`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-dona-b',${B},'owner')`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-prof-sem',${A},'professional')`;
    const start = new Date(Date.now() + 60_000);
    const book = async (t: string, client: string, prof: string | null, svc: string) => {
      const [{ id: c }] =
        await admin`insert into clients (tenant_id,name,phone_e164) values (${t},${client},${"+5511" + String(Date.now()).slice(-6) + String(++n).padStart(3, "0")}) returning id`;
      await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${t},${c},${svc},${prof},${start},${new Date(start.getTime() + 3_600_000)},5000,'confirmed')`;
    };
    const [{ id: sA }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Corte',60,5000) returning id`;
    const [{ id: sB }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${B},'Corte',60,5000) returning id`;
    await book(A, "Ana Souza", P1, sA);
    await book(A, "Bia Lima", P2, sA);
    await book(B, "Cleo Dias", null, sB);
  });

  afterAll(async () => {
    await admin`delete from tenants`;
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin.end();
  });

  it("dona sem profissional recebe as duas; o login de P1 recebe só Ana", async () => {
    const dona = await wid.issueWidgetToken({ tenantId: A, userId: "u-dona-a" });
    const prof = await wid.issueWidgetToken({ tenantId: A, userId: "u-prof-a" });
    expect(await names(dona)).toEqual(["Ana", "Bia"]);
    expect(await names(prof)).toEqual(["Ana"]);
  });

  it("o expediente e os livres vão para quem é um só; dona de dois profissionais não recebe", async () => {
    type Turno = { i: number; f: number; livres: { i: number; f: number }[] };
    const turnos = async (user: string) => {
      const res = await call(await wid.issueWidgetToken({ tenantId: A, userId: user }));
      return ((await res.json()) as { dias: { turno?: Turno }[] }).dias.map((x) => x.turno);
    };
    // Todo dia aberto, para o teste não depender do dia da semana
    const week = Array.from({ length: 7 }, (_, i) => i);
    for (const w of week)
      await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${A}, ${P1}, ${w}, '08:00', '20:00')`;
    try {
      const [, amanha] = await turnos("u-prof-a");
      expect(amanha!.f - amanha!.i).toBe(12 * 3_600_000);
      expect(amanha!.livres.length).toBeGreaterThan(0);
      expect(await turnos("u-dona-a")).toEqual([undefined, undefined]);
    } finally {
      await admin`delete from working_hours where tenant_id = ${A}`;
    }
  });

  it("dona com professional_id ativa recebe só a dela; com ela inativa, as duas", async () => {
    const dona = await wid.issueWidgetToken({ tenantId: A, userId: "u-dona-a" });
    try {
      await setProfessional("u-dona-a", P1);
      expect(await names(dona)).toEqual(["Ana"]);
      await admin`update professionals set active = false where id = ${P1}`;
      expect(await names(dona)).toEqual(["Ana", "Bia"]);
    } finally {
      await admin`update professionals set active = true where id = ${P1}`;
      await setProfessional("u-dona-a", null);
    }
  });

  it("login de profissional com profissional recebe só as linhas dela, nunca as de outra", async () => {
    const tok = await wid.issueWidgetToken({ tenantId: A, userId: "u-prof-a" });
    const got = await names(tok);
    expect(got).toEqual(["Ana"]);
    expect(got).not.toContain("Bia");
  });

  it("login de profissional sem profissional ligada: 401 desligado (nunca o salão todo)", async () => {
    const tok = await wid.issueWidgetToken({ tenantId: A, userId: "u-prof-sem" });
    const res = await call(tok);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ erro: "desligado" });
  });

  it("a dona de B nunca recebe nomes de A", async () => {
    const tok = await wid.issueWidgetToken({ tenantId: B, userId: "u-dona-b" });
    expect(await names(tok)).toEqual(["Cleo"]);
  });

  it("chave widget em handleAtalho dá 401; chave read em handleWidget dá 401", async () => {
    const w = await wid.issueWidgetToken({ tenantId: A, userId: "u-dona-a" });
    const r = await insertToken(A, "u-dona-a", "read");
    const viaAtalho = await atalhos.handleAtalho(
      new Request("http://x/api/v1/atalhos/proxima", {
        headers: { authorization: `Bearer ${w}`, "x-forwarded-for": "9.9.9.9" },
      }),
      async () => ({ fala: "x" }),
    );
    expect(viaAtalho.status).toBe(401);
    expect((await call(r)).status).toBe(401);
  });

  it("sem chave, revogada, sem vínculo, profissional desativada ou user_id nulo: 401 desligado", async () => {
    const revoked = await insertToken(A, "u-dona-a", "widget", true);
    const orphan = await insertToken(A, "u-sem-vinculo", "widget");
    const noUser = await insertToken(A, null, "widget");
    const wrongTenant = await insertToken(B, "u-dona-a", "widget");
    const prof = await wid.issueWidgetToken({ tenantId: A, userId: "u-prof-a" });
    await admin`update professionals set active = false where id = ${P1}`;
    try {
      for (const tok of [undefined, newApiToken(), revoked, orphan, noUser, wrongTenant, prof]) {
        const res = await call(tok);
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ erro: "desligado" });
      }
    } finally {
      await admin`update professionals set active = true where id = ${P1}`;
    }
  });

  it("a 4ª chave do mesmo usuário desliga a 1ª; a de outro usuário continua", async () => {
    const other = await wid.issueWidgetToken({ tenantId: A, userId: "u-prof-a" });
    const ids = { tenantId: A, userId: "u-dona-a" };
    const toks: string[] = [];
    for (let i = 0; i < 4; i++) toks.push(await wid.issueWidgetToken(ids));
    expect((await call(toks[0])).status).toBe(401);
    for (const t of toks.slice(1)) expect((await call(t)).status).toBe(200);
    expect((await call(other)).status).toBe(200);
  });

  it("revokeWidgetToken de outro usuário não desliga a chave; do dono desliga", async () => {
    const tok = await wid.issueWidgetToken({ tenantId: A, userId: "u-dona-a" });
    await wid.revokeWidgetToken({ tenantId: A, userId: "u-prof-a" }, tok);
    expect((await call(tok)).status).toBe(200);
    await wid.revokeWidgetToken({ tenantId: A, userId: "u-dona-a" }, tok);
    expect((await call(tok)).status).toBe(401);
  });

  it("a resposta 200 não é guardada em cache e não leva dados sensíveis", async () => {
    const tok = await wid.issueWidgetToken({ tenantId: A, userId: "u-dona-a" });
    const res = await call(tok);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(JSON.stringify(await res.json())).not.toMatch(/Souza|Lima|\+55/);
  });

  it("a lista de chaves da Siri não mostra a chave do widget", async () => {
    await wid.issueWidgetToken({ tenantId: A, userId: "u-dona-a" });
    const list = await atalhos.listApiTokens(A);
    expect(list.every((x) => x.name !== "Widget")).toBe(true);
  });
});
