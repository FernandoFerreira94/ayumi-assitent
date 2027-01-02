import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { Resposta } from "@/features/conversa/tipos";

const acoes = vi.hoisted(() => ({ conversar: vi.fn(), abertura: vi.fn() }));
vi.mock("@/features/conversa/actions", () => acoes);

const resp = (p: Partial<Resposta> = {}) => ({ ok: true as const, data: { falas: ["Oi!"], cara: { mood: "happy" as const }, sugestoes: ["E amanhã?"], memoria: { campos: {} }, ...p } });
const novo = async () => {
  vi.resetModules();
  const s = await import("@/features/conversa/store");
  const { renderHook } = await import("@testing-library/react");
  const { result } = renderHook(() => s.useConversa());
  return { ...s, ver: () => result.current };
};
const textos = (v: { msgs: { texto: string }[] }) => v.msgs.map((m) => m.texto);
const anda = async (ms = 0) => {
  const { act } = await import("@testing-library/react");
  await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
};

describe("conversa no aparelho", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date("2031-03-11T10:00:00-03:00") });
    acoes.conversar.mockReset().mockResolvedValue(resp());
    acoes.abertura.mockReset().mockResolvedValue(resp({ falas: ["Bom dia!"] }));
  });
  afterEach(() => vi.useRealTimers());

  it("minha fala aparece na hora; a resposta chega em partes, com o cartão na última", async () => {
    acoes.conversar.mockResolvedValue(resp({ falas: ["Um", "Dois"], cartao: { k: "abrir", titulo: "Financeiro", href: "/financeiro" } }));
    const c = await novo();
    c.iniciar("t:u");
    void c.enviar("  oi ");
    await anda();
    expect(textos(c.ver())).toEqual(["oi", "Um"]);
    expect(c.ver().pensando).toBe(true);
    await anda(c.ENTRE_FALAS_MS);
    expect(textos(c.ver())).toEqual(["oi", "Um", "Dois"]);
    expect(c.ver().msgs.map((m) => !!m.cartao)).toEqual([false, false, true]);
    expect(c.ver()).toMatchObject({ pensando: false, sugestoes: ["E amanhã?"] });
  });

  it("dois envios seguidos entram em fila, e o segundo leva a memória do primeiro", async () => {
    const m = { intencao: "agendar" as const, campos: { cliente: "Ana" } };
    acoes.conversar.mockResolvedValueOnce(resp({ falas: ["A"], memoria: m })).mockResolvedValueOnce(resp({ falas: ["B"] }));
    const c = await novo();
    c.iniciar("t:u");
    void c.enviar("um");
    void c.enviar("dois");
    await anda(1000);
    expect(textos(c.ver())).toEqual(["um", "dois", "A", "B"]);
    expect(acoes.conversar.mock.calls[1]![1]).toEqual(m);
    expect(acoes.conversar.mock.calls[0]![2]).toEqual([]);
  });

  it("sem internet mostra o erro; tentar de novo reenvia o mesmo texto uma vez", async () => {
    acoes.conversar.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const c = await novo();
    c.iniciar("t:u");
    void c.enviar("quanto entrou");
    await anda(10);
    const erro = c.ver().msgs.at(-1)!;
    expect(erro.falhou).toBe("quanto entrou");
    c.tentarDeNovo(erro.id);
    await anda(10);
    expect(textos(c.ver())).toEqual(["quanto entrou", "Oi!"]);
  });

  it("limpar no meio do caminho descarta a resposta que chegar", async () => {
    let solta: (v: unknown) => void = () => {};
    acoes.conversar.mockReturnValue(new Promise((r) => (solta = r)));
    const c = await novo();
    c.iniciar("t:u");
    void c.enviar("oi");
    c.limparConversa();
    solta(resp());
    await anda(1000);
    expect(c.ver().msgs).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it("volta com o que foi dito, por conta; mais de 7 dias some; só as últimas 80", async () => {
    let c = await novo();
    c.iniciar("t:u");
    for (let i = 0; i < 50; i++) void c.enviar(`m${i}`);
    await anda(1000);
    c = await novo();
    c.iniciar("t:outra");
    expect(c.ver().msgs).toEqual([]);
    c = await novo();
    c.iniciar("t:u");
    await anda();
    expect(c.ver().msgs).toHaveLength(80);
    vi.setSystemTime(new Date("2031-03-19T10:00:00-03:00"));
    c = await novo();
    c.iniciar("t:u");
    await anda();
    expect(c.ver().msgs).toEqual([]);
  });

  it("cumprimenta só quando a conversa estava parada, e o assunto velho não volta", async () => {
    acoes.conversar.mockResolvedValue(resp({ memoria: { intencao: "agendar", campos: {}, falta: "dia" } }));
    let c = await novo();
    c.iniciar("t:u");
    await c.cumprimentar();
    void c.enviar("marca");
    await anda(10);
    await c.cumprimentar();
    expect(acoes.abertura).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2031-03-11T11:00:00-03:00"));
    c = await novo();
    c.iniciar("t:u");
    expect(c.lerMemoria()).toEqual({ campos: {} });
    await c.cumprimentar();
    expect(acoes.abertura).toHaveBeenCalledTimes(2);
  });

  it("cartão novo do mesmo tipo aposenta o anterior", async () => {
    acoes.conversar.mockResolvedValue(resp({ cartao: { k: "novo_cliente", nome: "A", telefone: "" } }));
    const c = await novo();
    c.iniciar("t:u");
    void c.enviar("a");
    void c.enviar("b");
    await anda(10);
    expect(c.ver().msgs.filter((m) => m.cartao).map((m) => m.feito)).toEqual(["velho", undefined]);
  });

  it("aparelho que bloqueia o armazenamento continua conversando", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("bloqueado"); });
    const c = await novo();
    c.iniciar("t:u");
    void c.enviar("oi");
    await anda(10);
    expect(textos(c.ver())).toEqual(["oi", "Oi!"]);
    vi.restoreAllMocks();
  });
});
