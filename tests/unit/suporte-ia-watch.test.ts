import { describe, expect, it } from "vitest";
import type { WaState } from "@/features/messaging/evolution-admin";
import { createSupportWatch } from "@/features/suporte-ia/watch";

const MIN = 60_000;

/** Roda uma conferência a cada 5 min com os estados dados; devolve os avisos que saíram e em que minuto. */
async function run(states: (WaState | "erro")[], delivered: (n: number) => boolean = () => true) {
  const sent: string[] = [];
  let tries = 0;
  let i = 0;
  const check = createSupportWatch({
    state: async () => {
      const s = states[i];
      if (s === "erro") throw new Error("evolution fora");
      return s;
    },
    notify: async (kind) => {
      if (!delivered(++tries)) return false;
      sent.push(`${i * 5}:${kind}`);
      return true;
    },
  });
  for (; i < states.length; i++) await check(new Date(i * 5 * MIN));
  return sent;
}

describe("vigia da conexão do número de suporte", () => {
  it("conectado não avisa", async () => {
    expect(await run(["open", "open", "open"])).toEqual([]);
  });

  it("uma falha isolada não avisa", async () => {
    expect(await run(["open", "close", "open", "connecting", "open"])).toEqual([]);
  });

  it("avisa na segunda conferência seguida sem conexão", async () => {
    expect(await run(["open", "close", "close", "close"])).toEqual(["10:down"]);
  });

  it("repete de hora em hora enquanto estiver fora", async () => {
    expect(await run(Array<WaState>(27).fill("close"))).toEqual(["5:down", "65:down", "125:down"]);
  });

  it("avisa quando volta, uma vez só", async () => {
    expect(await run(["close", "close", "open", "open"])).toEqual(["5:down", "10:up"]);
  });

  it("servidor do WhatsApp sem responder conta como queda, com aviso próprio", async () => {
    expect(await run(["erro", "erro"])).toEqual(["5:unreachable"]);
  });

  it("servidor que aceita a conexão e nunca responde também conta como queda", async () => {
    const sent: string[] = [];
    const check = createSupportWatch({
      state: () => new Promise(() => {}),
      notify: async (kind) => !!sent.push(kind),
      timeoutMs: 5,
    });
    await check(new Date(0));
    await check(new Date(5 * MIN));
    expect(sent).toEqual(["unreachable"]);
  });

  it("aviso que não foi entregue é tentado de novo na conferência seguinte", async () => {
    expect(await run(["close", "close", "close"], (n) => n > 1)).toEqual(["10:down"]);
  });
});
