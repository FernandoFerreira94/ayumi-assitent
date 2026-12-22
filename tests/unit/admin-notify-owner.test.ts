// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const sendNtfy = vi.fn();
const notifyAdmins = vi.fn();
const pushFromEnv = vi.fn();
vi.mock("@/features/admin/ntfy", () => ({ sendNtfy: (...a: unknown[]) => sendNtfy(...a) }));
vi.mock("@/features/admin/alerts", () => ({ notifyAdmins: (...a: unknown[]) => notifyAdmins(...a) }));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => pushFromEnv() }));

const { notifyOwner } = await import("@/features/admin/notify-owner");
const payload = { title: "t", body: "b", url: "/admin/suporte", tag: "x" };

describe("notifyOwner", () => {
  beforeEach(() => {
    sendNtfy.mockReset().mockResolvedValue(true);
    notifyAdmins.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
    pushFromEnv.mockReset().mockReturnValue({ send: vi.fn() });
  });

  it("manda push e ntfy e repassa tags e prioridade", async () => {
    expect(await notifyOwner(payload, { tags: "rotating_light", priority: "high" })).toEqual({ ntfy: true, pushed: true });
    expect(sendNtfy).toHaveBeenCalledWith(payload, undefined, undefined, { tags: "rotating_light", priority: "high" });
  });

  it("não lança se push e ntfy falham", async () => {
    sendNtfy.mockRejectedValue(new Error("x"));
    notifyAdmins.mockRejectedValue(new Error("y"));
    expect(await notifyOwner(payload)).toEqual({ ntfy: false, pushed: false });
  });

  it("sem push configurado, só o ntfy", async () => {
    pushFromEnv.mockReturnValue(null);
    expect(await notifyOwner(payload)).toEqual({ ntfy: true, pushed: false });
    expect(notifyAdmins).not.toHaveBeenCalled();
  });
});
