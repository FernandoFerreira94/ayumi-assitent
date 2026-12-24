// @vitest-environment node
import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { appleClientSecret, appleConfig, revokeAppleToken } from "@/features/auth/apple";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

const ENV = {
  APPLE_CLIENT_ID: "br.app.bubbly.web",
  APPLE_SIGNIN_KEY: PEM,
  APPLE_SIGNIN_KEY_ID: "KEY123",
  APPLE_TEAM_ID: "TEAM123",
};
const env = (over: Record<string, string | undefined> = {}) => ({ ...ENV, ...over }) as unknown as NodeJS.ProcessEnv;
const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

describe("configuração do login com a Apple", () => {
  it("com as quatro variáveis fica ligado", () => {
    expect(appleConfig(env())?.clientId).toBe("br.app.bubbly.web");
  });
  it.each(Object.keys(ENV))("sem %s fica desligado", (name) => {
    expect(appleConfig(env({ [name]: undefined }))).toBeNull();
  });
  it.each([
    ["quebras reais", PEM],
    ["\\n escrito", PEM.replace(/\n/g, "\\n")],
    ["base64", Buffer.from(PEM).toString("base64")],
  ])("aceita a chave com %s", (_, key) => {
    expect(appleConfig(env({ APPLE_SIGNIN_KEY: key }))).not.toBeNull();
  });
  it("chave quebrada desliga o botão sem lançar", () => {
    const key = "-----BEGIN PRIVATE KEY-----\nlixo\n-----END PRIVATE KEY-----";
    expect(appleConfig(env({ APPLE_SIGNIN_KEY: key }))).toBeNull();
  });
});

describe("segredo de cliente da Apple", () => {
  it("é um JWT ES256 de 180 dias assinado com a chave", () => {
    const config = appleConfig(env())!;
    const [header, body, signature] = appleClientSecret(config, 1_800_000_000).split(".");
    expect(decode(header)).toEqual({ alg: "ES256", kid: "KEY123" });
    expect(decode(body)).toEqual({
      iss: "TEAM123",
      iat: 1_800_000_000,
      exp: 1_800_000_000 + 180 * 86_400,
      aud: "https://appleid.apple.com",
      sub: "br.app.bubbly.web",
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${body}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      ),
    ).toBe(true);
  });
});

describe("revogar o acesso na Apple", () => {
  const config = appleConfig(env())!;
  const fetchWith = (status: number) => vi.fn<typeof fetch>(async () => new Response(null, { status }));

  it("manda o token para a Apple como formulário", async () => {
    const fetchImpl = fetchWith(200);
    await revokeAppleToken(config, "tok-1", "refresh_token", fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://appleid.apple.com/auth/revoke");
    expect(init?.method).toBe("POST");
    const form = init?.body as URLSearchParams;
    expect(form.get("client_id")).toBe("br.app.bubbly.web");
    expect(form.get("client_secret")?.split(".")).toHaveLength(3);
    expect(form.get("token")).toBe("tok-1");
    expect(form.get("token_type_hint")).toBe("refresh_token");
  });

  it("resposta de erro lança", async () => {
    await expect(revokeAppleToken(config, "tok-1", "access_token", fetchWith(500))).rejects.toThrow("500");
  });
});
