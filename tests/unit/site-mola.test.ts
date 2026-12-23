// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Spring } from "../../site/src/3d/mola.js";

describe("mola dos mascotes 3D", () => {
  // Rigidez e freio das molas usadas em m3d.js; 0,132 s é o maior quadro que o desenho entrega (4 x 33 ms).
  it.each([[260, 11], [170, 15], [110, 6], [90, 5.5], [70, 13]])("não dispara em quadro lento (k=%i, d=%f)", (k, d) => {
    for (const dt of [1 / 60, 1 / 30, 0.132]) {
      // a mola guarda x e v por Object.assign, que o TypeScript não enxerga
      const m = new Spring(0, k, d) as Spring & { x: number; v: number };
      m.v = 3;
      let pior = 0;
      for (let i = 0; i < 200; i++) pior = Math.max(pior, Math.abs(m.step(dt)));
      expect(pior).toBeLessThan(0.5);
      expect(Math.abs(m.x)).toBeLessThan(0.01);
    }
  });
});
