// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/writable", () => ({
  writableOrReadOnly: async () => ({ ok: true, tenantId: "t1", userId: "u1", userName: "Ana", role: "professional" }),
}));
vi.mock("@/features/team/appointment-access", () => ({
  mayActOnAppointment: async () => {
    throw new Error("sem conexão");
  },
}));

import { approvePublicBookingAction, refusePublicBookingAction } from "@/features/public-booking/actions";

const ID = "3f1e2a10-0000-4000-8000-000000000001";

describe("aprovar e recusar quando a conferência de acesso falha", () => {
  it.each([
    ["aprovar", () => approvePublicBookingAction(ID)],
    ["recusar", () => refusePublicBookingAction(ID)],
  ])("%s devolve o erro normal da ação", async (_name, act) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await act()).toMatchObject({ ok: false, code: "UNKNOWN" });
    log.mockRestore();
  });
});
