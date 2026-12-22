import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreUpdateNotice } from "@/features/native/StoreUpdateNotice";
import { PLAY_STORE_URL } from "@/features/install/store";

// A folha usa vaul; jsdom não tem matchMedia
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

const getInfo = vi.fn();
let platform = "android";
let busy = false;

vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => platform } }));
vi.mock("@capacitor/app", () => ({ App: { getInfo: (...a: unknown[]) => getInfo(...a) } }));
vi.mock("@/lib/update-check", () => ({ isBusy: () => busy }));
vi.mock("@/features/native/store-version", async (original) => ({
  ...(await original<typeof import("@/features/native/store-version")>()),
  MIN_ANDROID_BUILD: 5,
}));

function setup(o: { ua: string; platform: string; build: string }) {
  Object.defineProperty(navigator, "userAgent", { value: o.ua, configurable: true });
  platform = o.platform;
  getInfo.mockResolvedValue({ build: o.build });
  return render(<StoreUpdateNotice />);
}

beforeEach(() => {
  busy = false;
  getInfo.mockReset();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("StoreUpdateNotice", () => {
  it("app antigo no Android mostra o aviso com link da loja", async () => {
    setup({ ua: `${ANDROID} BubblyApp/0.1`, platform: "android", build: "3" });
    expect(await screen.findByRole("dialog", { name: "Atualize o Bubbly" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "Atualizar" });
    expect(link.getAttribute("href")).toBe(PLAY_STORE_URL);
    expect(link.getAttribute("target")).toBeNull(); // o Capacitor abre endereço de fora no sistema
  });

  it("Agora não fecha e só volta no dia seguinte", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    const first = setup({ ua: `${ANDROID} BubblyApp/0.1`, platform: "android", build: "3" });
    fireEvent.click(await screen.findByRole("button", { name: "Agora não" }));
    expect(localStorage.getItem("bubbly:atualizar-loja")).toBe("2026-12-22");
    first.unmount();

    // mesmo dia: não volta (a folha do vaul sai com animação, que o jsdom não roda: por isso se remonta)
    const sameDay = render(<StoreUpdateNotice />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    sameDay.unmount();

    // dia seguinte: volta
    vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
    render(<StoreUpdateNotice />);
    expect(await screen.findByRole("dialog", { name: "Atualize o Bubbly" })).toBeTruthy();
  });

  it("app em dia não vê nada", async () => {
    setup({ ua: `${ANDROID} BubblyApp/0.1`, platform: "android", build: "5" });
    await waitFor(() => expect(getInfo).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("iPhone não vê nada", async () => {
    setup({ ua: `${IPHONE} BubblyApp/0.1`, platform: "ios", build: "3" });
    await act(async () => {});
    await waitFor(() => expect(getInfo).not.toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("navegador comum não consulta a versão nem mostra nada", async () => {
    setup({ ua: ANDROID, platform: "web", build: "3" });
    await act(async () => {});
    expect(getInfo).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("com outra folha aberta, espera a próxima volta ao app", async () => {
    busy = true;
    setup({ ua: `${ANDROID} BubblyApp/0.1`, platform: "android", build: "3" });
    await waitFor(() => expect(getInfo).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
    busy = false;
    fireEvent(document, new Event("visibilitychange"));
    expect(await screen.findByRole("dialog", { name: "Atualize o Bubbly" })).toBeTruthy();
  });

  it("sem armazenamento, não mostra (não dá para limitar a uma vez por dia)", async () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    setup({ ua: `${ANDROID} BubblyApp/0.1`, platform: "android", build: "3" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    spy.mockRestore();
  });
});
