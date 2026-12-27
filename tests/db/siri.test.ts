// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashApiToken, newApiToken } from "@/features/atalhos/token";
import { addDays, dayRange, toInstant, todayStr } from "@/lib/dates";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const USERS = ["u-dona-a", "u-prof-a", "u-prof-bia", "u-dona-b", "u-sem-vinculo", "u-prof-sem", "u-recepcao-a"];

d("chave de aparelho da Siri (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, P1: string, P2: string;
  let key: typeof import("@/features/atalhos/device-key");
  let siri: typeof import("@/features/siri/server");
  let n = 0;

  const call = (comando: string, token?: string) =>
    siri.handleSiri(
      new Request(`http://x/api/v1/siri/${comando}`, {
        headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "x-forwarded-for": `10.1.0.${++n}` },
      }),
      comando,
    );
  const fala = async (comando: string, user: string, tenantId = A) => {
    const res = await call(comando, await key.issueDeviceToken({ tenantId, userId: user }, "siri"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    return ((await res.json()) as { fala: string }).fala;
  };

  beforeAll(async () => {
    key = await import("@/features/atalhos/device-key");
    siri = await import("@/features/siri/server");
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
    await admin`insert into memberships (user_id,tenant_id,role,professional_id) values ('u-prof-bia',${A},'professional',${P2})`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-dona-b',${B},'owner')`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-prof-sem',${A},'professional')`;
    await admin`insert into memberships (user_id,tenant_id,role) values ('u-recepcao-a',${A},'reception')`;
    // Começa agora: ainda não terminou e cai no dia de hoje
    const start = new Date();
    // Um minuto antes (sem voltar para ontem): a Bia vem na frente da Ana em qualquer lista sem filtro
    const earlier = new Date(Math.max(start.getTime() - 60_000, dayRange(todayStr(start))[0].getTime()));
    const tomorrow = toInstant(addDays(todayStr(start), 1), "10:00");
    const book = async (
      tenant: string,
      client: string,
      prof: string | null,
      service: string,
      at = start,
      status = "confirmed",
    ) => {
      const end = new Date(at.getTime() + 3_600_000);
      const phone = "+5511" + String(Date.now()).slice(-6) + String(++n).padStart(3, "0");
      const [{ id: c }] =
        await admin`insert into clients (tenant_id,name,phone_e164) values (${tenant},${client},${phone}) returning id`;
      await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        values (${tenant},${c},${service},${prof},${at},${end},5000,${status})`;
    };
    const [{ id: sA }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Corte',60,5000) returning id`;
    const [{ id: sB }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${B},'Corte',60,5000) returning id`;
    await book(A, "Ana Souza", P1, sA);
    await book(A, "Bia Lima", P2, sA, earlier, "pending_confirmation");
    await book(A, "Bia Lima", P2, sA, tomorrow, "pending_confirmation");
    await book(B, "Cleo Dias", null, sB);
  });

  afterAll(async () => {
    await admin`delete from tenants`;
    await admin`delete from "user" where id in ${admin(USERS)}`;
    await admin.end();
  });

  it("chave da Siri não vale no widget nem o contrário", async () => {
    const s = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "siri");
    const w = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "widget");
    expect(await key.resolveDevice(s, "widget")).toBeNull();
    expect(await key.resolveDevice(w, "siri")).toBeNull();
    expect(await key.resolveDevice(s, "siri")).not.toBeNull();
    expect(await key.resolveDevice(w, "widget")).not.toBeNull();
  });

  it("a 4ª chave da Siri desliga só a mais antiga da Siri, nunca a do widget", async () => {
    const me = { tenantId: A, userId: "u-dona-a" };
    const w = await key.issueDeviceToken(me, "widget");
    const s: string[] = [];
    for (let i = 0; i < 4; i++) s.push(await key.issueDeviceToken(me, "siri"));
    expect(await key.resolveDevice(s[0]!, "siri")).toBeNull();
    expect(await key.resolveDevice(s[3]!, "siri")).not.toBeNull();
    expect(await key.resolveDevice(w, "widget")).not.toBeNull();
  });

  it("profissional resolve para a própria agenda; sem profissional ligada, null", async () => {
    const p = await key.issueDeviceToken({ tenantId: A, userId: "u-prof-a" }, "siri");
    expect(await key.resolveDevice(p, "siri")).toMatchObject({ professionalId: P1 });
    const x = await key.issueDeviceToken({ tenantId: A, userId: "u-prof-sem" }, "siri");
    expect(await key.resolveDevice(x, "siri")).toBeNull();
  });

  it("recepção resolve com o próprio papel e vê todas as agendas", async () => {
    const r = await key.issueDeviceToken({ tenantId: A, userId: "u-recepcao-a" }, "siri");
    const access = await key.resolveDevice(r, "siri");
    expect(access).toMatchObject({ tenantId: A, actor: { role: "reception", professionalId: null } });
    expect(access).toHaveProperty("professionalId", undefined);
  });

  it("revogar só vale para o dono da chave e no escopo certo", async () => {
    const me = { tenantId: A, userId: "u-dona-a" };
    const s = await key.issueDeviceToken(me, "siri");
    await key.revokeDeviceToken({ tenantId: A, userId: "u-prof-a" }, "siri", s);
    await key.revokeDeviceToken(me, "widget", s);
    expect(await key.resolveDevice(s, "siri")).not.toBeNull();
    await key.revokeDeviceToken(me, "siri", s);
    expect(await key.resolveDevice(s, "siri")).toBeNull();
  });

  it('passou do limite por chave: "limite"', async () => {
    const s = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "siri");
    for (let i = 0; i < 30; i++) {
      const access = await key.resolveDevice(s, "siri");
      expect(access).not.toBeNull();
      expect(access).not.toBe("limite");
    }
    expect(await key.resolveDevice(s, "siri")).toBe("limite");
  });

  it("profissional ouve só a própria agenda, só o primeiro nome", async () => {
    const f = await fala("agenda-hoje", "u-prof-a");
    expect(f).toContain("Ana");
    expect(f).not.toContain("Bia");
    expect(f).not.toContain("Souza");
  });

  it("a dona de B nunca ouve nomes de A", async () => {
    const f = await fala("agenda-hoje", "u-dona-b", B);
    expect(f).toContain("Cleo");
    expect(f).not.toContain("Ana");
  });

  it("nenhum comando entrega a agenda de outra profissional", async () => {
    // Só os comandos que falam nome; o filtro dos livres é coberto pelo teste dos livres, logo abaixo
    for (const comando of ["agenda-hoje", "agenda-amanha", "proximo", "confirmar", "resumo"]) {
      expect(await fala(comando, "u-prof-a")).not.toContain("Bia");
      // A recepção vê o salão todo: sem o filtro, o mesmo comando diria "Bia"
      expect(await fala(comando, "u-recepcao-a")).toContain("Bia");
    }
  });

  it("livres: o expediente, os ocupados e os bloqueios são os da própria agenda", async () => {
    const date = addDays(todayStr(), 1);
    let daP1: string | undefined;
    try {
      // P2 não é a primeira do salão, e 10h–17h não é o expediente padrão
      for (let weekday = 0; weekday < 7; weekday++)
        await admin`insert into working_hours (tenant_id,professional_id,weekday,opens,closes)
          values (${A},${P2},${weekday},'10:00','17:00')`;
      // Atendimento e bloqueio da P1: não valem para a P2
      await admin`insert into blocks (tenant_id,professional_id,starts_at,ends_at,reason)
        values (${A},${P1},${toInstant(date, "13:00")},${toInstant(date, "14:00")},'Médico')`;
      [{ id: daP1 }] = await admin`insert into appointments
          (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,price_cents,status)
        select tenant_id,client_id,service_id,professional_id,
          ${toInstant(date, "15:00")}::timestamptz,${toInstant(date, "16:00")}::timestamptz,price_cents,status
        from appointments where professional_id = ${P1} limit 1 returning id`;
      // Só o atendimento da Bia amanhã (10h às 11h) ocupa
      expect(await fala("livres-amanha", "u-prof-bia")).toBe("Amanhã você tem livre das onze às cinco da tarde.");
      const [from, to] = dayRange(date);
      await admin`insert into blocks (tenant_id,professional_id,starts_at,ends_at,reason)
        values (${A},${P2},${from},${to},'Folga')`;
      expect(await fala("livres-amanha", "u-prof-bia")).toBe("Amanhã você não tem horário livre.");
    } finally {
      if (daP1) await admin`delete from appointments where id = ${daP1}`;
      await admin`delete from blocks where tenant_id = ${A}`;
      await admin`delete from working_hours where tenant_id = ${A}`;
    }
  });

  it("resumo: a dona ouve valores, a recepção não", async () => {
    expect(await fala("resumo", "u-dona-a")).toContain("R$ 100");
    const recepcao = await fala("resumo", "u-recepcao-a");
    expect(recepcao).toContain("dois clientes");
    expect(recepcao).not.toContain("R$");
  });

  it("resumo do salão: quem aluga conta como cliente, mas o dinheiro é dela", async () => {
    try {
      await admin`update professionals set bond = 'rent' where id = ${P2}`;
      const f = await fala("resumo", "u-dona-a");
      expect(f).toContain("dois clientes");
      expect(f).toContain("R$ 50 ");
    } finally {
      await admin`update professionals set bond = 'employee' where id = ${P2}`;
    }
  });

  it("livres de quem não atende, com 2 profissionais: pede para abrir o app", async () => {
    expect(await fala("livres-hoje", "u-dona-a")).toBe(
      "Você tem mais de um profissional na equipe. Abra o Bubbly para ver os horários de cada um.",
    );
  });

  it("comando desconhecido: 404 com ou sem chave", async () => {
    const s = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "siri");
    for (const comando of ["apagar-tudo", "constructor"]) {
      const withKey = await call(comando, s);
      const without = await call(comando);
      expect(withKey.status).toBe(404);
      expect(without.status).toBe(404);
      expect(await withKey.json()).toEqual(await without.json());
    }
  });

  it("sem chave, chave do widget, chave read e chave desligada: o mesmo 401", async () => {
    const me = { tenantId: A, userId: "u-dona-a" };
    const widget = await key.issueDeviceToken(me, "widget");
    const read = newApiToken();
    await admin`insert into api_tokens (tenant_id,user_id,name,scope,token_hash,last4)
      values (${A},'u-dona-a','t','read',${hashApiToken(read)},${read.slice(-4)})`;
    const revoked = await key.issueDeviceToken(me, "siri");
    await key.revokeDeviceToken(me, "siri", revoked);
    const bodies = new Set<string>();
    for (const token of [undefined, widget, read, revoked]) {
      const res = await call("agenda-hoje", token);
      expect(res.status).toBe(401);
      bodies.add(await res.text());
    }
    expect([...bodies]).toEqual([
      JSON.stringify({ fala: "Abra o Bubbly e entre na sua conta para eu ver sua agenda." }),
    ]);
  });
});
