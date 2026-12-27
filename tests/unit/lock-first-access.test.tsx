import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connectionItems, connectionsDown } from "@/components/nav/connections";
import { canSkip, dotStates, nextStep, summaryRows, type EntryFacts, type EntryResults } from "@/features/onboarding/steps";
import type { LockStatus } from "@/features/native/lock";

const m = vi.hoisted(() => ({ native: true, status: vi.fn(), setOptions: vi.fn(), problem: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => m.native, isPluginAvailable: () => true, getPlatform: () => "ios" },
  registerPlugin: () => ({ status: m.status, setOptions: m.setOptions, confirm: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { problem: m.problem, error: vi.fn() } }));

import { LOCK_INVITE_KEY, LockInvite } from "@/features/native/LockInvite";
import { LockScreen } from "@/features/onboarding/LockScreen";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);

const OFF: LockStatus = { available: true, kind: "face", open: false, actions: false };
const facts: EntryFacts = {
  push: "on",
  googleConnected: true,
  locationOn: false,
  profileComplete: true,
  isProfessional: false,
  soloSalon: true,
};
const results: EntryResults = { push: "on", calendar: "google", location: "skipped", lock: "skipped" };
const button = () => screen.findByRole("button", { name: "Ativar Face ID" });

beforeEach(() => {
  m.native = true;
  m.status.mockReset().mockResolvedValue(OFF);
  m.setOptions.mockReset().mockResolvedValue({ ok: true });
  m.problem.mockReset();
  localStorage.clear();
});

describe("passo do bloqueio", () => {
  it("entra depois da localização só quando dá para ligar, sem aumentar a barra", () => {
    expect(nextStep("location", { ...facts, lock: "ask" })).toBe("lock");
    expect(nextStep("location", { ...facts, lock: "none" })).toBe("intro");
    expect(nextStep("location", facts)).toBe("intro");
    expect(canSkip("lock")).toBe(true);
    expect(dotStates("lock")).toEqual(dotStates("location"));
  });

  it("o resumo só fala do bloqueio para quem viu a opção", () => {
    const lockRow = (r: EntryResults, f: EntryFacts) => summaryRows(r, f).find((row) => row.key === "lock");
    expect(lockRow({ ...results, lock: "on" }, { ...facts, lock: "none" })?.status).toBe("Ligado");
    expect(lockRow(results, { ...facts, lock: "ask" })?.status).toBe("Pulado");
    expect(lockRow(results, { ...facts, lock: "none" })).toBeUndefined();
  });

  it("a tela liga as duas opções; recusa fica; erro avisa; Agora não pula", async () => {
    const done = vi.fn();
    render(<LockScreen kind="face" onDone={done} />);
    m.setOptions.mockResolvedValueOnce({ ok: false });
    fireEvent.click(await button());
    await waitFor(() => expect(m.setOptions).toHaveBeenCalledWith({ open: true, actions: true }));
    expect(done).not.toHaveBeenCalled();
    m.setOptions.mockRejectedValueOnce(new Error("x"));
    await waitFor(async () => expect(await button()).toBeEnabled());
    fireEvent.click(await button());
    await waitFor(() => expect(m.problem).toHaveBeenCalled());
    await waitFor(async () => expect(await button()).toBeEnabled());
    fireEvent.click(await button());
    await waitFor(() => expect(done).toHaveBeenCalledWith("on"));
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(done).toHaveBeenCalledWith("skipped");
  });
});

describe("pendência nas conexões", () => {
  const base = { whatsapp: "open" as const, calendar: true, push: "on" as const, location: true, hasAddress: true };

  it("só existe onde há o que ativar, e conta quando desligado", () => {
    expect(connectionItems(base)).toHaveLength(4);
    expect(connectionItems({ ...base, lock: null })).toHaveLength(4);
    expect(connectionsDown(connectionItems({ ...base, lock: false }))).toBe(1);
    expect(connectionsDown(connectionItems({ ...base, lock: true }))).toBe(0);
  });
});

describe("LockInvite", () => {
  it("pergunta uma vez: Agora não grava no aparelho", async () => {
    render(<LockInvite />);
    fireEvent.click(await screen.findByRole("button", { name: "Agora não" }));
    expect(localStorage.getItem(LOCK_INVITE_KEY)).not.toBeNull();
    await waitFor(() => expect(screen.queryByText("Proteger o app")).toBeNull());
  });

  it("ativar liga as duas opções e não volta a perguntar", async () => {
    render(<LockInvite />);
    fireEvent.click(await button());
    await waitFor(() => expect(localStorage.getItem(LOCK_INVITE_KEY)).not.toBeNull());
    expect(m.setOptions).toHaveBeenCalledWith({ open: true, actions: true });
  });

  it("confirmação recusada: a janela fica", async () => {
    m.setOptions.mockResolvedValue({ ok: false });
    render(<LockInvite />);
    fireEvent.click(await button());
    await waitFor(() => expect(m.setOptions).toHaveBeenCalled());
    expect(screen.getByText("Proteger o app")).toBeTruthy();
    expect(localStorage.getItem(LOCK_INVITE_KEY)).toBeNull();
  });

  it.each([
    ["no navegador", () => void (m.native = false)],
    ["com uma opção ligada", () => void m.status.mockResolvedValue({ ...OFF, open: true })],
    ["sem senha no celular", () => void m.status.mockResolvedValue({ ...OFF, available: false })],
    ["já perguntado", () => localStorage.setItem(LOCK_INVITE_KEY, "1")],
  ])("não aparece %s", async (_, arrange) => {
    arrange();
    render(<LockInvite />);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText("Proteger o app")).toBeNull();
  });
});
