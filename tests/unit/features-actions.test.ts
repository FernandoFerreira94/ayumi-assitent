import { beforeEach, describe, expect, it, vi } from "vitest";
import { canOpenPath } from "@/features/team/access";

let me = {
  userId: "u",
  tenantId: "t",
  role: "owner" as "owner" | "admin" | "professional",
  professionalId: null as string | null,
};
const setFeatures = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => me);
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({
  getDb: vi.fn(),
  withTenant: vi.fn(async (_t: string, fn: (tx: unknown) => unknown) => fn({})),
}));
vi.mock("@/features/salon/features", async (orig) => ({
  ...(await orig<object>()),
  setFeatures,
  markFeaturesSeen: vi.fn(),
}));
vi.mock("@/features/google/server", () => ({ revokeGoogleOfUser: vi.fn() }));
vi.mock("@/features/messaging/evolution-admin", () => ({ adminFromEnv: vi.fn() }));

const { saveFeatures } = await import("@/features/salon/actions");

/** `saveFeatures` (Regras da equipe): só a dona (`salon.features`); gerente e profissional nem abrem a página. */
describe("saveFeatures", () => {
  beforeEach(() => setFeatures.mockClear());

  it("dona liga e desliga", async () => {
    me = { ...me, role: "owner" };
    expect(await saveFeatures({ commissionEnabled: true })).toEqual({ ok: true, data: undefined });
    expect(await saveFeatures({ professionalSeesAllClients: false, ownerCalendarAll: true })).toMatchObject({
      ok: true,
    });
    expect(setFeatures).toHaveBeenNthCalledWith(1, {}, { commissionEnabled: true });
    expect(setFeatures).toHaveBeenNthCalledWith(2, {}, { professionalSeesAllClients: false, ownerCalendarAll: true });
  });

  it("gerente e profissional: FORBIDDEN, nada gravado", async () => {
    for (const role of ["admin", "professional"] as const) {
      me = { ...me, role };
      expect(await saveFeatures({ commissionEnabled: true })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    expect(setFeatures).not.toHaveBeenCalled();
  });

  it("campo desconhecido ou valor que não é sim/não: VALIDATION", async () => {
    me = { ...me, role: "owner" };
    expect(await saveFeatures({ aiEnabled: true } as never)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await saveFeatures({ commissionEnabled: "sim" } as never)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await saveFeatures({})).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(setFeatures).not.toHaveBeenCalled();
  });

  it("a página redireciona gerente e profissional", () => {
    expect(canOpenPath("owner", "/financeiro")).toBe(true);
    expect(canOpenPath("admin", "/financeiro")).toBe(false);
    expect(canOpenPath("professional", "/financeiro")).toBe(false);
  });
});
