// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const P1 = "+5511911112222";
const P2 = "+5511922223333";
const P3 = "+5511933334444";

d("vínculo com contatos do Google (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let sync: typeof import("@/features/contacts/google-sync");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    sync = await import("@/features/contacts/google-sync");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('B') returning id`;
    await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria S.',${P1}), (${A},'Jô',${P2})`;
    await admin`insert into clients (tenant_id,name,phone_e164) values (${B},'Maria S.',${P1})`;
  });
  afterAll(async () => admin.end());

  const row = async (tenant: string, phone: string) =>
    (await admin`select name, phone_e164, google_contact_id, google_name, google_phone from clients where tenant_id=${tenant} and phone_e164=${phone}`)[0];

  it("liga as antigas pelo telefone, avisa nome diferente e não toca outro estúdio", async () => {
    const people = [
      { id: "people/1", name: "Maria S.", phones: [P1] },
      { id: "people/2", name: "Joana Prado", phones: [P2] },
    ];
    const r = await withTenant(A, (tx) => sync.syncGoogleContacts(tx, people, true));
    expect(r.autoUpdated).toBe(0);
    expect(r.warnings.map((w) => w.name)).toEqual([{ from: "Jô", to: "Joana Prado" }]);
    expect(await row(A, P1)).toMatchObject({ google_contact_id: "people/1", google_name: "Maria S.", google_phone: P1 });
    expect(await row(A, P2)).toMatchObject({ name: "Jô", google_contact_id: "people/2", google_name: null });
    expect(await row(B, P1)).toMatchObject({ google_contact_id: null });
  });

  it("Manter faz o aviso sumir; nova mudança no Google atualiza sozinho quem não foi editada", async () => {
    const [jo] = await admin`select id from clients where tenant_id=${A} and phone_e164=${P2}`;
    await withTenant(A, (tx) => sync.applyGoogleChoice(tx, { clientId: jo.id, accept: false, name: "Joana Prado" }));
    const people = [
      { id: "people/1", name: "Maria Silva", phones: [P3] },
      { id: "people/2", name: "Joana Prado", phones: [P2] },
    ];
    const r = await withTenant(A, (tx) => sync.syncGoogleContacts(tx, people, true));
    expect(r.warnings).toEqual([]);
    expect(r.autoUpdated).toBe(1);
    expect(await row(A, P3)).toMatchObject({ name: "Maria Silva", google_name: "Maria Silva", google_phone: P3 });
    expect(await row(A, P2)).toMatchObject({ name: "Jô", google_name: "Joana Prado" });
  });

  it("Atualizar grava nome e telefone; telefone de outra cliente não é trocado", async () => {
    const [jo] = await admin`select id from clients where tenant_id=${A} and phone_e164=${P2}`;
    const n = await withTenant(A, (tx) =>
      sync.applyGoogleChoice(tx, { clientId: jo.id, accept: true, name: "Joana Prado", phone: P3 }),
    );
    expect(n).toBe(true);
    expect(await row(A, P2)).toMatchObject({ name: "Joana Prado", google_name: "Joana Prado" });
  });

  it("sem escrita (conta só leitura) não grava nada", async () => {
    await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Nova',${"+5511944445555"})`;
    await withTenant(A, (tx) =>
      sync.syncGoogleContacts(tx, [{ id: "people/9", name: "Nova", phones: ["+5511944445555"] }], false),
    );
    expect(await row(A, "+5511944445555")).toMatchObject({ google_contact_id: null });
  });

  it("desligar o Google apaga o vínculo e mantém nome e telefone da cliente", async () => {
    await withTenant(A, (tx) => sync.forgetGoogleLinks(tx));
    expect(await row(A, P3)).toMatchObject({ name: "Maria Silva", google_contact_id: null, google_name: null, google_phone: null });
    expect((await admin`select count(*)::int n from clients where google_contact_id is not null`)[0].n).toBe(0);
  });
});
