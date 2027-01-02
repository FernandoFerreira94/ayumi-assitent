// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ler } from "@/features/conversa/leitor";
import type { Memoria, Resposta } from "@/features/conversa/tipos";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("respostas da conversa (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, O: string, corte: string, barba: string, lia: string, rui: string;
  const C: Record<string, string> = {};
  let resolver: typeof import("@/features/conversa/resolver").resolver;
  // Terça, 10:30
  const now = new Date("2031-03-11T10:30:00-03:00");
  const tabelas = ["appointments", "clients", "expenses", "messages", "ai_runs", "client_ledger"];
  const contagem = async () => Promise.all(tabelas.map(async (t) => Number((await admin`select count(*) n from ${admin(t)} where tenant_id = ${T}`)[0]!.n)));
  let antes: number[];

  const cliente = async (t: string, name: string, phone: string | null = null, extra: Record<string, unknown> = {}) => {
    const [r] = await admin`insert into clients ${admin({ tenant_id: t, name, phone_e164: phone, ...extra })} returning id`;
    return (C[name] = r!.id as string);
  };
  const marca = (c: string, pro: string, quando: string, status: string, cents = 5000, s = corte, min = 60) =>
    admin`insert into appointments (tenant_id,client_id,service_id,professional_id,starts_at,ends_at,blocked_until,price_cents,status)
      values (${T},${c},${s},${pro},${quando}::timestamptz,${quando}::timestamptz + ${`${min} minutes`}::interval,${quando}::timestamptz + ${`${min} minutes`}::interval,${cents},${status})`;

  beforeAll(async () => {
    ({ resolver } = await import("@/features/conversa/resolver"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values ('Conversa R') returning id`;
    [{ id: O }] = await admin`insert into tenants (name) values ('Conversa R B') returning id`;
    [{ id: corte }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    [{ id: barba }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Barba',30,3000) returning id`;
    [{ id: lia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Lia',0) returning id`;
    [{ id: rui }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Rui',1) returning id`;
    for (const p of [lia, rui])
      for (const w of [1, 2, 3, 4, 5]) await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T},${p},${w},'09:00','18:00')`;
    await cliente(T, "Ana Lima", "+5511900000101", { birth_day: 13, birth_month: 3 });
    await cliente(T, "Ana Souza", "+5511900000102");
    await cliente(T, "Bruno Reis", "+5511900000103");
    await cliente(T, "José Dias");
    await cliente(T, "Clara Rui");
    await cliente(O, "Zuleide Secreta", "+5511900000199");
    await marca(C["Bruno Reis"]!, lia, "2031-03-11T09:00:00-03:00", "done");
    await marca(C["Ana Lima"]!, lia, "2031-03-11T14:00:00-03:00", "pending_confirmation");
    await marca(C["José Dias"]!, lia, "2031-03-11T16:00:00-03:00", "confirmed", 3000, barba, 30);
    await marca(C["Clara Rui"]!, rui, "2031-03-11T15:00:00-03:00", "confirmed", 9900);
    await marca(C["Bruno Reis"]!, lia, "2031-03-10T11:00:00-03:00", "done", 7000);
    antes = await contagem();
  });
  afterAll(async () => {
    expect(await contagem()).toEqual(antes); // nada gravado em nenhum caso
    await admin`delete from tenants where id in (${T}, ${O})`;
    await admin.end();
  });

  type Papel = "owner" | "admin" | "professional" | "reception";
  const fala = async (texto: string, memoria: Memoria = { campos: {} }, papel: Papel = "owner", extra: { soConsulta?: boolean } = {}): Promise<Resposta> => {
    const servicos = [{ id: corte, name: "Corte" }, { id: barba, name: "Barba" }];
    const professionalId = papel === "professional" ? rui : null;
    const choices = papel === "professional" ? [] : [{ id: lia, label: "Lia", color: "lav" as never }, { id: rui, label: "Rui", color: "lav" as never }];
    return resolver({
      me: { tenantId: T, userId: "u-conversa", userName: "Carla Dias", role: papel, professionalId },
      scope: { filterId: undefined, choices, defaultId: papel === "professional" ? rui : lia },
      leitura: ler(texto, { hoje: "2031-03-11", memoria, servicos }),
      memoria, now, vez: 0, texto, ...extra,
    });
  };
  const tudo = (r: Resposta) => JSON.stringify(r);

  it("agenda de hoje: o que falta, com um comentário só", async () => {
    const r = await fala("como está meu dia?");
    expect(r.falas).toHaveLength(2);
    expect(r.falas[0]).toBe("Já foi 1 e faltam 3. Agora vem Ana, às 14:00.");
    expect(r.cartao).toMatchObject({ k: "agenda", mais: 0, itens: [{ cliente: "Ana Lima", hora: "14:00", aviso: "Sem resposta" }, { cliente: "Clara Rui" }, { cliente: "José Dias" }] });
    expect(r.sugestoes[0]).toBe("O que está pendente?");
  });
  it("dia vazio, próximo e semana", async () => {
    expect((await fala("quem vem amanhã?")).falas[0]).toBe("Amanhã não tem ninguém na agenda.");
    expect((await fala("quem é o próximo?")).falas[0]).toBe("Quem vem é Ana, hoje às 14:00, para Corte.");
    expect((await fala("minha agenda da semana")).falas[0]).toContain("3 atendimentos");
  });
  it("horários livres do dia e do próximo dia aberto", async () => {
    const r = await fala("tem horário livre hoje à tarde?");
    expect(r.cartao).toMatchObject({ k: "livres", dia: "2031-03-11" });
    const horas = r.cartao?.k === "livres" ? r.cartao.itens.map((i) => i.hora) : [];
    expect(horas[0]).toBe("12:00");
    expect(horas).not.toContain("14:00");
    expect(r.cartao?.k === "livres" && r.cartao.itens[0]!.manda).toBe("Marcar dia 11/03 às 12:00");
    const sab = await fala("tem vaga no sábado?");
    expect(sab.falas[0]).toBe("Sábado (15/03) você não abre. O próximo dia com horário é segunda (17/03):");
  });
  it("agendar em partes: duas Anas, serviço, hora, confirmação", async () => {
    let r = await fala("marca a Ana");
    expect(r.cartao).toMatchObject({ k: "clientes", ao: "escolher" });
    expect(r.memoria).toMatchObject({ intencao: "agendar", falta: "cliente" });
    r = await fala("Ana Souza", { ...r.memoria, campos: { ...r.memoria.campos, cliente: "Ana Souza" }, clienteId: C["Ana Souza"] });
    expect(r.memoria).toMatchObject({ falta: "servico", clienteId: C["Ana Souza"] });
    expect(r.sugestoes).toEqual(["Barba", "Corte"]);
    r = await fala("corte", r.memoria);
    expect(r.memoria.falta).toBe("dia");
    r = await fala("amanhã", r.memoria);
    expect(r.memoria).toMatchObject({ falta: "hora", campos: { dia: "2031-03-12" } });
    r = await fala("às 14", r.memoria);
    expect(r.cartao).toMatchObject({ k: "agendar", cliente: "Ana Souza", dia: "2031-03-12", hora: "14:00", centavos: 5000, minutos: 60, avisa: true, profissional: "Lia" });
  });
  it("hora ocupada, fora do expediente e já passada", async () => {
    const r = await fala("marca corte Bruno hoje às 14h");
    expect(r.falas[0]).toBe("Às 14:00 já tem gente. Os mais perto são estes:");
    expect(r.cartao?.k === "livres" && r.cartao.itens.map((i) => i.hora)).toEqual(["12:30", "13:00", "15:00"]);
    expect((await fala("marca corte Bruno hoje às 20h")).falas[0]).toContain("não cabe no seu expediente");
    expect((await fala("marca corte Bruno hoje às 9h")).falas[0]).toContain("já passou");
  });
  it("nome sem acento, com uma letra errada e de ninguém", async () => {
    expect((await fala("ficha do jose dias")).cartao).toMatchObject({ itens: [{ nome: "José Dias", detalhe: "Sem WhatsApp" }] });
    expect((await fala("ficha do Brino")).cartao).toMatchObject({ k: "clientes", ao: "escolher", itens: [{ nome: "Bruno Reis" }] });
    const r = await fala("marca a Teresinha amanhã às 10");
    expect(r.cartao).toEqual({ k: "novo_cliente", nome: "Teresinha", telefone: "" });
    expect(tudo(await fala("ficha da Zuleide"))).not.toContain("Secreta");
  });
  it("id de outra conta ou de outra pessoa não vale", async () => {
    const r = await fala("amanhã", { intencao: "agendar", falta: "dia", clienteId: C["Zuleide Secreta"], campos: { cliente: "Zuleide", servicos: [corte] } });
    expect(tudo(r)).not.toContain("Secreta");
    expect(r.cartao?.k).toBe("novo_cliente");
  });
  it("dinheiro: dona vê tudo, profissional só o dela, gerente e recepção não veem", async () => {
    const r = await fala("quanto entrou hoje?");
    expect(r.cartao).toMatchObject({ k: "valor", centavos: 5000, linhas: [{ rotulo: "1 atendimento concluído" }, { rotulo: "Ainda para receber", centavos: 17900 }] });
    expect((await fala("e ontem?", r.memoria)).cartao).toMatchObject({ centavos: 7000 });
    expect((await fala("quanto entrou hoje?", undefined, "professional")).cartao).toMatchObject({ centavos: 0, linhas: [{}, { centavos: 9900 }] });
    for (const p of ["admin", "reception"] as const) {
      const g = await fala("quanto entrou hoje?", undefined, p);
      expect(g.cartao).toBeUndefined();
      expect(tudo(g)).not.toMatch(/R\$/);
    }
  });
  it("profissional só enxerga a própria agenda e os próprios clientes", async () => {
    expect(tudo(await fala("como está meu dia?", undefined, "professional"))).not.toMatch(/Ana|José/);
    expect((await fala("ficha do Bruno", undefined, "professional")).cartao?.k).toBe("novo_cliente");
  });
  it("despesa: pede o que falta e sugere a categoria", async () => {
    let r = await fala("gastei 80 reais");
    expect(r.memoria.falta).toBe("descricao");
    r = await fala("conta de luz", r.memoria);
    expect(r.cartao).toEqual({ k: "despesa", centavos: 8000, descricao: "Conta de luz", dia: "2031-03-11", categoria: { id: "contas", nome: "Contas" } });
    expect((await fala("gastei 80 com luz", undefined, "reception")).cartao).toBeUndefined();
  });
  it("remarcar e cancelar levam ao horário, sem mexer nele", async () => {
    const r = await fala("cancela a Ana Lima");
    expect(r.cartao).toMatchObject({ k: "horario", acao: "cancelar", cliente: "Ana Lima", href: expect.stringContaining("/calendario?d=2031-03-11&a=") });
    expect((await fala("remarcar Ana Souza")).falas[0]).toBe("Ana não tem horário marcado daqui para a frente.");
  });
  it("cliente novo, que já existe, pendências, aniversários, telas e o que ela não sabe", async () => {
    expect((await fala("cadastra Paula Nunes 11 98888-7777")).cartao).toEqual({ k: "novo_cliente", nome: "Paula Nunes", telefone: "(11) 98888-7777" });
    expect((await fala("cadastra Bruno Reis")).cartao).toMatchObject({ k: "clientes", ao: "abrir" });
    expect((await fala("o que está pendente?")).cartao).toMatchObject({ k: "pendencias", itens: [{ titulo: "Sem confirmar", n: 1 }] });
    expect((await fala("aniversariantes da semana")).cartao).toMatchObject({ itens: [{ nome: "Ana Lima" }] });
    expect((await fala("abre o financeiro")).cartao).toEqual({ k: "abrir", titulo: "Financeiro", href: "/financeiro" });
    expect((await fala("abre o financeiro", undefined, "reception")).cartao).toBeUndefined();
    expect((await fala("qual o sentido da vida")).sugestoes).toHaveLength(3);
    expect((await fala("desfaz isso")).falas[0]).toContain("recente");
  });
  it("conta só para consulta nunca recebe cartão de gravar", async () => {
    for (const t of ["marca corte Bruno amanhã às 10", "gastei 80 com luz", "cadastra Paula Nunes", "ficha da Teresinha", "cancela a Ana Lima"])
      expect(["agendar", "despesa", "novo_cliente", "horario"]).not.toContain((await fala(t, undefined, "owner", { soConsulta: true })).cartao?.k);
  });
  it("oi dá bom dia com o dia em uma frase; obrigado no meio não apaga o assunto", async () => {
    expect((await fala("oi")).falas).toEqual(["Bom dia, Carla! Como posso ajudar?", "Já foi 1 e faltam 3. Agora vem Ana, às 14:00."]);
    const m: Memoria = { intencao: "agendar", falta: "hora", campos: { dia: "2031-03-12" } };
    expect((await fala("obrigada", m)).memoria).toMatchObject(m);
  });
});
