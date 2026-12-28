import { describe, expect, it } from "vitest";
import { conferenciaDoDesfazer } from "@/features/recent-actions/conferencia-texto";
import type { UndoPreview } from "@/features/recent-actions/preview";

const horario: UndoPreview["before"] = {
  id: "ap1",
  clientId: "c1",
  clientName: "Maria Souza",
  service: "Escova",
  professionalId: null,
  professional: null,
  startsAt: "2099-01-05T12:00:00.000Z",
  endsAt: "2099-01-05T13:00:00.000Z",
  status: "confirmed",
  priceCents: 8000,
  paidCents: 0,
  temPacote: false,
  baixaCents: 0,
  awaitingOwner: false,
  hasPhone: true,
  optedOut: false,
  cancelNoticeOn: true,
};

const resumo = (over: Partial<UndoPreview> = {}, after: Partial<UndoPreview["before"]> = {}): UndoPreview => ({
  before: horario,
  after: { ...horario, ...after },
  kind: "status",
  wallet: null,
  asks: false,
  selo: "s",
  ...over,
});

const textos = (r: UndoPreview, marcada = false) =>
  conferenciaDoDesfazer(r)
    .efeitos(marcada)
    .map((e) => e.texto)
    .join(" | ");

describe("resumo do Desfazer e Refazer", () => {
  it("refazer um cancelamento diz para onde vai o dinheiro e mostra antes e depois", () => {
    const r = resumo(
      { kind: "cancel", wallet: { toCredit: 3000, retained: 1000, sessionBack: false, late: true } },
      { status: "cancelled" },
    );
    expect(textos(r)).toContain("O horário é cancelado e fica livre.");
    expect(textos(r)).toContain("viram crédito para Maria");
    expect(textos(r)).toContain("fica para o estabelecimento");
    const situacao = conferenciaDoDesfazer(r).linhas.find((l) => l.label === "Situação");
    expect(situacao).toEqual({ label: "Situação", value: "Cancelado", antes: "Confirmado" });
  });

  it("trazer de volta um cancelado", () => {
    const r = resumo({ before: { ...horario, status: "cancelled" } });
    expect(textos(r)).toContain("O horário volta para a agenda.");
  });

  it("mudança de horário: antes e depois e o horário atual fica livre", () => {
    const r = resumo({ kind: "move" }, { startsAt: "2099-01-05T15:00:00.000Z" });
    expect(textos(r)).toContain("volta para onde estava");
    expect(conferenciaDoDesfazer(r).linhas.find((l) => l.label === "Quando")?.antes).toBeTruthy();
  });

  it("pagamento anulado e refeito não mandam mensagem", () => {
    const anula = resumo({ kind: "payment", before: { ...horario, paidCents: 5000 } });
    expect(textos(anula)).toContain("deixam de constar como recebidos");
    expect(textos(anula)).toContain("Nenhuma mensagem é enviada agora.");
    expect(textos(resumo({ kind: "redo_payment" }, { paidCents: 5000 }))).toContain("voltam a constar");
  });

  it("sair de concluído desfaz o recebimento lançado", () => {
    const r = resumo({ before: { ...horario, status: "done", baixaCents: 8000 } });
    expect(textos(r)).toContain("lançado ao concluir é desfeito");
  });

  it("aviso: caixa desmarcada não manda; marcada diz o que sai; desligado em Ajustes não sai", () => {
    const r = resumo({ kind: "cancel", asks: true }, { status: "cancelled" });
    expect(conferenciaDoDesfazer(r).caixa).toBe("Avisar Maria no WhatsApp");
    expect(textos(r)).toContain("nenhuma nova é enviada");
    expect(textos(r, true)).toContain("recebe o aviso de cancelamento");
    const off = resumo({ kind: "cancel", asks: true, before: { ...horario, cancelNoticeOn: false } });
    expect(textos(off, true)).toContain("desligado em Ajustes");
    expect(textos(resumo({ kind: "move", asks: true }), true)).toContain("aviso do horário");
    expect(textos(resumo({ kind: "status", asks: true }), true)).toContain("mensagem de agendamento");
  });

  it("quem pediu SAIR não recebe a oferta", () => {
    const r = resumo({ asks: true, before: { ...horario, optedOut: true } });
    expect(conferenciaDoDesfazer(r).caixa).toBeUndefined();
    expect(textos(r)).toContain("pediu para não receber mensagens");
  });
});
