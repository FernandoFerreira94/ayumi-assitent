// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const me = { userId: "u1", tenantId: "t1", role: "professional" as string, professionalId: "p1" as string | null };
const { execute, forget } = vi.hoisted(() => ({ execute: vi.fn(), forget: vi.fn(async () => {}) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => me, requireWritableTenant: async () => me }));
vi.mock("@/db/client", () => ({
  getDb: () => ({ execute }),
  withTenant: async (_t: string, fn: (tx: unknown) => unknown) =>
    fn({ delete: () => ({ where: async () => undefined }) }),
}));
vi.mock("@/features/contacts/google-sync", () => ({ forgetGoogleLinks: forget }));
vi.mock("@/features/team/professional-server", () => ({ calendarProfessionalId: async () => "p1" }));
vi.mock("@/features/google/server", () => ({
  professionalGoogleAccountRaw: async () => ({ id: "a1", userId: "u1", refreshToken: null, accessToken: null }),
  syncAppointmentSafe: vi.fn(),
}));
vi.mock("@/features/google/token-crypto", () => ({ readToken: async () => null }));
vi.mock("@/features/google/calendar", () => ({ revokeToken: vi.fn() }));

import { disconnectGoogle } from "@/features/google/actions";

/** Ordem das consultas: outras formas de entrar, apagar a conta, contas Google que restam no salão. */
function db(remaining: number) {
  execute.mockReset();
  execute
    .mockResolvedValueOnce([{ others: 1 }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ remaining }]);
}

describe("desconectar o Google: vínculo cliente-contato", () => {
  beforeEach(() => forget.mockClear());

  it("outra profissional ainda conectada: os vínculos do salão ficam", async () => {
    db(1);
    expect((await disconnectGoogle()).ok).toBe(true);
    expect(forget).not.toHaveBeenCalled();
  });

  it("era a última conta Google do salão: os vínculos são esquecidos", async () => {
    db(0);
    expect((await disconnectGoogle()).ok).toBe(true);
    expect(forget).toHaveBeenCalledTimes(1);
  });
});
