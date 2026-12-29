// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const bom = "\uFEFF";
const now = new Date("2026-11-29T18:00:00-03:00");

d("exportar meus dados (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, C: string;
  let exportTenantData: typeof import("@/features/salon/export-data").exportTenantData;

  beforeAll(async () => {
    ({ exportTenantData } = await import("@/features/salon/export-data"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name, owner_name, business_phone, segments) values ('Estúdio A', 'Ana Dona', '+5511977770000', '{nail_designer,cabeleireiro}') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
    [{ id: C }] = await admin`insert into tenants (name) values ('Estúdio C') returning id`;

    const [{ id: ana }] =
      await admin`insert into clients (tenant_id,name,phone_e164,email) values (${A},'Ana Souza','+5511977775555','ana@t.test') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Corte',60,8000) returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${A},${ana},${svc},'2026-11-29T12:00:00Z','2026-11-29T13:00:00Z',8000,'confirmed')`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${A},${ana},${svc},'2026-11-02T15:00:00-03:00','2026-11-02T16:00:00-03:00',485000,'done')`;
    await admin`insert into expenses (tenant_id, spent_on, amount_cents, category, note)
      values (${A}, '2026-11-01', 15000, 'produtos', 'alicate')`;

    const [{ id: bia }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${B},'Bia Lima','+5511977776666') returning id`;
    const [{ id: svcB }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${B},'Hidratação',60,9000) returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${B},${bia},${svcB},'2026-11-29T15:00:00Z','2026-11-29T16:00:00Z',9000,'confirmed')`;
    await admin`insert into expenses (tenant_id, spent_on, amount_cents, category, note)
      values (${B}, '2026-11-02', 20000, 'aluguel', 'sala')`;
  });
  afterAll(async () => admin.end());

  it("monta as planilhas do estúdio, com o nome do serviço, e não vaza o outro", async () => {
    const files = await exportTenantData(A, now);
    expect(files.clientes).toContain("Ana Souza");
    expect(files.clientes).toContain("ana@t.test");
    expect(files.clientes).not.toContain("Bia");
    expect(files.agendamentos).toContain("Corte");
    expect(files.agendamentos).toContain("80,00");
    expect(files.agendamentos).toContain("confirmed");
    expect(files.agendamentos).toContain("done");
    expect(files.agendamentos).toContain("4850,00");
    expect(files.agendamentos).not.toContain("Hidratação");
    expect(files.agendamentos).not.toContain("Bia");
    expect(files.despesas).toContain("150,00");
    expect(files.despesas).toContain("alicate");
    expect(files.despesas).not.toContain("sala");
    expect(files.despesas).not.toContain("Estúdio B");
  });

  it("Agenda automática: ajustes e mensagens da IA só deste estúdio; sem uso, não vem", async () => {
    expect((await exportTenantData(A, now)).agendaAutomatica).toBeNull();
    for (const [t, phone, body] of [[A, "+5511911110000", "tem vaga?"], [B, "+5511922220000", "segredo da B"]] as const) {
      await admin`insert into ai_agent_config (tenant_id, enabled) values (${t}, true)`;
      const [{ id }] = await admin`insert into ai_conversations (tenant_id, phone) values (${t}, ${phone}) returning id`;
      await admin`insert into ai_guest_messages (tenant_id, conversation_id, direction, body) values (${t}, ${id}, 'in', ${body})`;
    }
    await admin`insert into messages (tenant_id, client_id, direction, kind, body)
      select ${A}, id, 'out', 'ai', 'Tenho às 10h' from clients where tenant_id = ${A}`;
    const csv = (await exportTenantData(A, now)).agendaAutomatica!;
    expect(csv).toContain("Agenda automática;Ligada");
    expect(csv).toContain("+5511911110000;Contato;tem vaga?");
    expect(csv).toContain("Ana Souza;IA;Tenho às 10h");
    expect(csv).not.toContain("segredo da B");
  });

  it("pacotes, carteira e fichas: só quando há, e só deste estabelecimento", async () => {
    const vazio = await exportTenantData(A, now);
    expect([vazio.pacotes, vazio.carteira, vazio.fichas]).toEqual([null, null, null]);

    for (const [t, nome] of [[A, "Ana Souza"], [B, "Bia Lima"]] as const) {
      const [{ id: cli }] = await admin`select id from clients where tenant_id = ${t} and name = ${nome}`;
      const [{ id: svc }] = await admin`select id from services where tenant_id = ${t} limit 1`;
      const [{ id: pac }] = await admin`insert into client_packages (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, expires_on)
        values (${t}, ${cli}, ${"Pacote " + nome}, ${svc}, ${[svc]}, 5, 30000, '2026-11-01', '2027-03-01') returning id`;
      await admin`insert into client_ledger (tenant_id, client_id, client_package_id, kind, sessions, occurred_at)
        values (${t}, ${cli}, ${pac}, 'session_grant', 5, '2026-11-01T12:00:00Z'), (${t}, ${cli}, ${pac}, 'session_reserve', 2, '2026-11-02T12:00:00Z')`;
      await admin`insert into client_ledger (tenant_id, client_id, kind, amount_cents, method, reason, occurred_at)
        values (${t}, ${cli}, 'credit_in', 2500, 'pix', ${"=motivo " + nome}, '2026-11-03T12:00:00Z')`;
      await admin`insert into client_fichas (tenant_id, client_id, kind, data) values (${t}, ${cli}, 'color', ${admin.json({ solto: nome })})`;
    }

    const files = await exportTenantData(A, now);
    expect(files.pacotes).toContain("Ana Souza;Pacote Ana Souza;5;3;300,00;2026-11-01;2027-03-01;Ativo");
    expect(files.carteira).toContain("Ana Souza;Crédito;25,00;0;pix;'=motivo Ana Souza");
    expect(files.fichas).toContain('Ana Souza;Coloração;;"{""solto"":""Ana Souza""}"');
    for (const csv of [files.pacotes, files.carteira, files.fichas]) expect(csv).not.toContain("Bia");
  });

  it("despesas.csv é o demonstrativo: perfil, receita só de concluídos e isolamento", async () => {
    const files = await exportTenantData(A, now);
    const lines = files.despesas.slice(bom.length).split("\r\n");
    expect(lines).toEqual([
      "Bubbly · Demonstrativo de despesas e lucro;;;",
      "Estabelecimento;Estúdio A;;",
      "Responsável;Ana Dona;;",
      "Telefone;(11) 97777-0000;;",
      "Segmentos;Nail designer (manicure e pedicure), Cabeleireiro(a) / hair stylist;;",
      "Período;01/11/2026 a 02/11/2026;;",
      "Gerado em;29/11/2026;;",
      ";;;",
      "RESUMO;;;",
      "Receita (atendimentos concluídos);4.850,00;;",
      "Despesas;150,00;;",
      "Lucro;4.700,00;;",
      ";;;",
      "DESPESAS;;;",
      "data;valor;categoria;nota",
      "01/11/2026;150,00;Produtos;alicate",
    ]);
    // confirmed de 80,00 e os dados do estúdio B não entram no resumo
    expect(files.despesas).not.toContain("80,00");
    expect(files.despesas).not.toContain("90,00");
    expect(files.despesas).not.toContain("200,00");
  });

  it("estúdio sem clientes, agendamentos ou despesas ainda traz o cabeçalho e o resumo zerado", async () => {
    const files = await exportTenantData(C, now);
    expect(files.clientes).toBe(`${bom}nome;telefone;email;observacoes`);
    expect(files.agendamentos).toBe(`${bom}inicio;cliente;servicos;valor;status`);
    expect(files.despesas.slice(bom.length).split("\r\n")).toEqual([
      "Bubbly · Demonstrativo de despesas e lucro;;;",
      "Estabelecimento;Estúdio C;;",
      "Responsável;;;",
      "Telefone;;;",
      "Segmentos;;;",
      "Período;-;;",
      "Gerado em;29/11/2026;;",
      ";;;",
      "RESUMO;;;",
      "Receita (atendimentos concluídos);0,00;;",
      "Despesas;0,00;;",
      "Lucro;0,00;;",
      ";;;",
      "DESPESAS;;;",
      "data;valor;categoria;nota",
    ]);
  });
});
