import { describe, expect, it } from "vitest";
import { offerForService } from "@/features/wallet/offer-pick";
import type { TemplateView } from "@/features/wallet/views";

const tpl = (over: Partial<TemplateView> = {}): TemplateView =>
  ({
    id: "t1",
    name: "Pacote",
    serviceIds: ["escova"],
    sessionsTotal: 4,
    pricedCents: 15000,
    saveCents: 5000,
    status: "running",
    ...over,
  }) as TemplateView;

describe("offerForService", () => {
  it("returns null when no running template covers the service", () => {
    expect(offerForService([tpl()], "unha")).toBeNull();
    expect(offerForService([], "escova")).toBeNull();
  });

  it("ignores paused/scheduled/sold_out templates", () => {
    const list = (["paused", "scheduled", "sold_out", "ended"] as const).map((status) => tpl({ status }));
    expect(offerForService(list, "escova")).toBeNull();
  });

  it("picks the best saving per session among two covering templates", () => {
    const a = tpl({ id: "a", sessionsTotal: 4, saveCents: 4000 }); // 1000 por sessão
    const b = tpl({ id: "b", sessionsTotal: 10, saveCents: 15000 }); // 1500 por sessão
    expect(offerForService([a, b], "escova")?.id).toBe("b");
  });

  it("breaks a tie with the cheaper price", () => {
    const a = tpl({ id: "a", pricedCents: 20000 });
    const b = tpl({ id: "b", pricedCents: 15000 });
    expect(offerForService([a, b], "escova")?.id).toBe("b");
  });
});
