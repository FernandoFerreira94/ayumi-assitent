import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { weekOf } from "@/features/appointments/agenda-grid";
import { monthWeeks, stepDay } from "@/features/appointments/dias";
import { setGlass } from "@/features/glass/useGlass";
import { addDays } from "@/lib/dates";

// Fica até o fim: a gaveta do seletor de mês ainda consulta depois do teste
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/features/appointments/actions", () => ({ refreshAgenda: vi.fn() }));
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas />, followGlass: vi.fn() }));

const { WeekStrip } = await import("@/features/appointments/WeekStrip");

const HOJE = "2026-12-25";
const semanas = (date: string) =>
  Array.from({ length: 11 }, (_, i) => weekOf(addDays(date, (i - 5) * 7))).map((w) =>
    w.map((d) => ({ date: d, has: d === "2026-12-23", closed: d === "2026-12-27" })),
  );
const montar = (date = HOJE) =>
  render(<WeekStrip date={date} today={HOJE} weeks={semanas(date)} summary="2 atendimentos" base="/agenda" />);

beforeEach(() => {
  push.mockClear();
});
afterEach(() => {
  setGlass(false);
});

describe("dias", () => {
  it("o mês vem em semanas de domingo a sábado", () => {
    const m = monthWeeks("2026-12-25");
    expect([m.length, m[0][0], m.at(-1)![6]]).toEqual([5, "2026-11-29", "2027-01-02"]);
  });
  it("a seta anda uma semana; com o mês aberto, vai ao dia 1 do vizinho ou a hoje", () => {
    expect(stepDay("2026-12-25", 1, "week", HOJE)).toBe("2027-01-01");
    expect(stepDay("2026-12-25", 1, "month", HOJE)).toBe("2027-01-01");
    expect(stepDay("2027-01-20", -1, "month", HOJE)).toBe(HOJE);
    expect(stepDay("2027-01-31", 1, "month", HOJE)).toBe("2027-02-01");
  });
});

describe("faixa de dias", () => {
  it("sem a chave, segue com o seletor de mês de hoje", () => {
    montar();
    expect(screen.getByRole("button", { name: /trocar mês/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mostrar o mês" })).toBeNull();
  });

  it("com a chave, abre o mês no lugar e fecha de volta", () => {
    setGlass(true);
    montar();
    const nav = screen.getByRole("navigation", { name: "Dias da semana" });
    const abrir = screen.getByRole("button", { name: "Mostrar o mês" });
    expect(abrir).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(abrir);
    expect(within(nav).getAllByRole("link")).toHaveLength(35);
    const fechar = screen.getByRole("button", { name: "Mostrar a semana" });
    expect(fechar).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(fechar);
    // O React ouve o nome com prefixo quando o jsdom não tem AnimationEvent
    for (const nome of ["animationend", "webkitAnimationEnd"])
      act(() => void nav.querySelector(".dias-mes")?.dispatchEvent(new Event(nome, { bubbles: true })));
    expect(nav.querySelector(".dias-mes")).toBeNull();
    expect(nav.querySelector(".wk-scroll")).not.toBeNull();
  });

  it("mantém hoje, dia fechado e link de cada dia", () => {
    setGlass(true);
    montar();
    expect(screen.getByRole("link", { name: /\(hoje\)/ })).toHaveAttribute("aria-current", "date");
    expect(screen.getByRole("link", { name: /27.*estabelecimento fechado/ })).toHaveAttribute("href", "/agenda?d=2026-12-27");
  });

  it("no mês, a seta mostra o mês vizinho antes de o servidor responder", () => {
    setGlass(true);
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar o mês" }));
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByText("Fevereiro de 2027")).toBeInTheDocument();
    expect(push).toHaveBeenLastCalledWith("/agenda?d=2027-02-01", { scroll: false });
    expect(screen.getByRole("link", { name: /28 de fevereiro/i })).toBeInTheDocument();
  });

  it("deslizar o mês com o dedo troca de mês; rolar na vertical não", () => {
    setGlass(true);
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar o mês" }));
    const mes = document.querySelector(".dias-mes")!;
    const toque = (x: number, y: number) => ({ changedTouches: [{ clientX: x, clientY: y }] });
    act(() => {
      fireEvent.touchStart(mes, toque(200, 100));
      fireEvent.touchEnd(mes, toque(190, 220));
    });
    expect(push).not.toHaveBeenCalled();
    fireEvent.touchStart(mes, toque(250, 100));
    fireEvent.touchEnd(mes, toque(120, 110));
    expect(push).toHaveBeenLastCalledWith("/agenda?d=2027-01-01", { scroll: false });
  });
});
