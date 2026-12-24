// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const withTenant = vi.hoisted(() => vi.fn(async () => []));
vi.mock("@/db/client", () => ({ withTenant, getDb: vi.fn() }));

import { loadAgendaChangeAvisos } from "@/features/appointment-history/bell";

const me = { tenantId: "t1", userId: "u1", professionalId: "ana" };

describe("leitura das mudanças para o sino", () => {
  it("recepção não lê o banco", async () => {
    expect(await loadAgendaChangeAvisos({ ...me, role: "reception" }, new Date(), new Set())).toEqual([]);
    expect(withTenant).not.toHaveBeenCalled();
  });

  it("quem atende lê", async () => {
    await loadAgendaChangeAvisos({ ...me, role: "professional" }, new Date(), new Set());
    expect(withTenant).toHaveBeenCalledOnce();
  });
});
