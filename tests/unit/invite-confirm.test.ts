// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = { delete: vi.fn(), set: vi.fn(), get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => jar, headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user: { id: "u1", name: "Bia", email: "bia@x.com" } }),
}));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn();
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("@/features/google/server", () => ({ syncAppointmentSafe: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({ execute: vi.fn() }), withTenant: vi.fn() }));
vi.mock("@/features/team/membership", () => ({ membersOf: vi.fn(), membershipOf: vi.fn(async () => null) }));
vi.mock("@/features/team/invite-accept", () => ({ acceptInvite: vi.fn(), createOwnStudio: vi.fn() }));

import { acceptInvite, createOwnStudio } from "@/features/team/invite-accept";
import { confirmInvite, declineInvite } from "@/features/team/actions";
import { INVITE_COOKIE } from "@/features/team/invite";

describe("confirmar ou recusar o convite", () => {
  beforeEach(() => vi.clearAllMocks());

  it("confirmar aceita pelo servidor e tira o cookie", async () => {
    vi.mocked(acceptInvite).mockResolvedValue({ ok: true, tenantId: "t1" });
    expect(await confirmInvite("tok")).toEqual({ ok: true, data: undefined });
    expect(acceptInvite).toHaveBeenCalledWith("tok", "u1");
    expect(jar.delete).toHaveBeenCalledWith(INVITE_COOKIE);
  });

  it("convite recusado pelo servidor devolve o código e também tira o cookie", async () => {
    vi.mocked(acceptInvite).mockResolvedValue({ ok: false, code: "INVITE_EMAIL" });
    expect(await confirmInvite("tok")).toMatchObject({ ok: false, code: "INVITE_EMAIL" });
    expect(jar.delete).toHaveBeenCalledWith(INVITE_COOKIE);
  });

  it("recusar tira o cookie, não entra no salão e a conta sem salão ganha o próprio estúdio", async () => {
    vi.stubEnv("ALLOWED_EMAILS", "");
    expect(await declineInvite()).toEqual({ ok: true, data: { to: "/entrar" } });
    expect(jar.delete).toHaveBeenCalledWith(INVITE_COOKIE);
    expect(acceptInvite).not.toHaveBeenCalled();
    expect(createOwnStudio).toHaveBeenCalledWith({ id: "u1", name: "Bia" });
    vi.unstubAllEnvs();
  });
});
