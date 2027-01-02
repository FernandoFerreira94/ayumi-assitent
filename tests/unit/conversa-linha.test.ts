import { describe, expect, it } from "vitest";
import { chaveDe, juntar, montarLinha, type Guardada, type Item, type Novidade } from "@/features/conversa/linha";
import type { Msg } from "@/features/conversa/store";
import type { Aviso } from "@/features/notifications/core";

const T = (hm: string, d = "2031-03-12") => new Date(`${d}T${hm}:00-03:00`).toISOString();
const aviso = (id: string, title = id, p: Partial<Aviso> = {}): Aviso => ({ id: id as Aviso["id"], title, hint: "", href: "/", icon: "message", tone: "warning", ...p });
const viva = (id: string, em?: string, title?: string, p?: Partial<Aviso>): Novidade => {
  const a = aviso(id, title, p);
  return { chave: chaveDe(a), aviso: a, em };
};
const msg = (id: number, em: string): Msg => ({ id, em, eu: false, texto: `m${id}` });
const forma = (l: Item[]) => l.map((i) => (i.t === "dia" ? i.rotulo : i.t === "msg" ? i.msg.texto : i.t === "novidade" ? i.n.aviso.id : `${i.t}:${i.n}`));
const agora = new Date(T("10:00"));
const linha = (msgs: Msg[], novidades: Guardada[], corte = "", tudo = false) => forma(montarLinha({ msgs, novidades, corte, agora, tudo }));

describe("juntar", () => {
  it("as novas entram em ordem do que aconteceu, com a hora de verdade", () => {
    const g = juntar({ guardadas: [], vivas: [viva("noreply-2", T("09:00")), viva("noreply-1", T("18:40", "2031-03-11"))], agora: T("10:00") });
    expect(g.map((x) => [x.aviso.id, x.em, x.chegou])).toEqual([
      ["noreply-1", T("18:40", "2031-03-11"), T("10:00")],
      ["noreply-2", T("09:00"), T("10:00")],
    ]);
  });
  it("sem hora da fonte, ou com o relógio do aparelho atrasado, vale a chegada", () => {
    const g = juntar({ guardadas: [], vivas: [viva("whatsapp"), viva("noreply-1", T("10:05"))], agora: T("10:00") });
    expect(g.map((x) => x.em)).toEqual([T("10:00"), T("10:00")]);
  });
  it("a mesma nunca duplica e o texto novo volta como nova", () => {
    const a = juntar({ guardadas: [], vivas: [viva("message-c", T("09:00"), "Ana quer remarcar")], agora: T("09:01") });
    const b = juntar({ guardadas: a, vivas: [viva("message-c", T("09:00"), "Ana quer remarcar")], agora: T("10:00") });
    expect(b).toEqual(a);
    const c = juntar({ guardadas: b, vivas: [viva("message-c", T("09:30"), "Ana quer cancelar o horário")], agora: T("10:00") });
    expect(c.map((x) => [x.aviso.title, x.chegou])).toEqual([["Ana quer cancelar o horário", T("10:00")]]);
  });
  it("sumiu do servidor: fica na história como resolvida; voltou: espera de novo", () => {
    const a = juntar({ guardadas: [], vivas: [viva("noreply-1"), viva("joined-1")], agora: T("09:00") });
    const b = juntar({ guardadas: a, vivas: [], agora: T("10:00") });
    expect(b.map((x) => x.fim)).toEqual(["Já resolvido", "Já visto"]);
    const c = juntar({ guardadas: b, vivas: [viva("noreply-1")], agora: T("10:01") });
    expect(c[0]!.fim).toBeUndefined();
    expect(c[0]!.chegou).toBe(T("09:00"));
  });
  it("resolvida aqui continua resolvida, com o servidor mandando ou não", () => {
    const g: Guardada[] = [{ ...viva("noreply-1"), em: T("09:00"), chegou: T("09:00"), fim: "Pedido de confirmação enviado" }];
    expect(juntar({ guardadas: g, vivas: [viva("noreply-1")], agora: T("10:00") })[0]!.fim).toBe("Pedido de confirmação enviado");
    expect(juntar({ guardadas: g, vivas: [], agora: T("10:00") })[0]!.fim).toBe("Pedido de confirmação enviado");
  });
  it("vaga que andou de horário é a mesma; fechou, some", () => {
    const w = (time: string) => viva(`waitlist-${time}`, undefined, `Abriu hoje às ${time}`, { waitlist: { entryId: "e", clientId: "c", date: "2031-03-12", time, serviceIds: ["s"], chatText: "", entries: [] } });
    const a = juntar({ guardadas: [], vivas: [w("10h")], agora: T("09:00") });
    const b = juntar({ guardadas: a, vivas: [w("10h30")], agora: T("10:00") });
    expect(b).toHaveLength(1);
    expect(b[0]!.aviso.title).toContain("10h30");
    expect(juntar({ guardadas: b, vivas: [], agora: T("10:00") })).toEqual([]);
  });
  it("guarda 7 dias", () => {
    const g: Guardada[] = [{ ...viva("noreply-1"), em: T("09:00", "2031-03-04"), chegou: T("09:00", "2031-03-04"), fim: "Ok" }];
    expect(juntar({ guardadas: g, vivas: [], agora: T("10:00") })).toEqual([]);
  });
});

describe("linha da conversa", () => {
  const n = (id: string, chegou: string): Guardada => ({ ...viva(id), em: chegou, chegou });
  it("mistura conversa e novidade por horário, com um separador por dia", () => {
    expect(linha([msg(1, T("08:00", "2031-03-10")), msg(2, T("09:00"))], [n("noreply-1", T("20:00", "2031-03-11"))], T("09:30"))).toEqual([
      "Segunda (10/03)", "m1", "Ontem", "noreply-1", "Hoje", "m2",
    ]);
  });
  it("Novo aparece uma vez, antes da primeira que chegou depois do corte", () => {
    expect(linha([msg(1, T("08:00")), msg(2, T("09:50"))], [n("noreply-1", T("08:30")), n("noreply-2", T("09:40")), n("noreply-3", T("09:55"))], T("09:00"))).toEqual([
      "Hoje", "m1", "noreply-1", "novo:2", "noreply-2", "m2", "noreply-3",
    ]);
  });
  it("sem novidade nova, sem Novo", () => {
    expect(linha([msg(1, T("09:50"))], [n("noreply-1", T("08:30"))], T("09:00"))).toEqual(["Hoje", "noreply-1", "m1"]);
  });
  it("muitas de uma vez: as 6 últimas e o resto em Ver mais", () => {
    const m = Array.from({ length: 15 }, (_, i) => n(`noreply-${i}`, T("09:40")));
    expect(linha([], m, T("09:00")).slice(0, 4)).toEqual(["Hoje", "novo:15", "mais:9", "noreply-9"]);
    expect(linha([], m, T("09:00"), true)).toHaveLength(17);
  });
});
