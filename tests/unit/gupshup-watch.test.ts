// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { gupshupAlert, type GupshupAlert } from "@/features/admin/alerts-text";
import { createWalletWatch, tokenAlert } from "@/features/messaging/gupshup-watch";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = new Date("2026-12-25T12:00:00Z");
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY);

describe("vencimento do token geral", () => {
  it.each([30, 15, 13, 8, 6, 3])("a %i dias não avisa", (days) => {
    expect(tokenAlert(inDays(days), NOW)).toBeNull();
  });

  it.each([14, 7, 2, 1])("a %i dia(s) avisa", (days) => {
    expect(tokenAlert(inDays(days), NOW)).toEqual({ kind: "token", daysLeft: days });
  });

  it("conta o dia começado: faltando 13 dias e meio ainda é o aviso dos 14", () => {
    expect(tokenAlert(inDays(13.5), NOW)).toEqual({ kind: "token", daysLeft: 14 });
  });

  it.each([0, -1, -40])("vencido (%i dias) avisa com zero", (days) => {
    expect(tokenAlert(inDays(days), NOW)).toEqual({ kind: "token", daysLeft: 0 });
  });

  it("token ilegível avisa como vencido", () => {
    expect(tokenAlert(null, NOW)).toEqual({ kind: "token", daysLeft: 0 });
  });
});

/** Uma rodada em cada hora pedida, a partir de `NOW`. `delivered` diz se o aviso de número n chegou. */
async function run(rounds: { hour: number; usd: number | null | "erro" }[], delivered: (n: number) => boolean = () => true) {
  const sent: string[] = [];
  let tries = 0;
  let round = rounds[0];
  const watch = createWalletWatch({
    balance: async () => {
      if (round.usd === "erro") throw new Error("gupshup fora");
      return round.usd;
    },
    notify: async (a: GupshupAlert) => {
      if (!delivered(++tries)) return false;
      sent.push(`${round.hour}h:${a.kind === "wallet" ? a.usd : a.kind}`);
      return true;
    },
  });
  for (round of rounds) await watch(new Date(NOW.getTime() + round.hour * HOUR));
  return sent;
}

describe("vigia do saldo da carteira", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US$ 20,00 não avisa", async () => {
    expect(await run([{ hour: 0, usd: 20 }])).toEqual([]);
  });

  it("US$ 19,99 avisa", async () => {
    expect(await run([{ hour: 0, usd: 19.99 }])).toEqual(["0h:19.99"]);
  });

  it("duas rodadas seguidas avisam uma vez, e o aviso volta depois de 24h", async () => {
    const rounds = [0, 1, 23, 24, 25].map((hour) => ({ hour, usd: 5 }));
    expect(await run(rounds)).toEqual(["0h:5", "24h:5"]);
  });

  it("aviso que não chegou é tentado na rodada seguinte", async () => {
    const rounds = [0, 1, 2].map((hour) => ({ hour, usd: 5 }));
    expect(await run(rounds, (n) => n > 1)).toEqual(["1h:5"]);
  });

  it.each([null, "erro"] as const)("saldo desconhecido (%s) não avisa, registra e tenta de novo", async (usd) => {
    const logged = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await run([{ hour: 0, usd }, { hour: 1, usd: 5 }])).toEqual(["1h:5"]);
    expect(logged.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      expect.objectContaining({ level: "warn", msg: "gupshup_wallet_unknown" }),
    ]);
  });
});

describe("textos dos avisos da Gupshup", () => {
  it("token: dias que faltam, no singular e no plural, e vencido", () => {
    expect(gupshupAlert({ kind: "token", daysLeft: 14 }).body).toContain("vence em 14 dias");
    expect(gupshupAlert({ kind: "token", daysLeft: 1 }).body).toContain("vence em 1 dia.");
    expect(gupshupAlert({ kind: "token", daysLeft: 0 }).body).toContain("venceu ou não pôde ser lido");
  });

  it("carteira: saldo em dólar no formato do Brasil", () => {
    expect(gupshupAlert({ kind: "wallet", usd: 19.99 })).toMatchObject({
      body: expect.stringContaining("US$ 19,99"),
      url: "/admin/uso",
      tag: "admin-gupshup-wallet",
    });
  });
});
