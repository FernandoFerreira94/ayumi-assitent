import { act, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BondSync } from "@/components/brand/BondSync";
import { useBond } from "@/components/brand/bond-store";
import { notify } from "@/components/feedback/toast";
import { touchMascotBond } from "@/features/salon/mascot-actions";

vi.mock("@/features/salon/mascot-actions", () => ({ touchMascotBond: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));

const back = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));

describe("BondSync", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    vi.mocked(touchMascotBond).mockReset().mockResolvedValue({ ok: true, data: { days: 12, formal: false } });
  });
  afterEach(() => void vi.useRealTimers());

  it("registra ao abrir e de novo só em outro dia", async () => {
    const bond = renderHook(() => useBond());
    await act(async () => void render(<BondSync initial={{ days: 11, formal: false }} />));
    expect(bond.result.current).toMatchObject({ days: 12, level: 1 });
    await back();
    expect(touchMascotBond).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-28T12:00:00Z"));
    await back();
    expect(touchMascotBond).toHaveBeenCalledTimes(2);
  });

  it("falha mantém o nível e não avisa", async () => {
    vi.mocked(touchMascotBond).mockRejectedValue(new Error("sem internet"));
    const bond = renderHook(() => useBond());
    await act(async () => void render(<BondSync initial={{ days: 40, formal: false }} />));
    expect(bond.result.current).toMatchObject({ days: 40, level: 2 });
    expect(notify.error).not.toHaveBeenCalled();
  });
});
