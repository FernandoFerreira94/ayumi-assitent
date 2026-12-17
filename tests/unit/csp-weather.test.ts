import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A previsão do tempo (roupa da Bolha) é buscada no navegador; se o CSP não liberar o host, o fetch falha em
// silêncio e a Bolha nunca muda de roupa. Este teste trava o caso.
const config = readFileSync("next.config.ts", "utf8");
const connectSrc = config.match(/"connect-src ([^"]*)"/)?.[1] ?? "";

describe("CSP do app", () => {
  it("libera o Open-Meteo (previsão) e o BigDataCloud (cidade) no navegador", () => {
    expect(connectSrc).toContain("https://api.open-meteo.com");
    expect(connectSrc).toContain("https://api.bigdatacloud.net");
  });
});
