import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const subscribePush = vi.fn(async (raw: unknown) => ({ ok: Boolean(raw), data: undefined }));
const subscribeNativePush = vi.fn(async (raw: unknown) => ({ ok: Boolean(raw), data: undefined }));
const platform = vi.fn((): "android" | "ios" | null => null);
const savedToken = vi.fn((): string | null => null);
vi.mock("@/features/push/actions", () => ({ subscribePush, subscribeNativePush }));
vi.mock("@/features/native/push", () => ({ nativePushPlatform: () => platform(), savedToken: () => savedToken() }));

const { PushResync } = await import("@/features/push/PushResync");
const { currentPushEndpoint } = await import("@/features/push/device");

const json = { endpoint: "https://push.test/web", keys: { p256dh: "p", auth: "a" } };
function webDevice(sub: unknown) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => sub } }) },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  platform.mockReturnValue(null);
  savedToken.mockReturnValue(null);
  webDevice(null);
});

describe("aparelho com avisos ligados", () => {
  it("manda de novo a inscrição do navegador ao abrir o app", async () => {
    webDevice({ endpoint: json.endpoint, toJSON: () => json });
    render(<PushResync />);
    await waitFor(() => expect(subscribePush).toHaveBeenCalledWith(json));
    expect(await currentPushEndpoint()).toBe(json.endpoint);
  });

  it("no app da loja manda o token guardado", async () => {
    platform.mockReturnValue("ios");
    savedToken.mockReturnValue("a".repeat(64));
    render(<PushResync />);
    await waitFor(() => expect(subscribeNativePush).toHaveBeenCalledWith({ platform: "ios", token: "a".repeat(64) }));
    expect(await currentPushEndpoint()).toBe("apns:" + "a".repeat(64));
  });

  it("com os avisos desligados não inscreve nada", async () => {
    render(<PushResync />);
    expect(await currentPushEndpoint()).toBeNull();
    expect(subscribePush).not.toHaveBeenCalled();
    expect(subscribeNativePush).not.toHaveBeenCalled();
  });
});
