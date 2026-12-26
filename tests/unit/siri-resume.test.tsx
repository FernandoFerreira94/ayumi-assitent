import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WidgetPlugin } from "@/features/native/widget-core";

const mocks = vi.hoisted(() => ({ plugin: vi.fn(), issue: vi.fn() }));
vi.mock("@/features/native/siri", () => ({ siriPlugin: mocks.plugin }));
vi.mock("@/features/siri/actions", () => ({ linkSiri: mocks.issue, unlinkSiri: vi.fn() }));
vi.mock("@/features/widget/actions", () => ({ unlinkWidget: vi.fn() }));

import { unlinkDeviceOnSignOut } from "@/features/native/device-link";
import { SiriLink } from "@/features/native/SiriLink";
import { setLeaving } from "@/features/native/widget-core";

let owner: string | null;
const plugin: WidgetPlugin = {
  status: vi.fn(async () => ({ owner })),
  link: vi.fn(async (o) => void (owner = o.owner)),
  unlink: vi.fn(async () => ({})),
};

const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
const show = async (state: "visible" | "hidden") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
  await flush();
};

beforeEach(() => {
  vi.clearAllMocks();
  owner = null;
  setLeaving(false);
  mocks.plugin.mockReturnValue(plugin);
  mocks.issue.mockResolvedValue({ ok: true, data: { token: `bub_${"a".repeat(43)}` } });
});
afterEach(() => vi.restoreAllMocks());

describe("SiriLink", () => {
  it("ao voltar para a frente sem chave (401 na Siri), liga de novo", async () => {
    render(<SiriLink owner="t1:u1" />);
    await flush();
    owner = null;
    await show("visible");
    expect(mocks.issue).toHaveBeenCalledTimes(2);
    expect(owner).toBe("t1:u1");
  });

  it("ao voltar com a mesma conta ligada, não emite", async () => {
    owner = "t1:u1";
    render(<SiriLink owner="t1:u1" />);
    await show("visible");
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it("indo para o fundo, não faz nada", async () => {
    render(<SiriLink owner="t1:u1" />);
    await flush();
    owner = null;
    await show("hidden");
    expect(mocks.issue).toHaveBeenCalledTimes(1);
  });

  it("gatilhos sobrepostos emitem uma chave só", async () => {
    let answer!: (v: unknown) => void;
    mocks.issue.mockReturnValue(new Promise((r) => (answer = r)));
    render(<SiriLink owner="t1:u1" />);
    await show("visible");
    await show("visible");
    await act(async () => answer({ ok: true, data: { token: `bub_${"a".repeat(43)}` } }));
    await flush();
    expect(mocks.issue).toHaveBeenCalledTimes(1);
    expect(plugin.link).toHaveBeenCalledTimes(1);
  });

  it("desmontado, para de escutar", async () => {
    const { unmount } = render(<SiriLink owner="t1:u1" />);
    await flush();
    unmount();
    owner = null;
    await show("visible");
    expect(mocks.issue).toHaveBeenCalledTimes(1);
  });

  it("a chave que chega depois da saída da conta não é ligada", async () => {
    let answer!: (v: unknown) => void;
    mocks.issue.mockReturnValue(new Promise((r) => (answer = r)));
    render(<SiriLink owner="t1:u1" />);
    await flush();
    await unlinkDeviceOnSignOut();
    await act(async () => answer({ ok: true, data: { token: `bub_${"a".repeat(43)}` } }));
    await flush();
    expect(plugin.link).not.toHaveBeenCalled();
  });

  it("saindo da conta, voltar para a frente não emite; se a saída for desfeita, liga de novo", async () => {
    render(<SiriLink owner="t1:u1" />);
    await flush();
    await unlinkDeviceOnSignOut();
    owner = null;
    await show("visible");
    expect(mocks.issue).toHaveBeenCalledTimes(1);
    setLeaving(false);
    await show("visible");
    expect(mocks.issue).toHaveBeenCalledTimes(2);
    expect(owner).toBe("t1:u1");
  });

  it("sem o plugin, não escuta nada", () => {
    mocks.plugin.mockReturnValue(null);
    const add = vi.spyOn(document, "addEventListener");
    render(<SiriLink owner="t1:u1" />);
    expect(add.mock.calls.map((c) => c[0])).not.toContain("visibilitychange");
  });
});
