import { describe, expect, it } from "vitest";
import { diaDe, humorAgora } from "@/components/brand/humor";

const base = { recebeu: false, toques: 0, dia: "normal" as const, hora: 14 as number | null };
const de = (over: Partial<Parameters<typeof humorAgora>[0]>) => humorAgora({ ...base, ...over });

describe("humorAgora", () => {
  it("sem hora (servidor) ou no meio da tarde fica neutro", () => {
    expect(de({})).toEqual({ mood: "neutral" });
    expect(de({ hora: null })).toEqual({ mood: "neutral" });
  });
  it.each([
    [6, { mood: "sono", objeto: "cafe" }],
    [9, { mood: "happy", objeto: "cafe" }],
    [18, { mood: "relax" }],
    [21, { mood: "sono" }],
  ])("às %ih", (hora, humor) => expect(de({ hora })).toEqual(humor));
  it.each([23, 4])("de madrugada (%ih) dorme, mesmo com o dia concluído", (hora) => {
    expect(de({ hora })).toEqual({ mood: "dormindo", objeto: "cobertor" });
    expect(de({ hora, dia: "fim" })).toEqual({ mood: "dormindo", objeto: "cobertor" });
  });
  it("conforme o dia", () => {
    expect(de({ dia: "cheio" })).toEqual({ mood: "estrela" });
    expect(de({ dia: "livre" })).toEqual({ mood: "relax", objeto: "agua" });
    expect(de({ dia: "fim" })).toEqual({ mood: "orgulho", objeto: "festa" });
  });
  it("o toque passa na frente, e de madrugada o primeiro acorda", () => {
    expect([1, 2, 3, 4].map((toques) => de({ toques }).mood)).toEqual(["wink", "riso", "amor", "tonto"]);
    expect(de({ toques: 1, hora: 23 })).toEqual({ mood: "alert" });
    expect(de({ toques: 2, hora: 23 })).toEqual({ mood: "riso" });
  });
  it("dinheiro que entrou ganha de tudo", () => {
    expect(de({ recebeu: true, toques: 3, hora: 23 })).toEqual({ mood: "estrela", objeto: "moeda" });
  });
});

describe("diaDe", () => {
  it.each([
    [{ active: 2, allDone: true }, ["15:00"], "fim"],
    [{ active: 0, allDone: false }, [], "livre"],
    [{ active: 3, allDone: false }, [], "cheio"],
    [{ active: 3, allDone: false }, null, "normal"],
    [{ active: 3, allDone: false }, ["15:00"], "normal"],
  ] as const)("%o com vagas %o é %s", (b, livres, dia) => {
    expect(diaDe(b, livres as string[] | null)).toBe(dia);
  });
});
