import { describe, expect, it } from "vitest";
import type { Horario } from "@/features/conferencia/server";
import { efeitosDoStatus, linhasDoHorario, podeAvisar } from "@/features/conferencia/texto";
import type { Outcome } from "@/features/wallet/rules";
import { formatBRL } from "@/lib/dates";

const horario: Horario = {
  id: "a1",
  clientId: "c1",
  clientName: "Ana Souza",
  service: "Escova",
  professionalId: null,
  professional: null,
  // Terça, 14:00 em São Paulo
  startsAt: "2026-12-29T17:00:00.000Z",
  endsAt: "2026-12-29T18:00:00.000Z",
  status: "confirmed",
  priceCents: 9000,
  paidCents: 3000,
  temPacote: false,
  baixaCents: 0,
  awaitingOwner: false,
  hasPhone: true,
  optedOut: false,
  cancelNoticeOn: true,
};
const w = (extra: Partial<Outcome> = {}): Outcome => ({ toCredit: 0, retained: 0, sessionBack: false, late: false, ...extra });
const R30 = formatBRL(3000);

describe("linhas do horário", () => {
  it("cliente, serviço, quando, valor e já pago", () => {
    expect(linhasDoHorario(horario)).toEqual([
      { label: "Cliente", value: "Ana Souza" },
      { label: "Serviço", value: "Escova" },
      { label: "Quando", value: "ter 29/12, 14:00" },
      { label: "Valor", value: formatBRL(9000) },
      { label: "Já pago", value: R30 },
    ]);
  });

  it("profissional só quando vem; sem pagamento não há Já pago", () => {
    expect(linhasDoHorario({ ...horario, professional: "Marina", paidCents: 0 }).map((l) => l.label)).toEqual([
      "Cliente",
      "Serviço",
      "Profissional",
      "Quando",
      "Valor",
    ]);
  });

  it("Confirmar mostra o que falta receber, só quando há", () => {
    expect(linhasDoHorario(horario, "confirmed").at(-1)).toEqual({ label: "Falta receber", value: formatBRL(6000) });
    expect(linhasDoHorario({ ...horario, paidCents: 9000 }, "confirmed").map((l) => l.label)).not.toContain("Falta receber");
    expect(linhasDoHorario(horario, "cancelled").map((l) => l.label)).not.toContain("Falta receber");
  });
});

describe("quem atende", () => {
  it.each(["cancelled", "confirmed", "no_show"] as const)("%s em equipe mostra a linha Profissional", (para) => {
    const equipe = { ...horario, professionalId: "p1", professional: "Marina" };
    expect(linhasDoHorario(equipe, para)).toContainEqual({ label: "Profissional", value: "Marina" });
    expect(linhasDoHorario(horario, para).map((l) => l.label)).not.toContain("Profissional");
  });
});

describe("efeitos", () => {
  const texto = (...a: Parameters<typeof efeitosDoStatus>) => efeitosDoStatus(...a).map((e) => [e.tom, e.texto]);

  it.each([
    ["sem dinheiro", null, "O horário fica livre."],
    ["crédito", w({ toCredit: 3000 }), `O horário fica livre. ${R30} viram crédito para Ana.`],
    ["sinal retido", w({ retained: 3000 }), `O horário fica livre. O sinal de ${R30} fica para o estabelecimento.`],
    [
      "os dois",
      w({ toCredit: 3000, retained: 3000 }),
      `O horário fica livre. ${R30} viram crédito para Ana. O sinal de ${R30} fica para o estabelecimento.`,
    ],
    ["pacote", w({ sessionBack: true }), "O horário fica livre. A sessão volta para o pacote."],
  ])("cancelar: %s", (_nome, wallet, esperado) => {
    expect(texto("cancelled", horario, wallet)).toEqual([["fail", esperado]]);
  });

  it.each([
    ["sem dinheiro", null, "Nenhuma mensagem é enviada."],
    ["crédito", w({ toCredit: 3000 }), `${R30} viram crédito para Ana. Nenhuma mensagem é enviada.`],
    ["sinal retido", w({ retained: 3000 }), `O sinal de ${R30} fica para o estabelecimento. Nenhuma mensagem é enviada.`],
  ])("faltou: %s", (_nome, wallet, esperado) => {
    expect(texto("no_show", horario, wallet)).toEqual([["wait", esperado]]);
  });

  it("faltou com pacote sem devolução: a sessão conta como usada", () => {
    expect(texto("no_show", { ...horario, temPacote: true }, w())).toEqual([
      ["wait", "A sessão do pacote conta como usada. Nenhuma mensagem é enviada."],
    ]);
  });

  it("faltou com pacote devolvido", () => {
    expect(texto("no_show", { ...horario, temPacote: true }, w({ sessionBack: true }))).toEqual([
      ["wait", "A sessão volta para o pacote. Nenhuma mensagem é enviada."],
    ]);
  });

  it.each([
    ["cancelled", "O horário fica livre. ", ""],
    ["no_show", "", " Nenhuma mensagem é enviada."],
  ] as const)("concluído que vira %s: diz que a baixa do concluir é desfeita", (para, antes, depois) => {
    const concluido = { ...horario, status: "done" as const, paidCents: 9000, baixaCents: 6000 };
    expect(efeitosDoStatus(para, concluido, w({ retained: 3000 })).map((e) => e.texto)).toEqual([
      `${antes}O sinal de ${R30} fica para o estabelecimento. O recebimento de ${formatBRL(6000)} lançado ao concluir é desfeito.${depois}`,
    ]);
  });

  it("confirmar", () => {
    expect(texto("confirmed", horario, null)).toEqual([
      ["ok", "O horário fica como confirmado. Nenhuma mensagem é enviada agora."],
    ]);
  });
});

describe("pode avisar", () => {
  const antes = new Date("2026-12-28T12:00:00Z");
  it("precisa de telefone e horário futuro", () => {
    expect(podeAvisar(horario, antes)).toBe(true);
    expect(podeAvisar({ ...horario, hasPhone: false }, antes)).toBe(false);
    expect(podeAvisar(horario, new Date(horario.startsAt))).toBe(false);
  });
});

describe("quem pediu SAIR", () => {
  const fora = { ...horario, optedOut: true };
  const antes = new Date("2026-12-28T12:00:00.000Z");

  it("não dá para avisar, e o cancelar diz que nada é enviado", () => {
    expect(podeAvisar(fora, antes)).toBe(false);
    expect(efeitosDoStatus("cancelled", fora, null)[0]!.texto).toContain(
      "Ana pediu para não receber mensagens. Nada é enviado.",
    );
    expect(efeitosDoStatus("cancelled", horario, null)[0]!.texto).not.toContain("pediu para não receber");
  });
});
