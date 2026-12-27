// @vitest-environment node
import { randomInt, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { phoneKey } from "@/features/suporte-ia/identify";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("chamados: quem é a pessoa do telefone e se ela entra no sistema (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let phoneAccess: typeof import("@/features/chamados/access").phoneAccess;
  let isProvenOwner: typeof import("@/features/chamados/agente/findings").isProvenOwner;
  let getDb: typeof import("@/db/client").getDb;
  const users: string[] = [];
  const newPhone = () => `+55129${randomInt(10_000_000, 99_999_999)}`;
  const phones = {
    pro: newPhone(),
    proCard: newPhone(),
    proSemLogin: newPhone(),
    comercial: newPhone(),
    confirmado: newPhone(),
    semConfirmar: newPhone(),
    desconhecido: newPhone(),
    cadastroDaDona: newPhone(),
    repetido: newPhone(),
  };
  let t = "";
  let proUser = "";
  let cardUser = "";

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    phoneAccess = (await import("@/features/chamados/access")).phoneAccess;
    isProvenOwner = (await import("@/features/chamados/agente/findings")).isProvenOwner;
    getDb = (await import("@/db/client")).getDb;

    [{ id: t }] = await db`insert into tenants (name, business_phone) values ('Salão Acesso', ${phones.comercial}) returning id`;
    const card = async (phone: string) => {
      const [p] = await db`insert into professionals (tenant_id, display_name, phone_e164)
        values (${t}, 'x', ${phone}) returning id`;
      return p!.id as string;
    };
    const login = async (role: string, phone: string | null, professionalId: string | null = null) => {
      const userId = `cham-access-${randomUUID()}`;
      users.push(userId);
      await db`insert into "user" (id, name, email) values (${userId}, ${role}, ${userId + "@t.test"})`;
      await db`insert into memberships (user_id, tenant_id, role, phone_e164, professional_id)
        values (${userId}, ${t}, ${role}, ${phone}, ${professionalId})`;
      return userId;
    };
    await login("owner", null, await card(phones.cadastroDaDona));
    proUser = await login("professional", phones.pro);
    cardUser = await login("professional", null, await card(phones.proCard));
    await login("admin", phones.repetido);
    await login("reception", phones.repetido);
    await card(phones.proSemLogin);
    await db`insert into bolha_contacts (phone, tenant_id, verified_email_at) values (${phones.confirmado}, ${t}, now())`;
    await db`insert into bolha_contacts (phone, tenant_id) values (${phones.semConfirmar}, ${t})`;
  });
  afterAll(async () => {
    await db`delete from bolha_contacts where phone in ${db(Object.values(phones))}`;
    await db`delete from tenants where id = ${t}`;
    await db`delete from "user" where id in ${db(users)}`;
    await db.end();
  });

  const access = (phone: string) => phoneAccess(getDb(), t, phoneKey(phone));

  it("acha o autor pelo login, pelo telefone do vínculo ou do cadastro", async () => {
    expect(await access(phones.pro)).toEqual({ openedBy: proUser, inApp: true });
    expect(await access(phones.proCard)).toEqual({ openedBy: cardUser, inApp: true });
  });

  it("profissional sem login, contato sem e-mail confirmado e desconhecido não entram no sistema", async () => {
    for (const phone of [phones.proSemLogin, phones.semConfirmar, phones.desconhecido])
      expect(await access(phone)).toEqual({ openedBy: null, inApp: false });
  });

  it("telefone comercial e contato confirmado entram no sistema, sem autor", async () => {
    expect(await access(phones.comercial)).toEqual({ openedBy: null, inApp: true });
    expect(await access(phones.confirmado)).toEqual({ openedBy: null, inApp: true });
  });

  it("o telefone do cadastro da dona e o de dois logins não dizem quem é", async () => {
    expect(await access(phones.cadastroDaDona)).toEqual({ openedBy: null, inApp: true });
    expect(await access(phones.repetido)).toEqual({ openedBy: null, inApp: true });
  });

  it("chamado aberto pelo telefone comercial não é da dona comprovada", async () => {
    expect(await isProvenOwner(t, { openedBy: null, phone: phones.comercial })).toBe(false);
  });
});
