// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const DATE = "2030-05-14"; // terça
const EARLY = new Date("2030-05-01T12:00:00-03:00");
const at = (date: string, time: string) => `${date} ${time}-03`;

d("agendamento online: leitura pública e ajustes (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, svcShown: string, svcHidden: string, svcDeposit: string, cli: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let savePublicSettings: typeof import("@/features/public-booking/settings").savePublicSettings;
  let loadPublicPage: typeof import("@/features/public-booking/public").loadPublicPage;
  let loadPublicSlots: typeof import("@/features/public-booking/public").loadPublicSlots;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ savePublicSettings } = await import("@/features/public-booking/settings"));
    ({ loadPublicPage, loadPublicSlots } = await import("@/features/public-booking/public"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance) values ('Studio Ana', 'inst-a') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Outro Estúdio') returning id`;
    [{ id: svcShown }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza de pele',60,12000) returning id`;
    [{ id: svcHidden }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Escondido',30,5000) returning id`;
    [{ id: svcDeposit }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,deposit_required) values (${A},'Peeling',90,20000,true) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria Segredo','+5511977774444') returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${A},2,'09:00','12:00')`;
  });
  afterAll(async () => admin.end());

  const save = (tenantId: string, over: Partial<Parameters<typeof savePublicSettings>[2]> = {}) =>
    withTenant(tenantId, (tx) =>
      savePublicSettings(tx, tenantId, {
        on: true,
        slug: "studio-ana",
        needsOk: false,
        serviceIds: [svcShown, svcDeposit],
        windowDays: 14,
        payFull: false,
        waitlistOn: true,
        ...over,
      }),
    );

  it("ligar sem WhatsApp falha com WHATSAPP_REQUIRED", async () => {
    const r = await save(B, { slug: "outro-estudio", serviceIds: [] });
    expect(r).toMatchObject({ ok: false, code: "WHATSAPP_REQUIRED" });
  });

  it("link desligado: a página não existe", async () => {
    expect(await loadPublicPage("studio-ana", EARLY)).toBeNull();
  });

  it("endereço reservado ou inválido é recusado", async () => {
    expect(await save(A, { slug: "admin" })).toMatchObject({ ok: false, code: "SLUG_RESERVED" });
    expect(await save(A, { slug: "ab" })).toMatchObject({ ok: false, code: "VALIDATION", field: "slug" });
  });

  it("liga, e a página mostra só serviço visível, com needsDeposit", async () => {
    expect(await save(A)).toMatchObject({ ok: true });
    const page = await loadPublicPage("studio-ana", EARLY);
    expect(page?.name).toBe("Studio Ana");
    // "Escondido" ficou fora da lista salva
    expect(page!.services.map((s) => s.name).sort()).toEqual(["Limpeza de pele", "Peeling"]);
    expect(page!.services.find((s) => s.name === "Peeling")?.needsDeposit).toBe(true);
    expect(page!.services.find((s) => s.name === "Limpeza de pele")?.needsDeposit).toBe(false);
    expect(page!.services.find((s) => s.id === svcHidden)).toBeUndefined();
  });

  it("slug repetido em outro estabelecimento: SLUG_TAKEN, e a transação segue viva", async () => {
    await admin`update tenants set whatsapp_instance = 'inst-b' where id = ${B}`;
    const r = await save(B, { slug: "studio-ana", serviceIds: [] });
    expect(r).toMatchObject({ ok: false, code: "SLUG_TAKEN" });
    expect(await save(B, { slug: "outro-estudio", serviceIds: [] })).toMatchObject({ ok: true });
  });

  it("horários públicos: só HH:mm, sem nome de cliente nem id de agendamento", async () => {
    const [{ id: apptId }] = await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,blocked_until,status)
      values (${A},${cli},${svcShown},12000,${at(DATE, "10:00")}::timestamptz,${at(DATE, "11:00")}::timestamptz,${at(DATE, "11:00")}::timestamptz,'confirmed') returning id`;
    const slots = await loadPublicSlots("studio-ana", svcShown, DATE, EARLY);
    // Expediente 09:00-12:00, serviço de 60 min, 10:00-11:00 ocupado: sobram 09:00-10:00 e 11:00-12:00, então só 09:00 e 11:00 começam um serviço inteiro.
    expect(slots).toEqual([{ date: DATE, times: ["09:00", "11:00"] }]);
    const json = JSON.stringify(slots);
    expect(json).not.toContain("Maria");
    expect(json).not.toContain("Segredo");
    expect(json).not.toContain(apptId);
    expect(json).not.toContain(cli);
    expect(Object.keys(slots![0]).sort()).toEqual(["date", "times"]);
  });

  it("sobre o salão: só bairro e cidade, nunca a rua", async () => {
    const empty = (await loadPublicPage("studio-ana", EARLY))!.info;
    expect(empty).toEqual({
      openToday: false,
      todayText: "Hoje não atende", // EARLY é quarta e o salão só abre terça
      hours: [{ days: "Ter", time: "09:00 às 12:00" }],
      area: null,
      instagram: null,
      noticeHours: 24,
    });
    await admin`update tenants set address = 'Rua das Flores, 430 - Centro, São José dos Campos - SP',
      address_street = 'Rua das Flores', address_number = '430', address_district = 'Centro',
      address_city = 'São José dos Campos', instagram = '@studio.ana' where id = ${A}`;
    const page = (await loadPublicPage("studio-ana", EARLY))!;
    expect(page.info).toMatchObject({ area: "Centro, São José dos Campos", instagram: "studio.ana" });
    expect(JSON.stringify(page)).not.toContain("Flores");
    // o número só se confere em `info`: nos ids da página "430" pode aparecer por acaso
    expect(JSON.stringify(page.info)).not.toContain("430");
  });

  it("expediente soma as profissionais ativas; quem não salvou o seu vale o padrão", async () => {
    const [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${A},'Bia',9) returning id`;
    expect((await loadPublicPage("studio-ana", EARLY))!.info.hours).toEqual([{ days: "Seg a sáb", time: "09:00 às 18:00" }]);
    await admin`delete from professionals where id = ${bia}`;
  });

  it("serviço pausado mantém a visibilidade; id de outro estabelecimento não muda nada", async () => {
    const [{ id: paused }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,active,public_visible) values (${A},'Pausado',30,5000,false,true) returning id`;
    const [{ id: foreign }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,public_visible) values (${B},'De B',30,5000,false) returning id`;
    expect(await save(A, { serviceIds: [svcShown, svcDeposit, foreign] })).toMatchObject({ ok: true });
    const [p] = await admin`select public_visible from services where id = ${paused}`;
    const [f] = await admin`select public_visible from services where id = ${foreign}`;
    expect(p.public_visible).toBe(true);
    expect(f.public_visible).toBe(false);
  });

  it("serviço escondido, com sinal obrigatório ou data inválida não devolve horários", async () => {
    expect(await loadPublicSlots("studio-ana", svcHidden, DATE, EARLY)).toBeNull();
    expect(await loadPublicSlots("studio-ana", svcDeposit, DATE, EARLY)).toBeNull();
    expect(await loadPublicSlots("studio-ana", svcShown, "lixo", EARLY)).toBeNull();
  });

  it("a janela é de 14 dias a partir de hoje", async () => {
    // terças: 07/05 (6 dias) e 14/05 (13 dias) entram; 21/05 (20 dias) fica fora
    const dates = (await loadPublicSlots("studio-ana", svcShown, "2030-05-01", EARLY))!.map((x) => x.date);
    expect(dates).toEqual(["2030-05-07", DATE]);
    expect(await loadPublicSlots("studio-ana", svcShown, "2030-05-21", EARLY)).toEqual([]);
  });
  it("conta em só consulta ou encerrada: o link se comporta como desligado", async () => {
    expect(await loadPublicPage("studio-ana", EARLY)).not.toBeNull();
    for (const col of ["read_only_since", "closed_at"]) {
      await admin.unsafe(`update tenants set ${col} = now() where id = '${A}'`);
      expect(await loadPublicPage("studio-ana", EARLY)).toBeNull();
      expect(await loadPublicSlots("studio-ana", svcShown, DATE, EARLY)).toBeNull();
      await admin.unsafe(`update tenants set ${col} = null where id = '${A}'`);
    }
    expect(await loadPublicPage("studio-ana", EARLY)).not.toBeNull();
  });

  describe("meio de receber e sinal geral", () => {
    let salonPayWay: typeof import("@/features/public-booking/pay-way").salonPayWay;
    beforeAll(async () => {
      ({ salonPayWay } = await import("@/features/public-booking/pay-way"));
      await save(A);
    });
    afterAll(async () => {
      await admin`delete from payment_accounts where tenant_id = ${A}`;
      await admin`update tenants set deposit_mode = 'pix_key', pix_key = null, public_deposit = false where id = ${A}`;
    });
    const way = () => withTenant(A, (tx) => salonPayWay(tx, A));
    const mode = (m: string, key: string | null) => admin`update tenants set deposit_mode = ${m}, pix_key = ${key} where id = ${A}`;
    const account = async (status: string) => {
      await admin`delete from payment_accounts where tenant_id = ${A}`;
      await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at,status)
        values (${A},'555','x',false,${new Date(EARLY.getTime() + 9e9)},${status})`;
    };

    it("Pix com chave reconhecida; chave vazia ou ilegível não recebe", async () => {
      await mode("pix_key", "ana@studio.com");
      expect(await way()).toBe("pix");
      await mode("pix_key", "minha chave");
      expect(await way()).toBeNull();
      await mode("pix_key", null);
      expect(await way()).toBeNull();
    });

    it("Mercado Pago em uso e ativo vence a chave; caído sem chave não sobra meio", async () => {
      await account("active");
      await mode("mercadopago", "ana@studio.com");
      expect(await way()).toBe("mercadopago");
      await account("revoked");
      expect(await way()).toBe("pix");
      await mode("mercadopago", null);
      expect(await way()).toBeNull();
      await admin`update tenants set public_deposit = true where id = ${A}`;
      const page = await loadPublicPage("studio-ana", EARLY);
      expect(page!.services.find((s) => s.id === svcShown)).toMatchObject({ payOptions: ["local"], needsDeposit: false, way: null });
    });

    it("sinal geral: todo serviço pede sinal, mas a lista de espera segue a marca do serviço", async () => {
      await mode("pix_key", "ana@studio.com");
      await admin`update tenants set public_deposit = true, deposit_pct = 30 where id = ${A}`;
      const page = await loadPublicPage("studio-ana", EARLY);
      expect(page!.services.find((s) => s.id === svcShown)).toMatchObject({ payOptions: ["deposit"], needsDeposit: true, way: "pix", waitlist: true });
      expect(page!.services.find((s) => s.id === svcDeposit)).toMatchObject({ payOptions: ["deposit"], waitlist: false });
    });
  });

});
