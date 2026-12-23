// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Id malformado (36 hifens) tem de ser recusado antes de chegar ao banco: o Postgres devolveria 22P02 (500).
const BAD = "-".repeat(36);

const withTenant = vi.fn(async () => {
  throw new Error("não devia chegar ao banco");
});
vi.mock("@/db/client", () => ({ withTenant }));
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: "t", role: "owner", professionalId: null });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const latestTicketOfSalon = vi.fn(async () => null);
vi.mock("@/features/admin/guard", () => ({ requireAdmin: async () => ({ userId: "u" }) }));
vi.mock("@/features/admin/audit", () => ({ logAdminAccess: async () => {} }));
vi.mock("@/features/chamados/admin", () => ({
  latestTicketOfSalon,
  listAdminTickets: async () => [],
  countNeedsTeam: async () => 0,
  getAdminTicket: async () => null,
}));

beforeEach(() => vi.clearAllMocks());

describe("uuid estrito nos pontos de entrada", () => {
  it("loadClientCard e loadClientHistory: VALIDATION, sem tocar no banco", async () => {
    const actions = await import("@/features/clients/actions");
    expect(await actions.loadClientCard(BAD)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.loadClientHistory(BAD, "all", null)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(withTenant).not.toHaveBeenCalled();
  });

  it("exclusão em lote: id malformado = VALIDATION", async () => {
    const actions = await import("@/features/clients/actions");
    expect(await actions.deleteClients([BAD])).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.previewDeleteClients([BAD])).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(withTenant).not.toHaveBeenCalled();
  });

  it("cursor do histórico com id malformado vira null", async () => {
    const { decodeCursor } = await import("@/features/clients/history-rules");
    expect(decodeCursor(`2026-10-01T12:00:00.000Z|${BAD}`)).toBeNull();
    expect(decodeCursor("2026-10-01T12:00:00.000Z|00000000-0000-0000-0000-00000000000a")).not.toBeNull();
  });

  it("admin/suporte: ?salao malformado não consulta o chamado", async () => {
    const { default: Page } = await import("@/app/admin/suporte/page");
    await Page({ searchParams: Promise.resolve({ salao: BAD }) } as never);
    expect(latestTicketOfSalon).not.toHaveBeenCalled();
    await Page({ searchParams: Promise.resolve({ salao: "00000000-0000-0000-0000-00000000000a" }) } as never);
    expect(latestTicketOfSalon).toHaveBeenCalledTimes(1);
  });
});
