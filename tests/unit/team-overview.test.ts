import { describe, expect, it } from "vitest";
import {
  delta,
  hasTrend,
  hoursLine,
  monthsEndingAt,
  nowLabel,
  nowStatus,
  positions,
  rowMoney,
  shortMonth,
  showMonth,
  teamAverage,
  teamLine,
} from "@/features/team/overview";

/** Regras do resumo da equipe: o "agora" de cada linha, a posição no mês e a média do gráfico. */
const at = (time: string) => new Date(`2026-12-14T${time}:00-03:00`);
const appt = (from: string, to: string, client = "Ana") => ({ startsAt: at(from), endsAt: at(to), client });
const base = { active: true, hasAccess: true, working: true, today: [], now: at("14:00") };
const label = (over: Partial<Parameters<typeof nowStatus>[0]>) => nowLabel(nowStatus({ ...base, ...over }));

describe("nowStatus", () => {
  it("atendendo: a cliente e até que horas (fim não conta como atendendo)", () => {
    expect(nowStatus({ ...base, today: [appt("13:00", "15:00")] })).toEqual({
      kind: "busy",
      client: "Ana",
      until: "15h",
    });
    expect(label({ today: [appt("13:00", "15:30")] })).toBe("Atendendo · Ana até 15h30");
    expect(label({ today: [appt("13:00", "14:00")] })).toBe("1 hoje");
  });

  it("livre com atendimento pela frente: quantos hoje e quando fica livre", () => {
    expect(label({ today: [appt("09:00", "10:00"), appt("16:00", "17:00")] })).toBe("2 hoje · livre às 17h");
  });

  it("livre sem mais nada hoje: só a contagem", () => {
    expect(nowStatus({ ...base, today: [appt("09:00", "10:00")] })).toEqual({ kind: "free", today: 1, freeAt: null });
  });

  it("folga só sem expediente e sem atendimento hoje", () => {
    expect(label({ working: false })).toBe("Folga hoje");
    expect(label({ working: false, today: [appt("09:00", "10:00")] })).toBe("1 hoje");
  });

  it("sem acesso ao app, mas atendendo agora, mostra o atendimento", () => {
    expect(label({ hasAccess: false })).toBe("Ainda sem acesso ao app");
    expect(label({ hasAccess: false, today: [appt("13:00", "15:00")] })).toBe("Atendendo · Ana até 15h");
  });

  it("desativado vence tudo", () => {
    expect(label({ active: false, today: [appt("13:00", "15:00")] })).toBe("Desativado");
  });
});

describe("positions", () => {
  const row = (id: string, done: number, active = true) => ({ id, done, active });

  it("empate divide a posição e a seguinte pula (1, 1, 3)", () => {
    const p = positions([row("a", 5), row("b", 9), row("c", 9)]);
    expect([p.get("b"), p.get("c"), p.get("a")]).toEqual([1, 1, 3]);
  });

  it("inativo e quem não concluiu nada ficam de fora", () => {
    const p = positions([row("a", 9, false), row("b", 3), row("c", 0)]);
    expect([...p]).toEqual([["b", 1]]);
  });

  it("menos de 2 ativos: sem posição", () => {
    expect(positions([row("a", 9), row("b", 8, false)]).size).toBe(0);
  });
});

describe("teamAverage e delta", () => {
  it("média por mês, arredondada", () => {
    expect(
      teamAverage([
        [0, 3, 10],
        [1, 4, 0],
      ]),
    ).toEqual([1, 4, 5]);
    expect(teamAverage([])).toEqual([]);
  });

  it("variação em % inteiro; sem base de comparação é null", () => {
    expect(delta(38, 34)).toBe(12);
    expect(delta(30, 40)).toBe(-25);
    expect(delta(5, 0)).toBeNull();
  });
});

describe("meses do gráfico", () => {
  it("os 6 meses até o atual, virando o ano", () => {
    expect(monthsEndingAt("2027-02", 6)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(["2026-09", "2027-02"].map(shortMonth)).toEqual(["Set", "Fev"]);
  });
});

describe("rowMoney: o valor do mês na linha", () => {
  const month = { receivedCents: 294000, balanceCents: 58800, direction: "pay_professional" as const };

  it("com comissão e saldo: a pagar ou a receber, sem sinal", () => {
    expect(rowMoney({ role: "professional", month }, true)).toEqual({ kind: "pay", cents: 58800 });
    expect(
      rowMoney({ role: null, month: { ...month, balanceCents: -100, direction: "receive_from_professional" } }, true),
    ).toEqual({ kind: "receive", cents: 100 });
  });

  it("dona, saldo zero ou comissão desligada: o recebido", () => {
    const received = { kind: "received", cents: 294000 };
    expect(rowMoney({ role: "owner", month }, true)).toEqual(received);
    expect(rowMoney({ role: "professional", month: { ...month, balanceCents: 0 } }, true)).toEqual(received);
    expect(rowMoney({ role: "professional", month }, false)).toEqual(received);
  });

  it("sem dados do mês (gerente): nada de dinheiro", () => {
    expect(rowMoney({ role: "professional", month: null }, true)).toBeNull();
  });
});

describe("textos curtos da linha da lista", () => {
  it("cabem em uma linha: sem cliente, sem \"às\" e sem \"Ainda\"", () => {
    expect(nowLabel({ kind: "busy", client: "Ana", until: "15h" }, true)).toBe("Atendendo até 15h");
    expect(nowLabel({ kind: "free", today: 7, freeAt: "17h" }, true)).toBe("7 hoje · livre 17h");
    expect(nowLabel({ kind: "invite" }, true)).toBe("Sem acesso ao app");
  });
});

describe("ficha: o que aparece", () => {
  it("sem colocação e sem atendimento na equipe, não há o que comparar", () => {
    expect(teamLine({ position: null, average: 0, activeCount: 2 })).toBeNull();
  });

  it("sem nada hoje, diz por extenso", () => {
    expect(nowLabel({ kind: "free", today: 0, freeAt: null })).toBe("Sem horários hoje");
    expect(nowLabel({ kind: "free", today: 0, freeAt: null }, true)).toBe("Sem horários hoje");
  });
  it("barras só com 2 meses de movimento", () => {
    expect(hasTrend([0, 0, 0, 0, 0, 1])).toBe(false);
    expect(hasTrend([0, 0, 0, 0, 3, 0])).toBe(false);
    expect(hasTrend([0, 0, 0, 0, 3, 1])).toBe(true);
  });
  it("cartão do mês some sem atendimento e sem valor", () => {
    expect(showMonth(0, null)).toBe(false);
    expect(showMonth(0, { kind: "received", cents: 0 })).toBe(false);
    expect(showMonth(0, { kind: "receive", cents: 80000 })).toBe(true);
    expect(showMonth(1, null)).toBe(true);
  });
  it("colocação e média só com 2 ou mais pessoas ativas", () => {
    expect(teamLine({ position: 2, average: 33, activeCount: 3 })).toBe("2º da equipe · média de 33 atendimentos");
    expect(teamLine({ position: null, average: 1, activeCount: 2 })).toBe("Média da equipe: 1 atendimento");
    expect(teamLine({ position: null, average: 5, activeCount: 1 })).toBeNull();
  });
  it("horários: dias e faixa quando é igual todo dia", () => {
    const d = { opens: "09:00", closes: "18:00" };
    expect(hoursLine([null, d, d, d, d, d, null])).toBe("Seg a Sex · 09:00 às 18:00");
    expect(hoursLine([null, d, d, d, d, { ...d, closes: "20:00" }, null])).toBe("Seg a Sex");
    expect(hoursLine(Array(7).fill(null))).toBe("Fechado a semana toda");
  });
});
