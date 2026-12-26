// @vitest-environment node
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildBundle } from "../../scripts/site-vidro.mjs";

describe("js/vidro.js do site", () => {
  it("está igual ao gerado pela fonte (mudou a biblioteca do app? rode pnpm site:vidro)", async () => {
    expect(readFileSync("site/public/js/vidro.js", "utf8")).toBe(await buildBundle());
  }, 60_000);

  it("comprimido, fica abaixo de 130 KB", () => {
    expect(gzipSync(readFileSync("site/public/js/vidro.js")).length).toBeLessThan(130 * 1024);
  });
});
