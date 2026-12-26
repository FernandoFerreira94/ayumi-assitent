// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Volta do login com o plano escolhido no site: /entrar decide o destino e o proxy abre a página. */

const execute = vi.fn();
let cookie: string | undefined;
let userAgent = "";
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie ? { value: cookie } : undefined),
    has: () => cookie !== undefined,
  }),
  headers: async () => new Headers({ "user-agent": userAgent }),
}));
vi.mock("@/lib/session", () => ({ getSession: async () => ({ user: { id: "u1" } }) }));
vi.mock("@/db/client", () => ({ getDb: () => ({ execute }) }));
vi.mock("@/features/team/invite-server", () => ({ inviteFromCookie: vi.fn(async () => null) }));
vi.mock("@/features/onboarding/server", () => ({ entryPending: vi.fn(async () => false) }));

import { NextRequest } from "next/server";
import { GET } from "@/app/entrar/route";
import { entryPending } from "@/features/onboarding/server";
import { inviteFromCookie } from "@/features/team/invite-server";
import { proxy } from "@/proxy";

const PAY = "/assinar?plano=individual&ia=0&periodo=a";
const location = async () => (await GET()).headers.get("location");

beforeEach(() => {
  vi.clearAllMocks();
  cookie = "individual.a.0";
  userAgent = "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0";
  execute.mockResolvedValue([{ closed: false }]);
  vi.stubEnv("BILLING_ENABLED", "");
  vi.stubEnv("BILLING_CHECKOUT_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("/entrar com plano escolhido no site", () => {
  it("leva à página de pagamento e apaga o cookie", async () => {
    const res = await GET();
    expect(res.headers.get("location")).toBe(PAY);
    expect(res.headers.get("set-cookie")).toContain("bubbly_plano=; Path=/; Max-Age=0");
  });

  it("conta nova paga antes da entrada", async () => {
    vi.mocked(entryPending).mockResolvedValueOnce(true);
    expect(await location()).toBe(PAY);
  });

  it("login sem estabelecimento continua indo a /sem-acesso", async () => {
    execute.mockResolvedValue([]);
    expect(await location()).toBe("/sem-acesso");
  });

  it("com o cadastro fechado segue como antes", async () => {
    vi.stubEnv("BILLING_CHECKOUT_ENABLED", "");
    expect(await location()).toBe("/agenda");
  });

  it("no app da loja nunca vai à página de pagamento", async () => {
    userAgent = "Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile BubblyApp/0.1";
    expect(await location()).toBe("/agenda");
  });

  it("convite continua primeiro e guarda a escolha", async () => {
    vi.mocked(inviteFromCookie).mockResolvedValueOnce("tok");
    const res = await GET();
    expect(res.headers.get("location")).toBe("/convite/tok");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("cookie adulterado não vira destino", async () => {
    cookie = "https://mal.example.a.0";
    expect(await location()).toBe("/agenda");
  });
});

describe("proxy", () => {
  it("/assinar abre sem login", () => {
    const res = proxy(new NextRequest(`http://localhost${PAY}`));
    expect(res.headers.get("location")).toBeNull();
  });

  it("logado que volta do link de confirmação vai ao /entrar já com o plano guardado", () => {
    const res = proxy(
      new NextRequest("http://localhost/login?confirmado=1&plano=individual&ia=0&periodo=a", {
        headers: { cookie: "better-auth.session_token=x.y" },
      }),
    );
    expect(res.headers.get("location")).toBe("http://localhost/entrar");
    expect(res.headers.get("set-cookie")).toContain("bubbly_plano=individual.a.0");
  });
});
