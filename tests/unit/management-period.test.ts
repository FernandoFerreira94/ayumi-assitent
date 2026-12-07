import { describe, expect, it } from "vitest";
import { periodParam, periodPhrase, previousPeriod, rangeLabel, resolvePeriod } from "@/features/management/period";
import { dayRange } from "@/lib/dates";

const TODAY = "2026-12-04";

describe("resolvePeriod", () => {
  it("sem ?p= ou ?p=atual: mês corrente, com o mês em minúsculas", () => {
    for (const p of [undefined, "atual", "qualquer"]) {
      const r = resolvePeriod(p, TODAY);
      expect(r.key).toBe("atual");
      expect(r.label).toBe("dezembro");
      expect(r.range).toEqual([dayRange("2026-12-01")[0], dayRange("2027-01-01")[0]]);
    }
  });

  it("anterior: o mês passado, também na virada do ano", () => {
    const r = resolvePeriod("anterior", "2027-01-10");
    expect(r.key).toBe("anterior");
    expect(r.label).toBe("dezembro");
    expect(r.range).toEqual([dayRange("2026-12-01")[0], dayRange("2027-01-01")[0]]);
  });

  it("AAAA-MM-DD_AAAA-MM-DD: do primeiro dia ao último, inclusive", () => {
    const r = resolvePeriod("2026-11-03_2026-11-20", TODAY);
    expect(r.key).toBe("custom");
    expect(r.label).toBe("03/11 a 20/11");
    expect(r.range).toEqual([dayRange("2026-11-03")[0], dayRange("2026-11-20")[1]]);
  });

  it("um dia só vale", () => {
    const r = resolvePeriod("2026-11-03_2026-11-03", TODAY);
    expect(r.key).toBe("custom");
    expect(r.label).toBe("03/11");
  });

  it("intervalo fora do ano corrente: o rótulo leva o ano", () => {
    expect(resolvePeriod("2025-11-03_2025-11-20", TODAY).label).toBe("03/11/2025 a 20/11/2025");
    expect(resolvePeriod("2026-12-20_2027-01-05", TODAY).label).toBe("20/12/2026 a 05/01/2027");
    expect(resolvePeriod("2025-11-03_2025-11-03", TODAY).label).toBe("03/11/2025");
    expect(periodPhrase(resolvePeriod("2025-11-03_2025-11-20", TODAY).label)).toBe("de 03/11/2025 a 20/11/2025");
  });

  it("até 366 dias vale; mais que isso volta para o mês atual", () => {
    // 2026-01-01 a 2027-01-01: 366 dias contando os dois
    expect(resolvePeriod("2026-01-01_2027-01-01", TODAY).key).toBe("custom");
    expect(resolvePeriod("2026-01-01_2027-01-02", TODAY).key).toBe("atual");
    expect(resolvePeriod("2000-01-01_2026-12-31", TODAY).key).toBe("atual");
  });

  it("datas invertidas ou inválidas voltam para o mês atual", () => {
    for (const p of ["2026-11-20_2026-11-03", "2026-13-01_2026-13-05", "2026-11-03", "2026-11-03_", "x_y"]) {
      expect(resolvePeriod(p, TODAY).key).toBe("atual");
    }
  });
});

describe("periodPhrase", () => {
  it("mês com 'em', datas com 'de'", () => {
    expect(periodPhrase("dezembro")).toBe("em dezembro");
    expect(periodPhrase("03/11 a 20/11")).toBe("de 03/11 a 20/11");
    // rótulo de fechamento ("1 a 15 dez") começa com dígito, mas é um período nomeado: "em"
    expect(periodPhrase("1 a 15 dez")).toBe("em 1 a 15 dez");
    expect(periodPhrase("24 nov a 7 dez")).toBe("em 24 nov a 7 dez");
  });
});

describe("previousPeriod", () => {
  it("mês: o mês anterior, com o rótulo dele", () => {
    const prev = previousPeriod(resolvePeriod("atual", TODAY));
    expect(prev.label).toBe("novembro");
    expect(prev.range).toEqual([dayRange("2026-11-01")[0], dayRange("2026-12-01")[0]]);
    expect(previousPeriod(resolvePeriod("anterior", "2027-01-10")).label).toBe("novembro");
  });

  it("datas escolhidas: o mesmo tanto de dias logo antes", () => {
    const prev = previousPeriod(resolvePeriod("2026-11-11_2026-11-20", TODAY));
    expect(prev.label).toBe("o período anterior");
    expect(prev.range).toEqual([dayRange("2026-11-01")[0], dayRange("2026-11-11")[0]]);
  });

  it("janeiro: o mês anterior é dezembro do ano passado", () => {
    const prev = previousPeriod(resolvePeriod("atual", "2027-01-15"));
    expect(prev.label).toBe("dezembro");
    expect(prev.range).toEqual([dayRange("2026-12-01")[0], dayRange("2027-01-01")[0]]);
    // "anterior" em fevereiro carrega janeiro; a comparação volta a dezembro
    const fromFeb = previousPeriod(resolvePeriod("anterior", "2027-02-10"));
    expect(fromFeb.label).toBe("dezembro");
    expect(fromFeb.range).toEqual([dayRange("2026-12-01")[0], dayRange("2027-01-01")[0]]);
  });

  it("datas escolhidas na virada do ano e um dia só: o mesmo tanto de dias logo antes", () => {
    const prev = previousPeriod(resolvePeriod("2026-12-25_2027-01-05", TODAY));
    expect(prev.range).toEqual([dayRange("2026-12-13")[0], dayRange("2026-12-25")[0]]);
    const oneDay = previousPeriod(resolvePeriod("2027-01-01_2027-01-01", TODAY));
    expect(oneDay.range).toEqual([dayRange("2026-12-31")[0], dayRange("2027-01-01")[0]]);
  });
});

describe("periodParam (Exportar repete o período carregado)", () => {
  it("volta ao mesmo ?p= que resolvePeriod leu", () => {
    for (const p of ["atual", "anterior", "2026-11-03_2026-11-20", "2026-11-03_2026-11-03"]) {
      const r = resolvePeriod(p, TODAY);
      const from = r.range[0].toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
      const to = r.range[1].toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
      expect(periodParam(r.key, from, to)).toBe(p);
    }
  });
});

describe("rangeLabel", () => {
  it("no ano corrente sem o ano; fora dele, com o ano nas duas pontas", () => {
    expect(rangeLabel("2026-11-03", "2026-11-20", TODAY)).toBe("03/11 a 20/11");
    expect(rangeLabel("2026-11-03", "2026-11-03", TODAY)).toBe("03/11");
    expect(rangeLabel("2025-12-01", "2026-01-31", "2026-03-01")).toBe("01/12/2025 a 31/01/2026");
  });
});

describe("resolvePeriod com o fechamento da equipe", () => {
  const payroll = { open: { start: "2026-12-16", end: "2026-12-31" }, last: { start: "2026-12-01", end: "2026-12-15" } };

  it("atual = período em aberto e anterior = último fechado, com o rótulo de fechamento", () => {
    const atual = resolvePeriod(undefined, "2026-12-20", payroll);
    expect(atual).toMatchObject({ key: "atual", label: "16 a 31 dez" });
    expect(atual.range).toEqual([dayRange("2026-12-16")[0], dayRange("2026-12-31")[1]]);
    const anterior = resolvePeriod("anterior", "2026-12-20", payroll);
    expect(anterior).toMatchObject({ key: "anterior", label: "1 a 15 dez" });
    expect(anterior.range).toEqual([dayRange("2026-12-01")[0], dayRange("2026-12-15")[1]]);
  });

  it("sem fechamento anterior, 'anterior' segue o mês passado; datas escolhidas não mudam", () => {
    expect(resolvePeriod("anterior", "2026-12-20", { ...payroll, last: null })).toMatchObject({ label: "novembro" });
    expect(resolvePeriod("2026-11-03_2026-11-20", "2026-12-20", payroll)).toMatchObject({ key: "custom" });
    expect(resolvePeriod(undefined, "2026-12-20")).toMatchObject({ label: "dezembro" });
  });
});

describe("previousPeriod com o fechamento da equipe (Meus números da profissional)", () => {
  const T = "2026-12-20";
  const payroll = {
    open: { start: "2026-12-16", end: "2026-12-31" },
    last: { start: "2026-12-01", end: "2026-12-15" },
    beforeLast: { start: "2026-11-16", end: "2026-11-30" },
  };

  it("atual compara com o último fechado; anterior, com o fechamento antes dele", () => {
    const atual = previousPeriod(resolvePeriod("atual", T, payroll), payroll, T);
    expect(atual.label).toBe("1 a 15 dez");
    expect(atual.range).toEqual([dayRange("2026-12-01")[0], dayRange("2026-12-15")[1]]);
    const anterior = previousPeriod(resolvePeriod("anterior", T, payroll), payroll, T);
    expect(anterior.label).toBe("16 a 30 nov");
    expect(anterior.range).toEqual([dayRange("2026-11-16")[0], dayRange("2026-11-30")[1]]);
  });

  it("sem fechamento: atual compara com o mesmo tanto de dias antes; anterior segue o mês (novembro, comparado com outubro)", () => {
    const none = { open: payroll.open, last: null };
    const atual = previousPeriod(resolvePeriod("atual", T, none), none, T);
    expect(atual.label).toBe("o período anterior");
    expect(atual.range).toEqual([dayRange("2026-11-30")[0], dayRange("2026-12-16")[0]]);
    expect(previousPeriod(resolvePeriod("anterior", T, none), none, T).label).toBe("outubro");
  });

  it("só um fechamento: anterior compara com o mesmo tanto de dias antes dele", () => {
    const one = { open: payroll.open, last: payroll.last };
    const anterior = previousPeriod(resolvePeriod("anterior", T, one), one, T);
    expect(anterior.label).toBe("o período anterior");
    expect(anterior.range).toEqual([dayRange("2026-11-16")[0], dayRange("2026-12-01")[0]]);
  });

  it("datas escolhidas e sem fechamento seguem a regra de antes", () => {
    const custom = resolvePeriod("2026-11-11_2026-11-20", T, payroll);
    expect(previousPeriod(custom, payroll, T).label).toBe("o período anterior");
    expect(previousPeriod(resolvePeriod("atual", T), undefined, T).label).toBe("novembro");
  });
});
