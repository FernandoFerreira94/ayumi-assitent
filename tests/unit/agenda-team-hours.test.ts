import { describe, expect, it } from "vitest";
import { breakSpan, daySpan, outsideAllHours, teamWeek } from "@/features/appointments/agenda-grid";
import type { Day } from "@/features/hours/slots";

const h = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const span = (a: string, b: string) => ({ start: h(a), end: h(b) });
const week = (day: Day): Day[] => [null, day, day, day, day, day, null];

// Ana: 09–13 com pausa 11–11:30. Bia: 14–20 com pausa 17–18. Segunda = 1.
const ana = week({ opens: "09:00", closes: "13:00", breakStart: "11:00", breakEnd: "11:30" });
const bia = week({ opens: "14:00", closes: "20:00", breakStart: "17:00", breakEnd: "18:00" });
const shifts = [daySpan(ana[1]), daySpan(bia[1])];

/** Agenda em "Todas" com duas profissionais de horários diferentes. */
describe('"fora do expediente" em Todas', () => {
  it("horário fora para uma e dentro para a outra não aparece como fora", () => {
    expect(outsideAllHours(span("15:00", "16:00"), shifts)).toBe(false); // só a Bia trabalha
    expect(outsideAllHours(span("09:30", "10:30"), shifts)).toBe(false); // só a Ana trabalha
  });

  it("fora de todas aparece como fora, inclusive no vão entre os expedientes", () => {
    expect(outsideAllHours(span("08:00", "09:00"), shifts)).toBe(true);
    expect(outsideAllHours(span("13:00", "14:00"), shifts)).toBe(true);
    expect(outsideAllHours(span("12:30", "14:30"), shifts)).toBe(true); // nenhuma cobre o horário inteiro
    expect(outsideAllHours(span("20:00", "21:00"), shifts)).toBe(true);
  });

  it("todas de folga no dia: fora", () => {
    expect(outsideAllHours(span("10:00", "11:00"), [null, null])).toBe(true);
  });

  it("expediente do salão em Todas: do primeiro começo ao último fim; fechado só se todas folgam", () => {
    const team = teamWeek([ana, bia]);
    expect(daySpan(team[1])).toEqual(span("09:00", "20:00"));
    expect(team[0]).toBeNull();
    const soDomingo: Day[] = [{ opens: "10:00", closes: "12:00" }, null, null, null, null, null, null];
    expect(daySpan(teamWeek([ana, soDomingo])[0])).toEqual(span("10:00", "12:00"));
  });

  it("pausa em Todas: só a que todas as que trabalham no dia têm em comum", () => {
    expect(breakSpan(teamWeek([ana, bia])[1])).toBeNull();
    const ana2 = week({ opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:30" });
    const bia2 = week({ opens: "10:00", closes: "19:00", breakStart: "12:30", breakEnd: "14:00" });
    expect(breakSpan(teamWeek([ana2, bia2])[1])).toEqual(span("12:30", "13:30"));
    const semPausa = week({ opens: "09:00", closes: "18:00" });
    expect(breakSpan(teamWeek([ana2, semPausa])[1])).toBeNull();
  });

  it("uma profissional só: igual ao expediente dela", () => {
    expect(teamWeek([ana])).toEqual(ana);
  });
});

describe("aviso de fora no agendar: pelo expediente de quem atende", () => {
  it("usa a semana da profissional escolhida; sem semana dela (ou sem escolha), a que veio", async () => {
    const { chosenWeek } = await import("@/features/team/agenda-scope");
    const choices = [
      { id: "a", label: "Ana", week: ana },
      { id: "b", label: "Bia", week: bia },
    ];
    expect(chosenWeek(choices, "b", ana)).toBe(bia);
    expect(chosenWeek(choices, "a", bia)).toBe(ana);
    expect(chosenWeek([{ id: "a", label: "Ana" }], "a", bia)).toBe(bia);
    expect(chosenWeek(null, "", ana)).toBe(ana);
  });
});
