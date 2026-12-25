// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Login sem estabelecimento (ex.: a dona excluiu a conta e o vínculo da profissional caiu junto). */

const execute = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => {
  const s = { user: { id: "u1", name: "Bia", email: "bia@x.com" } };
  return { requireSession: async () => s, getSession: async () => s };
});
vi.mock("@/db/client", () => ({ getDb: () => ({ execute }), withTenant: vi.fn() }));
vi.mock("@/features/team/invite-server", () => ({ inviteFromCookie: vi.fn(async () => null) }));
vi.mock("@/features/team/membership", async (original) => ({
  ...(await original<typeof import("@/features/team/membership")>()),
  membershipOf: vi.fn(async () => null),
}));
vi.mock("@/features/team/invite-accept", () => ({ createOwnStudio: vi.fn() }));

import { NextRequest } from "next/server";
import { GET } from "@/app/entrar/route";
import { startOwnStudio } from "@/features/team/no-access-actions";
import { createOwnStudio } from "@/features/team/invite-accept";
import { inviteFromCookie } from "@/features/team/invite-server";
import { membershipOf } from "@/features/team/membership";
import { requireTenant } from "@/lib/tenant";
import { proxy } from "@/proxy";

/** Uma ida pelo proxy com o cookie de sessão: para onde manda (null = abre a página). */
const viaProxy = (path: string) =>
  proxy(new NextRequest(`http://localhost${path}`, { headers: { cookie: "better-auth.session_token=x.y" } })).headers.get("location");

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ALLOWED_EMAILS", "");
  execute.mockResolvedValue([]);
  vi.mocked(membershipOf).mockResolvedValue(null);
});

describe("login sem estabelecimento", () => {
  it("requireTenant leva a uma página que abre com a sessão válida, sem voltar ao /agenda em círculo", async () => {
    const to = await requireTenant().then(
      () => "",
      (e: Error) => e.message.replace("REDIRECT ", ""),
    );
    expect(to).toBe("/sem-acesso");
    expect(viaProxy(to)).toBeNull();
  });

  it("requireTenant com convite no cookie continua indo ao convite", async () => {
    vi.mocked(inviteFromCookie).mockResolvedValueOnce("tok");
    await expect(requireTenant()).rejects.toThrow("REDIRECT /convite/tok");
  });

  it("/entrar vai direto a /sem-acesso", async () => {
    expect((await GET()).headers.get("location")).toBe("/sem-acesso");
  });

  it("/entrar de quem tem estabelecimento segue para a agenda", async () => {
    execute.mockResolvedValue([{ closed: true }]);
    expect((await GET()).headers.get("location")).toBe("/agenda");
  });
});

describe("criar o próprio estabelecimento", () => {
  it("login sem vínculo ganha o estúdio e vai para a entrada", async () => {
    expect(await startOwnStudio()).toEqual({ ok: true, data: { to: "/entrar" } });
    expect(createOwnStudio).toHaveBeenCalledWith({ id: "u1", name: "Bia" });
  });

  it("quem já tem estabelecimento não ganha outro", async () => {
    vi.mocked(membershipOf).mockResolvedValue({ tenantId: "t1", role: "owner", professionalId: null });
    expect(await startOwnStudio()).toEqual({ ok: true, data: { to: "/agenda" } });
    expect(createOwnStudio).not.toHaveBeenCalled();
  });

  it("profissional desativado continua ligado ao estabelecimento: não cria", async () => {
    execute.mockResolvedValue([{ "?column?": 1 }]);
    expect(await startOwnStudio()).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(createOwnStudio).not.toHaveBeenCalled();
  });

  it("e-mail fora da lista de liberados não cria", async () => {
    vi.stubEnv("ALLOWED_EMAILS", "outra@x.com");
    expect(await startOwnStudio()).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(createOwnStudio).not.toHaveBeenCalled();
  });
});
