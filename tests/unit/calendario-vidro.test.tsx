import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, followGlass: vi.fn() }));

import { CalendarBar, TodayFab } from "@/features/calendar/CalendarBar";
import { setGlass } from "@/features/glass/useGlass";

const onToday = vi.fn();
const show = () =>
  render(
    <>
      <CalendarBar onPrev={() => {}} onNext={() => {}} prevLabel="Mês anterior" nextLabel="Próximo mês" onToday={onToday} />
      <TodayFab href="/calendario?v=mes" />
    </>,
  );

afterEach(() => act(() => setGlass(false)));

describe("topo do Calendário", () => {
  it("em vidro, Hoje fica entre as setas e o botão solto sai", () => {
    act(() => setGlass(true));
    show();
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual([
      "Mês anterior",
      "Hoje",
      "Próximo mês",
    ]);
    expect(screen.queryByRole("link", { name: "Hoje" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    expect(onToday).toHaveBeenCalledOnce();
  });

  it("sem a chave, como hoje", () => {
    show();
    expect(screen.queryByRole("button", { name: "Hoje" })).toBeNull();
    expect(screen.getByRole("link", { name: "Hoje" })).toBeTruthy();
  });
});
