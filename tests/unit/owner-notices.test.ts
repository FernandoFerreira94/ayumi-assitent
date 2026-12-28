import { holidayOffText } from "@/features/owner-notices/texts";
import { describe, expect, it } from "vitest";
import { easter, holidayOn, holidaysOf } from "@/features/owner-notices/holidays";
import { dueNotices, type DayInput } from "@/features/owner-notices/plan";
import { bankOf, greetingFor } from "@/features/owner-notices/phrases";
import { dayEndText, dayEndTitle, morningText, pickVariant, weekFallback } from "@/features/owner-notices/texts";
import { isSunny, skyLabel, weatherEmoji, weatherLine } from "@/features/owner-notices/weather";
import { mascotTitle } from "@/features/owner-notices/core";
import { ufFromCode } from "@/features/owner-notices/device-location";

const h = (hh: number, mm = 0) => hh * 60 + mm;
const work: DayInput = {
  nowMin: h(7),
  weekday: 2,
  hours: { opens: h(9), closes: h(18) },
  appts: [
    { start: h(10), end: h(11) },
    { start: h(14), end: h(15) },
  ],
  fullDayBlock: false,
  greetTomorrow: false,
};
const kinds = (d: DayInput) => dueNotices(d).map((x) => x.kind);
const at = (hh: number) => [{ start: h(hh), end: h(hh + 1) }];
const OPENER = "Seu dia está organizado.";

describe("quando cada aviso sai", () => {
  it("resumo da manhã 2 horas antes da primeira cliente", () => {
    expect(kinds({ ...work, nowMin: h(7, 55) })).toEqual([]);
    expect(kinds({ ...work, nowMin: h(8) })).toEqual(["morning"]);
    expect(kinds({ ...work, nowMin: h(10) })).toEqual([]);
  });
  it("dia de trabalho sem clientes avisa perto da abertura", () => {
    expect(kinds({ ...work, appts: [], nowMin: h(8) })).toEqual(["morning"]);
    expect(kinds({ ...work, appts: [], nowMin: h(6, 55) })).toEqual([]);
  });
  it("fim do expediente no fechamento ou depois da última cliente", () => {
    expect(kinds({ ...work, nowMin: h(18) })).toEqual(["day_end"]);
    const late = { ...work, appts: [...work.appts, { start: h(19), end: h(20, 30) }] };
    expect(kinds({ ...late, nowMin: h(18) })).toEqual([]);
    expect(kinds({ ...late, nowMin: h(20, 30) })).toEqual(["day_end"]);
    expect(kinds({ ...late, nowMin: h(23, 35) })).toEqual([]);
  });
  it("folga não manda aviso do dia (sem expediente ou bloqueio do dia inteiro)", () => {
    for (let m = 0; m < 24 * 60; m += 30) {
      expect(kinds({ ...work, hours: null, appts: [], nowMin: m })).toEqual([]);
      expect(kinds({ ...work, appts: [], fullDayBlock: true, nowMin: m })).toEqual([]);
    }
  });
  it("domingo à noite manda o roteiro da semana", () => {
    expect(dueNotices({ ...work, weekday: 0, hours: null, appts: [], nowMin: h(19) })).toContainEqual({
      kind: "week",
      tomorrow: true,
    });
  });
  it("véspera de data comemorativa pergunta às 10h", () => {
    expect(kinds({ ...work, greetTomorrow: true, nowMin: h(10, 5) })).toContain("holiday");
  });
});

describe("feriados", () => {
  it("datas móveis pela Páscoa", () => {
    expect(easter(2026)).toBe("2026-04-05");
    expect(easter(2027)).toBe("2027-03-28");
    const y = holidaysOf(2026);
    expect(y.find((x) => x.name === "Sexta-feira Santa")?.date).toBe("2026-04-03");
    expect(y.find((x) => x.name === "Carnaval")?.date).toBe("2026-02-16");
    expect(y.find((x) => x.name === "Dia das Mães")?.date).toBe("2026-05-10");
    expect(y.find((x) => x.name === "Dia dos Pais")?.date).toBe("2026-08-09");
  });
  it("estaduais pela UF e municipais pela cidade", () => {
    expect(holidayOn("2026-07-09", "SP")?.scope).toBe("estadual");
    expect(holidayOn("2026-07-09", "RJ")).toBeNull();
    expect(holidayOn("2026-01-25", "SP", "São Paulo")?.name).toBe("Aniversário da Cidade");
    expect(holidayOn("2026-01-25", "SP", "Campinas")).toBeNull();
  });
  it("Natal é data para mandar carinho", () => {
    expect(holidayOn("2026-12-25")).toMatchObject({ greet: true, holiday: true });
  });
});

describe("textos", () => {
  it("não repete as últimas frases", () => {
    for (let i = 0; i < 20; i++) expect([0, 1, 2]).not.toContain(pickVariant(6, [0, 1, 2]));
    expect(pickVariant(2, [0, 1], () => 0)).toBe(1);
  });
  it("resumo da manhã enxuto: quantidade, primeira cliente, status e pedidos em aberto", () => {
    const t = morningText(OPENER, "Bom dia, Yumi!", {
      names: ["Ana Souza", "Bia", "Carla", "Duda", "Eva", "Fê"],
      firstTime: "09:00",
      confirmed: 3,
      pending: 1,
      reschedule: 1,
      cancel: 2,
      birthdays: [],
    });
    expect(t.title).toBe("Bom dia, Yumi! ☀️");
    expect(t.body).toBe(
      "Seu dia está organizado. 6 clientes, a primeira às 09:00: 3 confirmadas e 1 pendente. 1 pedido para remarcar em aberto. 2 pedidos para cancelar em aberto.",
    );
    expect(t.body).not.toContain("Ana");
  });
  it("aniversariantes de hoje entram no resumo da manhã", () => {
    const day = { names: ["Ana Souza"], firstTime: "09:00", confirmed: 1, pending: 0, reschedule: 0, cancel: 0 };
    expect(morningText(OPENER, "Bom dia!", { ...day, birthdays: ["Ana", "Bia"] }).body).toContain("Hoje é aniversário de Ana e Bia 🎂");
    expect(morningText(OPENER, "Bom dia!", { ...day, birthdays: [] }).body).not.toContain("aniversário");
  });
  it("dia vazio com aniversariante mantém a frase de agenda livre e a linha do aniversário", () => {
    const empty = { names: [], firstTime: "", confirmed: 0, pending: 0, reschedule: 0, cancel: 0, birthdays: ["Ana"] };
    const body = morningText("Agenda livre.", "Bom dia!", empty).body;
    expect(body).toBe("Agenda livre. Hoje é aniversário de Ana 🎂");
  });
  it("dia sem nada marcado", () => {
    expect(morningText("Agenda livre.", "Bom dia!", null).body).toBe("Agenda livre.");
  });
  it("fim do expediente: resumo de hoje e de amanhã", () => {
    const today = { served: 5, noShow: 1, cancelled: 0, reschedule: 2 };
    const t = dayEndText("Bom descanso.", "Fim do expediente ✨", today, { off: false, count: 3, firstTime: "09:00" });
    expect(t.title).toBe("Fim do expediente ✨");
    expect(t.body).toContain("Hoje: 5 clientes atendidos, 1 falta e 2 pedidos para remarcar.");
    expect(t.body).toContain("Amanhã: 3 clientes, a primeira às 09:00.");
    expect(t.body).toContain("Bom descanso.");
    const one = { served: 1, noShow: 0, cancelled: 0, reschedule: 0 };
    expect(dayEndText("x", "t", one, { off: false, count: 0, firstTime: null }).body).toContain(
      "Hoje: 1 cliente atendido.\nAmanhã: agenda livre por enquanto.",
    );
    expect(dayEndText("x", "t", one, { off: true }).body).toContain("Amanhã: folga.");
  });
  it("fim do expediente diz boa noite a partir das 18h", () => {
    expect(dayEndTitle(h(18), "Boa noite, {nome}!", "Yumi")).toBe("Boa noite, Yumi! 🌙");
    expect(dayEndTitle(h(14), "Boa noite, {nome}!", "Yumi")).toBe("Fim do expediente ✨");
  });
  it("nenhum texto fala de dinheiro", () => {
    const all = [...bankOf("empty", null), ...bankOf("dayEnd", null), ...bankOf("dayEndLate", null), greetingFor("2026-12-25", "Natal", "X", null)];
    for (const t of all) expect(t).not.toMatch(/R\$|reais|faturamento|ganho/i);
  });
  it("roteiro sem IA", () => {
    const days = [
      { date: "2026-11-16", label: "Seg 16/11", off: false, count: 2, holiday: null },
      { date: "2026-11-20", label: "Sex 20/11", off: true, count: 0, holiday: "Dia da Consciência Negra" },
    ];
    const w = weekFallback(days, "Semana nova chegando!", "Boa semana!");
    expect(w).toContain("Semana nova chegando! 2 clientes marcados até agora.");
    expect(w).toContain("Seg 16/11: 2 clientes");
    expect(w).toContain("Sex 20/11: folga · Dia da Consciência Negra");
    expect(w.endsWith("Boa semana!")).toBe(true);
    const empty = weekFallback([{ ...days[0]!, count: 0 }], "Semana cheia vem aí!", "Boa semana!");
    expect(empty).toContain("Semana nova e agenda aberta.");
    expect(empty).not.toContain("Semana cheia");
  });
  it("mensagem pronta para a cliente assina com o salão", () => {
    expect(greetingFor("2026-12-25", "Natal", "Studio Yumi", null)).toContain("Studio Yumi");
  });
});

describe("previsão do tempo", () => {
  it("resume céu, temperatura e chuva", () => {
    expect(weatherLine({ code: 61, min: 17, max: 22, rain: 80 })).toBe(
      "Previsão: chuva, 17° a 22°, 80% de chance de chuva. Leve o guarda-chuva ☔",
    );
    expect(weatherLine({ code: 0, min: 20, max: 28, rain: 0 })).toBe("Previsão: céu limpo, 20° a 28°. Dia bonito ☀️");
    expect(weatherLine({ code: 3, min: 10, max: 16, rain: 10 })).toContain("frio");
  });
  it("sol = céu limpo e pouca chance de chuva", () => {
    expect(isSunny({ code: 1, min: 20, max: 30, rain: 10 })).toBe(true);
    expect(isSunny({ code: 1, min: 20, max: 30, rain: 60 })).toBe(false);
    expect(skyLabel(3)).toBe("nublado");
  });
});

describe("localização do aparelho", () => {
  it("UF a partir do código da BigDataCloud", () => {
    expect(ufFromCode("BR-SP")).toBe("SP");
    expect(ufFromCode("US-CA")).toBeNull();
    expect(ufFromCode(undefined)).toBeNull();
  });
});

describe("emoji do aviso", () => {
  it("segue o céu da previsão; à noite o céu limpo vira lua", () => {
    expect(weatherEmoji(0, false)).toBe("☀️");
    expect(weatherEmoji(0, true)).toBe("🌙");
    expect(weatherEmoji(2, false)).toBe("🌤️");
    expect(weatherEmoji(3, false)).toBe("☁️");
    expect(weatherEmoji(63, false)).toBe("🌧️");
    expect(weatherEmoji(95, false)).toBe("⛈️");
  });
  it("título da manhã usa o emoji da previsão quando há previsão", () => {
    expect(morningText(OPENER, "Bom dia, Yumi!", null, weatherEmoji(63, false)).title).toBe("Bom dia, Yumi! 🌧️");
  });
  it("mascote do perfil entra no fim do título; mascote desconhecido é ignorado", () => {
    expect(mascotTitle("Bom dia, Yumi! ☀️", "lulu")).toBe("Bom dia, Yumi! ☀️ 🐰");
    expect(mascotTitle("Bom dia, Yumi! ☀️", "bambu")).toBe("Bom dia, Yumi! ☀️ 🐼");
    expect(mascotTitle("Bom dia", "xyz")).toBe("Bom dia");
    expect(mascotTitle("Bom dia")).toBe("Bom dia");
    // O envio também aplica o emoji: não pode repetir
    expect(mascotTitle("Bom dia 🐰", "lulu")).toBe("Bom dia 🐰");
  });
});

describe("bom dia", () => {
  it("só sai 2 horas antes da primeira cliente, sem bom dia fixo às 8h", () => {
    // primeira cliente às 10h
    expect(kinds({ ...work, nowMin: h(7, 59) })).not.toContain("morning");
    expect(kinds({ ...work, nowMin: h(8) })).toContain("morning");
    expect(kinds({ ...work, appts: [{ start: h(13), end: h(14) }], nowMin: h(8) })).toEqual([]);
    expect(kinds({ ...work, appts: [{ start: h(13), end: h(14) }], nowMin: h(11) })).toContain("morning");
  });
});

describe("só bom dia de manhã", () => {
  it("quem só atende à tarde recebe às 11h, nunca depois do meio-dia", () => {
    expect(kinds({ ...work, appts: at(15), nowMin: h(10, 55) })).not.toContain("morning");
    expect(kinds({ ...work, appts: at(15), nowMin: h(11) })).toContain("morning");
    expect(kinds({ ...work, appts: at(15), nowMin: h(12) })).not.toContain("morning");
  });
  it("agenda livre de quem abre à tarde também sai entre 11h e meio-dia", () => {
    const afternoon = { ...work, appts: [], hours: { opens: h(14), closes: h(20) } };
    expect(kinds({ ...afternoon, nowMin: h(10, 55) })).not.toContain("morning");
    expect(kinds({ ...afternoon, nowMin: h(11) })).toContain("morning");
    expect(kinds({ ...afternoon, nowMin: h(12) })).not.toContain("morning");
  });
});

describe("aviso de folga de feriado", () => {
  it("diz o dia, o feriado e quantos já estão marcados", () => {
    const base = { date: "2027-03-19", name: "Dia de São José" };
    const body = "Dia de São José está como folga. Manter assim ou abrir para atendimento?";
    expect(holidayOffText({ ...base, clients: 0 })).toEqual({ title: "Sexta, 19/03, é feriado", body });
    expect(holidayOffText({ ...base, clients: 1 }).body).toBe(`${body} 1 cliente já marcado nesse dia.`);
    expect(holidayOffText({ ...base, clients: 2 }).body).toBe(`${body} 2 clientes já marcados nesse dia.`);
  });
});
