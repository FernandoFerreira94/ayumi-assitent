// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ provider: "gupshup", connectMeta: vi.fn(async () => "connected") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: vi.fn() }));
vi.mock("@/lib/writable", () => ({ writableOrReadOnly: async () => ({ ok: true, tenantId: "t1" }) }));
vi.mock("@/features/team/permissions", () => ({ canAs: () => true }));
vi.mock("@/features/whatsapp/official", () => ({ usesOfficialWhatsApp: async () => true }));
vi.mock("@/features/whatsapp/meta-connect", () => ({ connectMeta: m.connectMeta }));
vi.mock("@/features/messaging/provider", () => ({
  adminForTenant: vi.fn(),
  loadWaTenant: async () => ({ provider: m.provider }),
  paidByBubbly: (p: string) => p === "gupshup",
}));

import { connectOfficial } from "@/features/whatsapp/meta-actions";

const input = { code: "abc", wabaId: "12345", phoneNumberId: "67890" };

describe("connectOfficial", () => {
  beforeEach(() => m.connectMeta.mockClear());

  it("salão com envio pago pela Bubbly: recusa, sem trocar o provedor", async () => {
    m.provider = "gupshup";
    expect(await connectOfficial(input)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(m.connectMeta).not.toHaveBeenCalled();
  });

  it("os outros seguem conectando", async () => {
    m.provider = "evolution";
    expect(await connectOfficial(input)).toMatchObject({ ok: true });
    expect(m.connectMeta).toHaveBeenCalledOnce();
  });
});
