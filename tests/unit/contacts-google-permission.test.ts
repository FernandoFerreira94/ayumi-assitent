import { beforeEach, describe, expect, it, vi } from "vitest";

const me = { tenantId: "t", userId: "u", role: "owner" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => ({
  requireTenant: vi.fn(async () => me),
  requireWritableTenant: vi.fn(async () => me),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({ withTenant: vi.fn(async () => []) }));
const token = vi.fn(async () => null);
vi.mock("@/features/google/server", () => ({ googleAccessToken: token }));
vi.mock("@/features/team/professional-server", () => ({ calendarProfessionalId: vi.fn(async () => "pro-da-dona") }));

describe("previewFromGoogle: quem pode", () => {
  beforeEach(() => token.mockClear());
  const preview = async () => (await import("@/features/contacts/actions")).previewFromGoogle();

  it("gerente continua sem permissão", async () => {
    Object.assign(me, { role: "admin", professionalId: "pro-gerente" });
    expect(await preview()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(token).not.toHaveBeenCalled();
  });

  it("profissional busca com a conta Google dela", async () => {
    Object.assign(me, { role: "professional", professionalId: "pro-bia" });
    expect(await preview()).toMatchObject({ ok: false, code: "GOOGLE_EXPIRED" });
    expect(token).toHaveBeenCalledWith("pro-bia");
  });
});
