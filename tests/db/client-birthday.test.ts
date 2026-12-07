// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("aniversário da cliente (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, U: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let insertClient: typeof import("@/features/clients/core").insertClient;
  let updateClientRow: typeof import("@/features/clients/core").updateClientRow;
  let deleteClientRow: typeof import("@/features/clients/core").deleteClientRow;
  let listBirthdays: typeof import("@/features/clients/birthday").listBirthdays;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ insertClient, updateClientRow, deleteClientRow } = await import("@/features/clients/core"));
    ({ listBirthdays } = await import("@/features/clients/birthday"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio A', 'studio-a') returning id`;
    [{ id: U }] = await admin`insert into tenants (name, whatsapp_instance) values ('Estúdio B', 'studio-b') returning id`;
  });
  afterAll(async () => admin.end());

  const bday = (day: number, month: number) => ({ day, month });

  it("lista só quem faz aniversário na janela, sem anonimizada, com a data", async () => {
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Ana", phone: "+5511911110001", birthday: bday(5, 3) }));
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Sem Data", phone: "+5511911110002" }));
    const gone = await withTenant(T, (tx) =>
      insertClient(tx, T, { name: "Removida", phone: "+5511911110003", birthday: bday(5, 3) }),
    );
    if (!gone.ok) throw new Error("setup");
    // Com histórico, a exclusão anonimiza: precisa de um atendimento
    const [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${gone.data.id},${S},'2027-01-10T13:00:00Z','2027-01-10T14:00:00Z',10000,'done')`;
    await withTenant(T, (tx) => deleteClientRow(tx, gone.data.id));
    const [row] = await admin`select anonymized_at, birth_day, birth_month from clients where id = ${gone.data.id}`;
    expect(row.anonymized_at).not.toBeNull();
    expect([row.birth_day, row.birth_month]).toEqual([null, null]);

    // Mesmo que alguém restasse com data e anonimizada, a consulta a ignora
    await admin`update clients set birth_day = 5, birth_month = 3 where id = ${gone.data.id}`;

    const res = await withTenant(T, (tx) => listBirthdays(tx, "2027-03-01", 7));
    expect(res.map((r) => [r.name, r.date, r.phoneE164])).toEqual([["Ana", "2027-03-05", "+5511911110001"]]);
  });

  it("virada de ano: 30/12 + 7 dias inclui 02/01 do ano seguinte", async () => {
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Bia", phone: "+5511911110004", birthday: bday(2, 1) }));
    const res = await withTenant(T, (tx) => listBirthdays(tx, "2027-12-30", 7));
    expect(res.map((r) => [r.name, r.date])).toEqual([["Bia", "2028-01-02"]]);
  });

  it("29/02 aparece em 28/02 de ano não bissexto e em 29/02 de bissexto; cliente sem telefone vem com phone null", async () => {
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Bissexta", instagram: "bi", birthday: bday(29, 2) }));
    const normal = await withTenant(T, (tx) => listBirthdays(tx, "2027-02-27", 3));
    expect(normal.map((r) => [r.name, r.date, r.phoneE164])).toEqual([["Bissexta", "2027-02-28", null]]);
    const leap = await withTenant(T, (tx) => listBirthdays(tx, "2028-02-27", 3));
    expect(leap.map((r) => [r.name, r.date])).toEqual([["Bissexta", "2028-02-29"]]);
  });

  it("ordena por data e depois por nome", async () => {
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Zeca", phone: "+5511911110005", birthday: bday(10, 6) }));
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Alice", phone: "+5511911110006", birthday: bday(10, 6) }));
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Cedo", phone: "+5511911110007", birthday: bday(9, 6) }));
    const res = await withTenant(T, (tx) => listBirthdays(tx, "2027-06-09", 2));
    expect(res.map((r) => r.name)).toEqual(["Cedo", "Alice", "Zeca"]);
  });

  it("outro estabelecimento não vê (RLS)", async () => {
    const res = await withTenant(U, (tx) => listBirthdays(tx, "2027-03-01", 7));
    expect(res).toEqual([]);
  });

  it("editar sem aniversário no input mantém o salvo; com aniversário troca", async () => {
    const r = await withTenant(T, (tx) => insertClient(tx, T, { name: "Edita", phone: "+5511911110008", birthday: bday(1, 8) }));
    if (!r.ok) throw new Error("setup");
    await withTenant(T, (tx) => updateClientRow(tx, r.data.id, { name: "Edita", phone: "+5511911110008" }));
    let [row] = await admin`select birth_day, birth_month from clients where id = ${r.data.id}`;
    expect([row.birth_day, row.birth_month]).toEqual([1, 8]);
    await withTenant(T, (tx) =>
      updateClientRow(tx, r.data.id, { name: "Edita", phone: "+5511911110008", birthday: bday(2, 9) }),
    );
    [row] = await admin`select birth_day, birth_month from clients where id = ${r.data.id}`;
    expect([row.birth_day, row.birth_month]).toEqual([2, 9]);
  });

  it("importar contatos grava o aniversário em cliente nova ou sem data, nunca sobrescreve", async () => {
    const { importClients } = await import("@/features/contacts/core");
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Com Data", phone: "+5511922220001", birthday: bday(1, 1) }));
    await withTenant(T, (tx) => insertClient(tx, T, { name: "Sem Data Imp", phone: "+5511922220002" }));
    const r = await withTenant(T, (tx) =>
      importClients(tx, T, [
        { name: "Com Data", phone: "+5511922220001", birthday: bday(9, 9) },
        { name: "Sem Data Imp", phone: "+5511922220002", birthday: bday(9, 9) },
        { name: "Nova", phone: "+5511922220003", birthday: bday(9, 9) },
        { name: "Nova Sem", phone: "+5511922220004" },
      ]),
    );
    expect(r).toEqual({ created: 2, skipped: 2 });
    const rows = await admin`select phone_e164, birth_day, birth_month from clients
      where tenant_id = ${T} and phone_e164 like '+551192222000%' order by phone_e164`;
    expect(rows.map((x) => [x.birth_day, x.birth_month])).toEqual([[1, 1], [9, 9], [9, 9], [null, null]]);
  });

  it("editar: sem aniversário no input mantém o salvo; clearBirthday tira", async () => {
    const c = await withTenant(T, (tx) =>
      insertClient(tx, T, { name: "Limpa", phone: "+5511933330001", birthday: bday(7, 7) }),
    );
    if (!c.ok) throw new Error("setup");
    const get = async () => (await admin`select birth_day, birth_month from clients where id = ${c.data.id}`)[0];
    await withTenant(T, (tx) => updateClientRow(tx, c.data.id, { name: "Limpa", phone: "+5511933330001" }));
    expect([(await get()).birth_day, (await get()).birth_month]).toEqual([7, 7]);
    await withTenant(T, (tx) =>
      updateClientRow(tx, c.data.id, { name: "Limpa", phone: "+5511933330001", clearBirthday: true }),
    );
    expect([(await get()).birth_day, (await get()).birth_month]).toEqual([null, null]);
  });

  it("CHECK do banco: os dois ou nenhum, dia válido para o mês, 29/02 aceito", async () => {
    const ins = (day: number | null, month: number | null) =>
      admin`insert into clients (tenant_id, name, birth_day, birth_month) values (${T}, 'Chk', ${day}, ${month})`;
    await expect(ins(5, null)).rejects.toThrow();
    await expect(ins(null, 5)).rejects.toThrow();
    await expect(ins(31, 2)).rejects.toThrow();
    await expect(ins(30, 2)).rejects.toThrow();
    await expect(ins(31, 4)).rejects.toThrow();
    await expect(ins(1, 13)).rejects.toThrow();
    await expect(ins(0, 1)).rejects.toThrow();
    await expect(ins(29, 2)).resolves.toBeDefined();
    await expect(ins(null, null)).resolves.toBeDefined();
  });
});
