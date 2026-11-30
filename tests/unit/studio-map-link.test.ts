import { describe, expect, it } from "vitest";
import { bookingText } from "@/features/messaging/booking";
import { mapLinkUrl, mapToken, readMapToken } from "@/features/salon/map-link";
import { mapPageHtml } from "@/features/salon/map-page";
import { googleStaticMap } from "@/features/salon/map-image";

const env = {
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "https://app.exemplo.com/",
} as unknown as NodeJS.ProcessEnv;
const id = "0b6f7c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e";

describe("link curto do mapa do estúdio", () => {
  it("monta /mapa/<token> curto e devolve o mesmo estúdio", () => {
    const url = mapLinkUrl(id, env)!;
    expect(url).toMatch(/^https:\/\/app\.exemplo\.com\/mapa\/[A-Za-z0-9_-]{32}$/);
    expect(readMapToken(url.split("/").pop()!, env)).toBe(id);
  });
  it("token mexido, de outro segredo ou lixo não abre nada", () => {
    const t = mapToken(id, env)!;
    const flipped = t.slice(0, -1) + (t.endsWith("A") ? "B" : "A");
    expect(readMapToken(flipped, env)).toBeNull();
    expect(readMapToken(t, { ...env, BETTER_AUTH_SECRET: "x".repeat(32) })).toBeNull();
    expect(readMapToken("abc", env)).toBeNull();
  });
  it("sem segredo ou URL pública não há link (a mensagem usa o do Google)", () => {
    expect(mapLinkUrl(id, { BETTER_AUTH_URL: "https://a.com" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(mapLinkUrl(id, { BETTER_AUTH_SECRET: "s" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("{mapa} na mensagem", () => {
  const a = { client: "Maria", service: "Gel", startsAt: new Date("2026-11-11T17:30:00Z"), priceCents: 100 };
  const now = new Date("2026-11-10T15:00:00Z");
  const address = "Rua A, 430";
  it("usa o link curto quando existe; senão o Google Maps", () => {
    const tpl = "🗺️ {mapa}";
    expect(bookingText(a, now, { address, template: tpl, mapUrl: "https://app/mapa/x" })).toBe("🗺️ https://app/mapa/x");
    expect(bookingText(a, now, { address, template: tpl })).toContain("google.com/maps/search");
  });
  it("sem endereço a linha do mapa some mesmo com link curto", () => {
    expect(bookingText(a, now, { template: "Oi\n🗺️ {mapa}", mapUrl: "https://app/mapa/x" })).toBe("Oi");
  });
});

describe("página do mapa", () => {
  const html = mapPageHtml(
    { name: 'Studio <b>"Yumi"</b>', address: "Rua A, 430" },
    "https://www.google.com/maps/search/?api=1&query=Rua%20A",
    "https://app/mapa/t/imagem",
  );
  it("prévia com nome e imagem do estúdio (sem o mapa genérico do Google)", () => {
    expect(html).not.toContain("og:description"); // o endereço já vai no texto da mensagem
    expect(html).toContain('<meta property="og:image" content="https://app/mapa/t/imagem">');
    expect(html).toContain("location.replace(");
  });
  it("escapa o nome do estúdio", () => {
    expect(html).not.toContain("<b>");
    expect(html).toContain("Studio &lt;b&gt;&quot;Yumi&quot;&lt;/b&gt;");
  });
});

describe("mapa do Google na prévia", () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const ok = (calls: string[]) =>
    (async (url: string) => {
      calls.push(url);
      return new Response(png, { headers: { "content-type": "image/png" } });
    }) as unknown as typeof fetch;
  it("sem chave não chama o Google (vale o cartão)", async () => {
    const calls: string[] = [];
    expect(await googleStaticMap("Rua A", {} as unknown as NodeJS.ProcessEnv, ok(calls))).toBeNull();
    expect(calls).toHaveLength(0);
  });
  it("com chave pede o mapa com pino roxo no endereço e guarda por um dia", async () => {
    const calls: string[] = [];
    const env = { GOOGLE_MAPS_STATIC_KEY: "k" } as unknown as NodeJS.ProcessEnv;
    const a = await googleStaticMap("Rua B, 1", env, ok(calls));
    expect(a?.length).toBe(4);
    const q = new URL(calls[0]).searchParams;
    expect(q.get("markers")).toBe("color:0x6D4AFF|Rua B, 1");
    expect(q.get("size")).toBe("600x315");
    await googleStaticMap("Rua B, 1", env, ok(calls));
    expect(calls).toHaveLength(1);
  });
  it("erro do Google (chave, cota) volta null", async () => {
    const bad = (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch;
    expect(
      await googleStaticMap("Rua C", { GOOGLE_MAPS_STATIC_KEY: "k" } as unknown as NodeJS.ProcessEnv, bad),
    ).toBeNull();
  });
});
