import { describe, expect, it } from "vitest";
import { CHAVES_FALA, fala, versoes } from "@/features/conversa/falas";

const VARS = Object.fromEntries(
  "dia diaMin n hora cliente feitos faltam total quando servico outro nome ultima periodo periodoMin valor oi".split(" ").map((k) => [k, "Ana Paula"]),
);

describe("falas da Bubbly", () => {
  it.each(CHAVES_FALA)("%s: 3 versões ou mais, curtas, sem travessão nem variável solta", (k) => {
    expect(versoes(k, true).length).toBeGreaterThanOrEqual(3);
    for (let v = 0; v < versoes(k).length; v++) {
      const s = fala(k, VARS, v);
      expect(s.length).toBeLessThanOrEqual(140);
      expect(s).not.toMatch(/[—–{}]/);
      expect(s).not.toMatch(/\bIA\b/);
    }
  });
  it("nunca repete a última", () => {
    for (const k of CHAVES_FALA) for (let v = 0; v < 5; v++) expect(fala(k, VARS, v, fala(k, VARS, v))).not.toBe(fala(k, VARS, v));
  });
  it("mascote formal fica sem as versões soltas", () => {
    const todas = versoes("confere");
    expect(versoes("confere", true)).toHaveLength(todas.length - 1);
  });
});
