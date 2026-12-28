import { describe, expect, it } from "vitest";
import { ajudaDoNome, normaliza } from "@/features/ajuda-acoes/achar";
import { AJUDAS } from "@/features/ajuda-acoes/catalogo";
import { SEM_AJUDA } from "@/features/ajuda-acoes/sem-ajuda";
import { botoesDoCodigo } from "./ajuda-botoes";

const botoes = botoesDoCodigo();
const fora = new Set(SEM_AJUDA.map(normaliza));

describe("catálogo de ajuda", () => {
  it("ids e nomes não se repetem, textos são curtos e sem travessão", () => {
    const ids = AJUDAS.map((a) => a.id);
    expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    const nomes = AJUDAS.flatMap((a) => (a.rotulos ?? []).map(normaliza));
    expect(nomes.filter((x, i) => nomes.indexOf(x) !== i)).toEqual([]);
    expect(AJUDAS.filter((a) => a.texto.length > 240 || /—/.test(a.texto + a.titulo)).map((a) => a.id)).toEqual([]);
  });

  it("todo data-ajuda escrito nas telas existe", () => {
    const ids = new Set(AJUDAS.map((a) => a.id));
    const soltos = botoes.flatMap((b) =>
      b.ajuda && !b.ajuda.startsWith("{") && !ids.has(b.ajuda) ? [`${b.ajuda} @ ${b.onde}`] : [],
    );
    expect(soltos).toEqual([]);
  });

  it("todo botão com nome escrito tem explicação ou está marcado como não sendo ação", () => {
    const faltam = botoes.flatMap((b) => {
      if (b.ajuda !== null || !b.nomes.length) return [];
      if (b.nomes.some((n) => ajudaDoNome(n)) || b.nomes.every((n) => fora.has(normaliza(n)))) return [];
      return [`${b.nomes.join(" | ")} @ ${b.onde}`];
    });
    expect(faltam).toEqual([]);
  });
});
