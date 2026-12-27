import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({
  platform: "ios",
  plugins: [] as string[],
  bridges: {} as Record<string, { unlink: () => Promise<{ token?: string }> }>,
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => native.platform !== "web",
    getPlatform: () => native.platform,
    isPluginAvailable: (name: string) => native.plugins.includes(name),
  },
  registerPlugin: (name: string) => ({ unlink: () => native.bridges[name].unlink() }),
}));
const revoke = vi.hoisted(() => ({ widget: vi.fn(), siri: vi.fn() }));
vi.mock("@/features/widget/actions", () => ({ linkWidget: vi.fn(), unlinkWidget: revoke.widget }));
vi.mock("@/features/siri/actions", () => ({ linkSiri: vi.fn(), unlinkSiri: revoke.siri }));

const nav = vi.hoisted(() => ({ pathname: "/agenda", search: "", replace: vi.fn(), sheet: vi.fn() }));
vi.mock("next/navigation", () => {
  let params = new URLSearchParams();
  const router = { replace: nav.replace };
  return {
    usePathname: () => nav.pathname,
    useRouter: () => router,
    // Mesmo objeto enquanto o endereço não muda, como no Next
    useSearchParams: () => (params.toString() === nav.search ? params : (params = new URLSearchParams(nav.search))),
  };
});
vi.mock("@/features/appointments/NewAppointmentSheet", () => ({
  NewAppointmentSheet: ({ openKey }: { openKey: number }) => {
    nav.sheet(openKey);
    return null;
  },
}));
vi.mock("@/features/appointments/actions", () => ({
  loadBookingOptions: vi.fn(async () => ({ ok: true, data: { clients: [], services: [], week: [] } })),
}));

import { QuickBook } from "@/features/appointments/QuickBook";
import { unlinkDeviceOnSignOut } from "@/features/native/device-link";
import { siriPlugin } from "@/features/native/siri";

beforeEach(() => {
  native.platform = "ios";
  native.plugins = ["BubblySiri"];
  native.bridges = {};
  nav.pathname = "/agenda";
  nav.search = "";
  vi.clearAllMocks();
});

afterEach(() => vi.useRealTimers());

describe("siriPlugin", () => {
  it("existe no iPhone com o plugin", () => {
    expect(siriPlugin()).not.toBeNull();
  });

  it.each([
    ["Android", "android", ["BubblySiri"]],
    ["navegador", "web", ["BubblySiri"]],
    ["iPhone com o app 1.0, sem o plugin", "ios", []],
  ])("é null no %s", (_, platform, plugins) => {
    native.platform = platform;
    native.plugins = plugins;
    expect(siriPlugin()).toBeNull();
  });
});

describe("unlinkDeviceOnSignOut", () => {
  it("revoga no servidor a chave que o aparelho devolveu", async () => {
    native.bridges.BubblySiri = { unlink: async () => ({ token: "chave-siri" }) };
    await unlinkDeviceOnSignOut();
    expect(revoke.siri).toHaveBeenCalledWith("chave-siri");
    expect(revoke.widget).not.toHaveBeenCalled();
  });

  // Cada aparelho só tem um dos dois plugins; o que lança não pode derrubar a saída
  it.each([
    ["BubblyWidget", "android"],
    ["BubblySiri", "ios"],
  ])("resolve mesmo se o plugin %s lançar", async (name, platform) => {
    native.platform = platform;
    native.plugins = [name];
    native.bridges[name] = {
      unlink: async () => {
        throw new Error("nativo");
      },
    };
    await expect(unlinkDeviceOnSignOut()).resolves.toBeUndefined();
    expect(revoke.widget).not.toHaveBeenCalled();
    expect(revoke.siri).not.toHaveBeenCalled();
  });

  it("não segura a saída por mais de 2 s", async () => {
    vi.useFakeTimers();
    native.bridges.BubblySiri = { unlink: () => new Promise(() => {}) };
    let done = false;
    void unlinkDeviceOnSignOut().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toBe(true);
  });
});

describe("QuickBook com ?novo=1", () => {
  const openKey = () => nav.sheet.mock.lastCall?.[0];

  it("abre a folha uma vez e tira o parâmetro do endereço", () => {
    nav.search = "novo=1";
    const { rerender } = render(<QuickBook />);
    rerender(<QuickBook />);
    expect(openKey()).toBe(1);
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith("/agenda");
  });

  it("mantém o dia do endereço", () => {
    nav.search = "d=2026-12-30&novo=1";
    render(<QuickBook />);
    expect(nav.replace).toHaveBeenCalledWith("/agenda?d=2026-12-30");
  });

  it("em outra tela o ?novo=1 é dela (em /servicos abre o novo serviço)", () => {
    nav.pathname = "/servicos";
    nav.search = "novo=1";
    render(<QuickBook />);
    expect(openKey()).toBe(0);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("sem o parâmetro não abre", () => {
    render(<QuickBook />);
    expect(openKey()).toBe(0);
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
