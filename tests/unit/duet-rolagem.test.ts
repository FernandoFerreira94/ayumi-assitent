import { describe, expect, it } from "vitest";
import { encolhe } from "@/features/duet/rolagem";

const rola = (ys: number[], raiz: boolean, mini = false) =>
  ys.reduce((s, y) => encolhe(s, y, raiz), { y: 0, mini });

describe("barra que encolhe ao rolar", () => {
  it("desce 24 px encolhe; subir um pouco devolve", () => {
    expect(rola([20], true).mini).toBe(false);
    expect(rola([30], true).mini).toBe(true);
    expect(rola([30, 300, 290], true).mini).toBe(true);
    expect(rola([30, 300, 280], true).mini).toBe(false);
  });

  it("vale de onde a rolagem virou, não do topo", () => {
    expect(rola([300, 280, 300], true).mini).toBe(false);
    expect(rola([300, 280, 306], true).mini).toBe(true);
  });

  it("no topo de uma aba fica sempre aberta; tela de dentro continua recolhida", () => {
    expect(rola([300, 10], true).mini).toBe(false);
    expect(rola([10], false, true).mini).toBe(true);
    expect(rola([0], false, true).mini).toBe(true);
    expect(rola([200, 180], false, true).mini).toBe(false);
  });
});
