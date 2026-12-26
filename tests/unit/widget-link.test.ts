import { describe, expect, it, vi } from "vitest";
import { appPathFromLink, needsNavigation } from "@/features/native/links";
import { syncWidget, type WidgetPlugin } from "@/features/native/widget-core";

const TOKEN = `bub_${"a".repeat(43)}`;
const BASE = "https://app.bubbly.test";

function fake(owner: string | null, calls: string[] = []) {
  const p: WidgetPlugin = {
    status: vi.fn(async () => ({ owner })),
    link: vi.fn(async () => void calls.push("link")),
    unlink: vi.fn(async () => {
      calls.push("unlink");
      return {};
    }),
  };
  const issue = vi.fn(async () => {
    calls.push("issue");
    return { ok: true as const, data: { token: TOKEN } };
  });
  return { p, issue, calls };
}

describe("syncWidget", () => {
  it("mesmo owner: não emite nem liga", async () => {
    const { p, issue } = fake("t1:u1");
    await syncWidget(p, "t1:u1", BASE, issue);
    expect(issue).not.toHaveBeenCalled();
    expect(p.link).not.toHaveBeenCalled();
    expect(p.unlink).not.toHaveBeenCalled();
  });

  it("sem owner: liga uma vez com a chave nova", async () => {
    const { p, issue } = fake(null);
    await syncWidget(p, "t1:u1", BASE, issue);
    expect(p.link).toHaveBeenCalledTimes(1);
    expect(p.link).toHaveBeenCalledWith({ token: TOKEN, owner: "t1:u1", baseUrl: BASE });
    expect(p.unlink).not.toHaveBeenCalled();
  });

  it("outro owner: desliga antes de emitir", async () => {
    const { p, issue, calls } = fake("t0:u0");
    await syncWidget(p, "t1:u1", BASE, issue);
    expect(calls).toEqual(["unlink", "issue", "link"]);
  });

  it("outro owner e emissão falha: segue desligado e não liga", async () => {
    const { p, calls } = fake("t0:u0");
    const issue = vi.fn(async () => ({ ok: false as const, code: "UNKNOWN" as const }));
    await syncWidget(p, "t1:u1", BASE, issue);
    expect(calls).toEqual(["unlink"]);
    expect(p.link).not.toHaveBeenCalled();
  });

  it("emissão que lança não propaga", async () => {
    const { p } = fake(null);
    const issue = vi.fn(async () => {
      throw new Error("rede");
    });
    await expect(syncWidget(p, "t1:u1", BASE, issue)).resolves.toBeUndefined();
    expect(p.link).not.toHaveBeenCalled();
  });

  it("plugin que lança não propaga", async () => {
    const { p, issue } = fake(null);
    p.status = vi.fn(async () => {
      throw new Error("nativo");
    });
    await expect(syncWidget(p, "t1:u1", BASE, issue)).resolves.toBeUndefined();
  });

  it("status sem a chave owner (undefined) conta como desligado", async () => {
    const { p, issue } = fake(null);
    p.status = vi.fn(async () => ({}) as { owner: string | null });
    await syncWidget(p, "t1:u1", BASE, issue);
    expect(p.link).toHaveBeenCalledTimes(1);
  });
});

describe("appPathFromLink", () => {
  it("aceita br.app.bubbly://agenda e recusa o que não conhece", () => {
    expect(appPathFromLink("br.app.bubbly://agenda")).toBe("/agenda");
    expect(appPathFromLink("br.app.bubbly://agenda.evil")).toBeNull();
    expect(appPathFromLink("br.app.bubbly://auth?code=x")).toBeNull();
    expect(appPathFromLink("https://x")).toBeNull();
  });

  it("br.app.bubbly://novo abre Novo agendamento, sem parâmetros extras", () => {
    expect(appPathFromLink("br.app.bubbly://novo")).toBe("/agenda?novo=1");
    expect(appPathFromLink("br.app.bubbly://novo?x=1")).toBeNull();
  });
});

describe("needsNavigation", () => {
  const at = (pathname: string, search = "") => ({ pathname, search });

  it("link agenda (widget): já no Painel não recarrega, mesmo com outro dia ou atendimento aberto", () => {
    expect(needsNavigation("/agenda", at("/agenda"))).toBe(false);
    expect(needsNavigation("/agenda", at("/agenda", "?d=2026-12-30"))).toBe(false);
    expect(needsNavigation("/agenda", at("/agenda", "?appt=1"))).toBe(false);
    expect(needsNavigation("/agenda", at("/clientes"))).toBe(true);
  });

  it("link novo (Siri): no Painel sem o ?novo=1 navega", () => {
    expect(needsNavigation("/agenda?novo=1", at("/agenda"))).toBe(true);
    expect(needsNavigation("/agenda?novo=1", at("/agenda", "?d=2026-12-30"))).toBe(true);
    expect(needsNavigation("/agenda?novo=1", at("/agenda", "?novo=1"))).toBe(false);
  });
});
