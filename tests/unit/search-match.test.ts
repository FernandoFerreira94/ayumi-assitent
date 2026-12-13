import { describe, expect, it } from "vitest";
import type { SearchItem } from "@/features/search/catalog";
import { nearMiss, normalize, searchCatalog } from "@/features/search/match";

const mk = (id: string, over: Partial<SearchItem> = {}): SearchItem => ({
  id,
  title: id,
  subtitle: "",
  path: "Teste",
  icon: "search",
  tint: "blue",
  keywords: [],
  target: { href: "/agenda" },
  ...over,
});

describe("normalize", () => {
  it("tira acento, pontuação e espaços sobrando", () => {
    expect(normalize("Cartão  de CRÉDITO!")).toBe("cartao de credito");
  });
});

describe("searchCatalog (catálogo real)", () => {
  it("acha a taxa da maquininha", () => {
    expect(searchCatalog("taxa cartao")[0]?.item.id).toBe("taxa-cartao");
  });
  it("aceita começo de palavra", () => {
    expect(searchCatalog("lembr")[0]?.item.id).toBe("lembrete");
  });
  it("aceita sinônimos", () => {
    expect(searchCatalog("zap")[0]?.item.id).toBe("whatsapp");
    expect(searchCatalog("encaixe").map((h) => h.item.id)).toContain("vagas");
    expect(searchCatalog("gasto")[0]?.item.id).toBe("nova-despesa");
  });
  it("tolera 1 erro de digitação em palavra de 4+ letras", () => {
    expect(searchCatalog("lembete").map((h) => h.item.id)).toContain("lembrete");
  });
  it("não tolera erro em palavra de 3 letras", () => {
    const items = [mk("zap", { title: "Zap" })];
    expect(searchCatalog("zep", { items })).toEqual([]);
    expect(searchCatalog("zap", { items })).toHaveLength(1);
  });
  it("todas as palavras precisam bater", () => {
    expect(searchCatalog("taxa xyzw")).toEqual([]);
  });
  it("consulta vazia, só espaço ou só pontuação/curta não acha nada", () => {
    expect(searchCatalog("")).toEqual([]);
    expect(searchCatalog("   ")).toEqual([]);
    expect(searchCatalog("çã?")).toEqual([]);
    expect(searchCatalog("???")).toEqual([]);
  });
  it("ignora palavras de ligação", () => {
    expect(searchCatalog("taxa da cartao")[0]?.item.id).toBe("taxa-cartao");
  });
  it("devolve no máximo 6", () => {
    const items = Array.from({ length: 10 }, (_, i) => mk(`item${i}`, { title: "Cliente" }));
    expect(searchCatalog("cliente", { items })).toHaveLength(6);
    expect(searchCatalog("cliente").length).toBeLessThanOrEqual(6);
  });
});

describe("searchCatalog (filtros e pontuação)", () => {
  it("ownerOnly some para quem não é dono", () => {
    const items = [mk("a", { title: "Equipe", ownerOnly: true })];
    expect(searchCatalog("equipe", { items })).toHaveLength(1);
    expect(searchCatalog("equipe", { items, isOwner: false })).toEqual([]);
  });
  it("flag billing some sem a flag", () => {
    const items = [mk("a", { title: "Cobrança", flag: "billing" })];
    expect(searchCatalog("cobranca", { items })).toEqual([]);
    expect(searchCatalog("cobranca", { items, flags: { billing: true } })).toHaveLength(1);
  });
  it("título pesa mais que subtítulo, mesmo vindo depois no catálogo", () => {
    const items = [mk("b", { title: "Outra coisa", subtitle: "fala de agenda" }), mk("a", { title: "Agenda" })];
    expect(searchCatalog("agenda", { items }).map((h) => h.item.id)).toEqual(["a", "b"]);
  });
  it("empate segue a ordem do catálogo", () => {
    const items = [mk("x", { title: "Agenda" }), mk("y", { title: "Agenda" })];
    expect(searchCatalog("agenda", { items }).map((h) => h.item.id)).toEqual(["x", "y"]);
  });
  it("marca o trecho que bateu no título original", () => {
    const items = [mk("l", { title: "Lembrete do horário" })];
    expect(searchCatalog("lembr", { items })[0]?.ranges.title).toEqual([[0, 5]]);
    expect(searchCatalog("horario", { items })[0]?.ranges.title).toEqual([[12, 19]]);
  });
});

describe("nearMiss", () => {
  it("acha com 1 erro a mais quando a busca normal não acha", () => {
    const items = [mk("l", { title: "Lembrete" })];
    expect(searchCatalog("lmbrte", { items })).toEqual([]);
    expect(nearMiss("lmbrte", { items })?.item.id).toBe("l");
  });
  it("devolve null quando nada se aproxima", () => {
    expect(nearMiss("xyzwq")).toBeNull();
  });
});
