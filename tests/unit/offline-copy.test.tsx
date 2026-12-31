import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearOfflineCopy, OFFLINE_KEY, saveOfflineCopy } from "@/features/offline/copy";
import { ClearOfflineCopy, OfflineCopy } from "@/features/offline/OfflineCopy";

vi.mock("@/features/widget/actions", () => ({ unlinkWidget: vi.fn() }));
vi.mock("@/features/siri/actions", () => ({ unlinkSiri: vi.fn() }));

const AGENDA = { v: 1, visto: "9h", vistoEm: 1, dias: [] };
const OLD = JSON.stringify({ owner: "t0:u0", agenda: { ...AGENDA, vistoEm: 0 } });
const MINE = JSON.stringify({ owner: "t1:u1", agenda: { ...AGENDA, vistoEm: 0 } });
const saved = () => localStorage.getItem(OFFLINE_KEY);
const reply = (status: number, body: unknown = AGENDA) => vi.fn(async () => Response.json(body, { status }));

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("cópia da agenda no aparelho", () => {
  it("guarda a agenda com o dono da conta", async () => {
    vi.stubGlobal("fetch", reply(200));
    await saveOfflineCopy("t1:u1");
    expect(JSON.parse(saved()!)).toEqual({ owner: "t1:u1", agenda: AGENDA });
  });

  it("conta diferente: apaga a anterior mesmo se a busca falhar", async () => {
    localStorage.setItem(OFFLINE_KEY, OLD);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("rede"))));
    await saveOfflineCopy("t1:u1");
    expect(saved()).toBeNull();
  });

  it("401 apaga; 500 e queda de rede mantêm a última", async () => {
    localStorage.setItem(OFFLINE_KEY, MINE);
    vi.stubGlobal("fetch", reply(500, { erro: "falha" }));
    await saveOfflineCopy("t1:u1");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("rede"))));
    await saveOfflineCopy("t1:u1");
    expect(saved()).toBe(MINE);
    vi.stubGlobal("fetch", reply(401, { erro: "desligado" }));
    await saveOfflineCopy("t1:u1");
    expect(saved()).toBeNull();
  });

  it("resposta que chega depois de sair da conta não regrava", async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (answer = r))));
    const pending = saveOfflineCopy("t1:u1");
    clearOfflineCopy();
    answer(Response.json(AGENDA));
    await pending;
    expect(saved()).toBeNull();
  });

  it("armazenamento bloqueado não derruba a tela", async () => {
    vi.stubGlobal("fetch", reply(200));
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("bloqueado"); },
      setItem: () => { throw new Error("bloqueado"); },
      removeItem: () => { throw new Error("bloqueado"); },
    });
    await expect(saveOfflineCopy("t1:u1")).resolves.toBeUndefined();
    expect(() => clearOfflineCopy()).not.toThrow();
  });

  it("sair da conta apaga a cópia", async () => {
    localStorage.setItem(OFFLINE_KEY, MINE);
    const { unlinkDeviceOnSignOut } = await import("@/features/native/device-link");
    await unlinkDeviceOnSignOut();
    expect(saved()).toBeNull();
  });

  it("o app aberto guarda ao abrir e quando a conexão volta; o login apaga", async () => {
    const fetch = reply(200);
    vi.stubGlobal("fetch", fetch);
    const { unmount } = render(<OfflineCopy owner="t1:u1" />);
    await waitFor(() => expect(saved()).not.toBeNull());
    window.dispatchEvent(new Event("online"));
    expect(fetch).toHaveBeenCalledTimes(2);
    unmount();
    window.dispatchEvent(new Event("online"));
    expect(fetch).toHaveBeenCalledTimes(2);
    await new Promise((r) => setTimeout(r));
    render(<ClearOfflineCopy />);
    expect(saved()).toBeNull();
  });
});
