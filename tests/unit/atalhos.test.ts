import { describe, expect, it } from "vitest";
import {
  falaAgenda,
  falaLivres,
  falaPendentes,
  falaProxima,
  falaResumo,
  falaResumoSalao,
  livresDoDia,
  numberWords,
  parseDia,
  spokenHour,
  spokenTime,
  type AtalhoRow,
} from "@/features/atalhos/core";
import { createLimiter } from "@/features/atalhos/rate";
import { bearerToken, hashApiToken, isApiTokenShape, newApiToken, tokenLast4 } from "@/features/atalhos/token";

const at = (d: string, h: string) => new Date(`2026-11-${d}T${h}:00-03:00`);
const row = (
  d: string,
  s: string,
  e: string,
  status: AtalhoRow["status"],
  clientName = "Ana Souza",
  priceCents = 10000,
): AtalhoRow => ({
  startsAt: at(d, s),
  endsAt: at(d, e),
  status,
  clientName,
  serviceName: "Design de sobrancelha",
  priceCents,
});

describe("chave", () => {
  it("tem prefixo bub_, 47 caracteres e hash estável", () => {
    const t = newApiToken();
    expect(t.startsWith("bub_")).toBe(true);
    expect(isApiTokenShape(t)).toBe(true);
    expect(hashApiToken(t)).toHaveLength(64);
    expect(hashApiToken(t)).toBe(hashApiToken(t));
    expect(tokenLast4(t)).toBe(t.slice(-4));
    expect(newApiToken()).not.toBe(t);
  });
  it("lê só Bearer com chave no formato", () => {
    const t = newApiToken();
    expect(bearerToken(`Bearer ${t}`)).toBe(t);
    expect(bearerToken(`bearer ${t}`)).toBe(t);
    expect(bearerToken(t)).toBeNull();
    expect(bearerToken("Bearer bub_curta")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("parseDia", () => {
  it("aceita hoje, amanha e vazio; recusa o resto", () => {
    expect(parseDia(null)).toBe("hoje");
    expect(parseDia("amanha")).toBe("amanha");
    expect(parseDia("amanhã")).toBe("amanha");
    expect(parseDia("ontem")).toBeNull();
  });
});

describe("frases da Siri", () => {
  it("hora curta nos dados e hora falada na frase", () => {
    expect(spokenTime(at("18", "09:00"))).toBe("9h");
    expect(spokenTime(at("18", "10:30"))).toBe("10h30");
    expect(spokenHour(at("18", "09:00"))).toBe("às nove");
    expect(spokenHour(at("18", "14:30"))).toBe("às duas e meia da tarde");
    expect(spokenHour(at("18", "13:15"))).toBe("à uma e quinze da tarde");
    expect(spokenHour(at("18", "12:00"))).toBe("ao meio-dia");
    expect(spokenHour(at("18", "19:45"))).toBe("às sete e quarenta e cinco da noite");
    expect(numberWords(2, true)).toBe("duas");
    expect(numberWords(41)).toBe("quarenta e um");
  });

  it("dia vazio", () => {
    expect(falaAgenda("hoje", [], at("18", "08:00"))).toBe("Sua agenda de hoje está livre, nenhum cliente marcado.");
    expect(falaAgenda("amanha", [])).toBe("Sua agenda de amanhã está livre, nenhum cliente marcado.");
  });

  it("agenda de hoje em fala corrida, só o que falta, primeiro nome e quem não confirmou", () => {
    const rows = [
      row("18", "08:00", "09:00", "done", "Carla Dias"),
      row("18", "10:30", "11:30", "confirmed", "Bia Lima"),
      row("18", "14:00", "15:00", "pending_confirmation", "Ana Souza"),
    ];
    const f = falaAgenda("hoje", rows, at("18", "10:00"));
    expect(f).toBe(
      "Hoje você tem três clientes e ainda faltam dois. Agora vem Bia às dez e meia, design de sobrancelha, depois Ana às duas da tarde, design de sobrancelha. Só Ana ainda não confirmou.",
    );
    expect(f).not.toContain("Souza");
    expect(f).not.toMatch(/\d/);
  });

  it("amanhã com uma cliente", () => {
    expect(falaAgenda("amanha", [row("19", "09:00", "10:00", "confirmed")])).toBe(
      "Amanhã você tem um cliente. Primeiro Ana às nove, design de sobrancelha.",
    );
  });

  it("todos já passaram", () => {
    expect(falaAgenda("hoje", [row("18", "08:00", "09:00", "done")], at("18", "12:00"))).toBe(
      "Hoje você teve um cliente e já acabou tudo. Bom descanso!",
    );
  });

  it("próxima cliente hoje, com quanto falta", () => {
    expect(falaProxima([row("18", "10:30", "11:30", "pending_confirmation", "Bia Lima")], at("18", "09:50"))).toBe(
      "Seu próximo cliente é Bia, daqui a quarenta minutos, às dez e meia, para design de sobrancelha. Ainda não confirmou.",
    );
  });

  it("próxima em atendimento agora e em outro dia", () => {
    expect(falaProxima([row("18", "10:00", "11:00", "confirmed")], at("18", "10:20"))).toBe(
      "Agora você está com Ana, design de sobrancelha, e termina lá pelas onze.",
    );
    expect(falaProxima([row("19", "09:00", "10:00", "confirmed")], at("18", "20:00"))).toBe(
      "Seu próximo cliente é Ana, amanhã às nove, para design de sobrancelha.",
    );
    expect(falaProxima([], at("18", "20:00"))).toContain("próximos sete dias");
  });

  it("resumo com previsto, recebido e pendentes; falta não conta", () => {
    const rows = [
      row("18", "08:00", "09:00", "done", "A", 5000),
      row("18", "10:00", "11:00", "pending_confirmation", "Bia", 8050),
      row("18", "12:00", "13:00", "no_show", "C", 9000),
    ];
    expect(falaResumo("hoje", rows)).toBe(
      "Hoje você tem dois clientes, com R$ 130,50 previstos e R$ 50 já recebidos. Só Bia ainda não confirmou.",
    );
    expect(falaResumo("amanha", [row("19", "08:00", "09:00", "confirmed", "A", 5000)])).toBe(
      "Amanhã você tem um cliente, com R$ 50 previstos.",
    );
  });

  it("resumo sem valores: só a quantidade e quem não confirmou", () => {
    const rows = [
      row("18", "08:00", "09:00", "done", "A", 5000),
      row("18", "10:00", "11:00", "pending_confirmation", "Bia", 8050),
    ];
    expect(falaResumo("hoje", rows, false)).toBe("Hoje você tem dois clientes. Só Bia ainda não confirmou.");
  });

  it("resumo do salão: o dinheiro de quem aluga não soma; só com aluguel no dia, não fala valor", () => {
    const dela = { ...row("18", "08:00", "09:00", "confirmed", "A", 5000), rentBond: true };
    const daDona = { ...row("18", "10:00", "11:00", "confirmed", "B", 8000), rentBond: false };
    expect(falaResumoSalao("hoje", [dela, daDona], true)).toBe("Hoje você tem dois clientes, com R$ 80 previstos.");
    expect(falaResumoSalao("hoje", [dela], true)).toBe("Hoje você tem um cliente.");
    expect(falaResumoSalao("hoje", [dela, { ...daDona, status: "no_show" }], true)).toBe("Hoje você tem um cliente.");
  });
});

describe("horários livres e confirmações da Siri", () => {
  const D = "2026-12-28";
  const at = (h: string) => new Date(`${D}T${h}:00-03:00`);
  const day = { opens: "09:00", closes: "18:00" };
  const pend = (clientName: string, startsAt = at("15:00"), endsAt = at("16:00")): AtalhoRow => ({
    startsAt,
    endsAt,
    status: "pending_confirmation",
    clientName,
    serviceName: "Corte",
    priceCents: 1000,
  });

  it("livres do expediente, a partir de agora quando é hoje", () => {
    expect(livresDoDia(D, day, [], at("08:00"))).toEqual([{ start: 540, end: 1080 }]);
    expect(livresDoDia(D, day, [], at("14:07"))).toEqual([{ start: 855, end: 1080 }]); // sobe para 14h15
    expect(livresDoDia(D, day, [], at("17:50"))).toEqual([]);
  });

  it("bloqueio que começa ontem ou termina amanhã é cortado no dia", () => {
    const antes = { startsAt: new Date("2026-12-27T20:00:00-03:00"), endsAt: at("11:00") };
    expect(livresDoDia(D, day, [antes], at("08:00"))).toEqual([{ start: 660, end: 1080 }]);
    const depois = { startsAt: at("16:00"), endsAt: new Date("2026-12-29T10:00:00-03:00") };
    expect(livresDoDia(D, day, [depois], at("08:00"))).toEqual([{ start: 540, end: 960 }]);
  });

  it("a pausa do expediente não é horário livre", () => {
    const comPausa = { ...day, breakStart: "12:00", breakEnd: "13:00" };
    expect(livresDoDia(D, comPausa, [], at("08:00"))).toEqual([
      { start: 540, end: 720 },
      { start: 780, end: 1080 },
    ]);
  });

  it("fala os espaços livres", () => {
    const gaps = [
      { start: 540, end: 660 },
      { start: 840, end: 960 },
    ];
    expect(falaLivres("hoje", D, day, gaps)).toBe(
      "Hoje você tem livre das nove às onze e das duas da tarde às quatro da tarde.",
    );
    expect(falaLivres("hoje", D, day, [{ start: 720, end: 780 }])).toBe(
      "Hoje você tem livre do meio-dia à uma da tarde.",
    );
    expect(falaLivres("hoje", D, day, [])).toBe("Hoje você não tem mais horário livre.");
    expect(falaLivres("amanha", D, day, [])).toBe("Amanhã você não tem horário livre.");
    expect(falaLivres("amanha", D, null, [])).toBe("Amanhã você não tem expediente.");
  });

  it("cita no máximo quatro espaços", () => {
    const gaps = [540, 660, 780, 900, 1020].map((start) => ({ start, end: start + 60 }));
    expect(falaLivres("amanha", D, day, gaps)).toBe(
      "Amanhã você tem livre das nove às dez, das onze ao meio-dia, da uma da tarde às duas da tarde, das três da tarde às quatro da tarde e mais um.",
    );
  });

  it("quem falta confirmar hoje e amanhã", () => {
    const now = at("08:00");
    expect(falaPendentes([pend("Ana Souza"), pend("Bia")], [pend("Caio")], now)).toBe(
      "Hoje, Ana e Bia ainda não confirmaram. Amanhã, Caio ainda não confirmou.",
    );
    expect(falaPendentes([], [], now)).toBe("Não falta ninguém confirmar hoje nem amanhã.");
  });

  it("ignora o que já terminou hoje e, acima de três, fala só a quantidade", () => {
    const past = pend("Zeca", at("08:00"), at("09:00"));
    const many = ["A", "B", "C", "D"].map((n) => pend(n));
    expect(falaPendentes([past], [], at("10:00"))).toBe("Não falta ninguém confirmar hoje nem amanhã.");
    expect(falaPendentes([past, ...many], [], at("10:00"))).toBe("Hoje, quatro clientes ainda não confirmaram.");
  });
});

describe("limite", () => {
  it("bloqueia acima do máximo e libera na janela seguinte", () => {
    const allow = createLimiter(2, 1000);
    expect(allow("k", 0)).toBe(true);
    expect(allow("k", 10)).toBe(true);
    expect(allow("k", 20)).toBe(false);
    expect(allow("outra", 20)).toBe(true);
    expect(allow("k", 1001)).toBe(true);
  });
});

describe("pareamento da Siri (Adicionar à Siri)", () => {
  it("código bubpar_ com formato próprio, que não vale como chave", async () => {
    const { newPairingCode, isPairingCodeShape } = await import("@/features/atalhos/token");
    const c = newPairingCode();
    expect(isPairingCodeShape(c)).toBe(true);
    expect(isApiTokenShape(c)).toBe(false);
    expect(bearerToken(`Bearer ${c}`)).toBeNull();
    expect(isPairingCodeShape(newApiToken())).toBe(false);
  });

  it("só aceita link de Atalho do iCloud", async () => {
    const { isShortcutLink } = await import("@/features/atalhos/tokens-shared");
    expect(isShortcutLink("https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef")).toBe(true);
    for (const v of [
      undefined,
      "",
      "http://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef",
      "https://evil.com/shortcuts/0123456789abcdef0123456789abcdef",
      "https://www.icloud.com/shortcuts/abc?x=1",
    ])
      expect(isShortcutLink(v)).toBe(false);
  });
});
