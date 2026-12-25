import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlassDateReel } from "@/components/liquid-glass/glass-date-reel";

window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

globalThis.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;

/** Toca na opção de baixo ou de cima da coluna: ela gira até lá. */
function gira(coluna: HTMLElement, abaixo: number) {
  fireEvent.pointerDown(coluna, { button: 0, pointerId: 1, clientY: abaixo });
  fireEvent.pointerUp(coluna, { button: 0, pointerId: 1, clientY: abaixo });
}
/** Quadro a quadro: o React desenha entre um e outro, como no navegador. */
const passa = (ms: number) => {
  for (let t = 0; t < ms; t += 16) act(() => vi.advanceTimersByTime(16));
};

describe("roleta de horário: hora e logo minuto", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    HTMLElement.prototype.setPointerCapture = () => {};
  });
  afterEach(() => vi.useRealTimers());

  it("os dois giros valem: a hora que para primeiro não devolve o minuto que ainda gira", () => {
    const mudou = vi.fn();
    render(
      <GlassDateReel
        mode="time"
        aria-label="Horário"
        defaultValue="10:00"
        minuteStep={5}
        hourCycle={24}
        locale="pt-BR"
        onValueChange={mudou}
      />,
    );
    const [hora, minuto] = screen.getAllByRole("spinbutton");
    gira(hora, 40);
    passa(250);
    gira(minuto, 40);
    passa(3000);
    expect(mudou.mock.calls.map(([v]) => v)).toEqual(["11:00", "11:05"]);
  });
});
