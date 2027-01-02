import { describe, expect, it } from "vitest";
import { ler } from "@/features/conversa/leitor";
import type { Campos, Intencao, Memoria } from "@/features/conversa/tipos";

const servicos = [
  { id: "corte", name: "Corte" },
  { id: "escova", name: "Escova" },
  { id: "gel", name: "Unha em gel" },
];
const le = (t: string, memoria: Memoria = { campos: {} }) => ler(t, { hoje: "2027-01-02", memoria, servicos });

describe("leitor em código", () => {
  it.each<[string, Intencao, Campos]>([
    ["como ta meu dia", "agenda_dia", {}],
    ["quem vem amanhã?", "agenda_dia", { dia: "2027-01-03" }],
    ["quem é o próximo", "proximo", {}],
    ["tem horario livre sabado", "horarios_livres", { dia: "2027-01-02" }],
    ["marca a ana amanha as 14 corte", "agendar", { cliente: "ana", dia: "2027-01-03", hora: "14:00", servicos: ["corte"] }],
    ["Agenda a Maria da Silva sexta às 3 unha em gel", "agendar", { cliente: "Maria da Silva", dia: "2027-01-08", hora: "15:00", servicos: ["gel"] }],
    ["quanto entrou essa semana", "ganhos", { periodo: "semana" }],
    ["gastei 80 com shampoo", "despesa", { valor: 8000, descricao: "shampoo" }],
    ["cadastra a Júlia 12 98888-7777", "novo_cliente", { cliente: "Júlia", telefone: "12988887777" }],
    ["abre os serviços", "abrir_tela", { tela: "/servicos" }],
    ["oi", "saudacao", {}],
    ["valeu", "agradecimento", {}],
    ["desfaz", "desfazer", {}],
    ["cancela a ana amanhã", "cancelar", { cliente: "ana", dia: "2027-01-03" }],
    ["remarca o Beto pra sexta às 10", "remarcar", { cliente: "Beto", dia: "2027-01-08", hora: "10:00" }],
    ["quem não confirmou?", "pendencias", {}],
    ["quem está sumido?", "sumidos", {}],
    ["quem faz aniversário?", "aniversariantes", {}],
    ["o que você faz?", "ajuda", {}],
    ["qual o telefone da Amanda", "cliente", { cliente: "Amanda" }],
  ])("%s", (t, intencao, campos) => {
    expect(le(t)).toEqual({ intencao, campos, certeza: "alta", fonte: "codigo" });
  });

  it("continua o assunto de antes", () => {
    const livres: Memoria = { intencao: "horarios_livres", campos: { dia: "2027-01-03" } };
    expect(le("e na sexta?", livres)).toMatchObject({ intencao: "horarios_livres", campos: { dia: "2027-01-08" }, certeza: "alta" });
    const agendar: Memoria = { intencao: "agendar", campos: { cliente: "Ana", dia: "2027-01-03" }, falta: "hora" };
    expect(le("14", agendar).campos).toMatchObject({ cliente: "Ana", hora: "14:00" });
    expect(le("às 3", agendar).campos.hora).toBe("15:00");
    expect(le("às 14 com escova", agendar).campos).toMatchObject({ cliente: "Ana", hora: "14:00", servicos: ["escova"] });
    expect(le("deixa pra lá", agendar).intencao).toBe("nao");
    expect(le("quanto entrou hoje?", agendar)).toMatchObject({ intencao: "ganhos", campos: { dia: "2027-01-02" }, certeza: "alta" });
    expect(le("e ontem?", { intencao: "ganhos", campos: { periodo: "semana" } }).campos).toEqual({ dia: "2027-01-01" });
    expect(le("marca ela amanhã às 10", { intencao: "cliente", campos: { cliente: "Ana" } }).campos.cliente).toBe("Ana");
  });

  it.each(["acho que a moça de ontem não gostou", "tem como encaixar alguém?", "marca a ana e cancela o beto", "não cancela a ana", "a ana cancelou?"])(
    "na dúvida não crava: %s",
    (t) => expect(le(t).certeza).toBe("baixa"),
  );
});
