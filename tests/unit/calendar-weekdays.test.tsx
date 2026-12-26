import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("v=mes&m=2026-05"),
}));
vi.mock("@/features/calendar/actions", () => ({ calendarYear: vi.fn() }));

import { CalendarShell } from "@/features/calendar/CalendarShell";

describe("Calendário: siglas dos dias da semana no mês", () => {
  const html = renderToStaticMarkup(
    <CalendarShell today="2026-05-10" year="2026" days={{}} closedWeekdays={[]}>
      {null}
    </CalendarShell>,
  );
  const page = new DOMParser().parseFromString(html, "text/html");

  it("há uma linha só, que não é redesenhada a cada mês", () => {
    expect(page.querySelectorAll(".cal-wk")).toHaveLength(1);
  });

  // Dentro da rolagem (sticky) o iPhone pintava a linha depois do resto da tela
  it("fica fora da rolagem e do carrossel de meses", () => {
    const row = page.querySelector(".cal-wk")!;
    expect(row.closest(".cal-scroll")).toBeNull();
    expect(row.closest(".cal-pager")).toBeNull();
  });
});
