import { describe, expect, it } from "vitest";
import { isPastMove } from "@/features/appointments/reschedule-rules";
import { editNotice } from "@/features/messaging/reschedule-send";

const now = new Date("2030-01-10T12:00:00Z");
const at = (iso: string) => new Date(iso);

describe("isPastMove", () => {
  it("barra atendimento futuro indo para um horário que já passou", () => {
    expect(isPastMove(at("2030-01-10T15:00:00Z"), at("2030-01-10T09:00:00Z"), now)).toBe(true);
  });
  it("libera o Desfazer recente (até 2 min atrás)", () => {
    expect(isPastMove(at("2030-01-10T15:00:00Z"), at("2030-01-10T11:58:30Z"), now)).toBe(false);
  });
  it("libera quem já passou (corrigir o que aconteceu)", () => {
    expect(isPastMove(at("2030-01-10T10:00:00Z"), at("2030-01-10T09:00:00Z"), now)).toBe(false);
  });
  it("libera mover para o futuro", () => {
    expect(isPastMove(at("2030-01-10T15:00:00Z"), at("2030-01-11T09:00:00Z"), now)).toBe(false);
  });
});

describe("editNotice (editar sem aviso perto do horário)", () => {
  const t = { first: true, hours: 24 };
  it("sem aviso e horário novo dentro da janela do 1º aviso: o aviso sai (vale como o 1º)", () => {
    expect(editNotice("skip", at("2030-01-10T15:00:00Z"), t, now)).toBe("now");
  });
  it("sem aviso e horário longe: continua sem aviso", () => {
    expect(editNotice("skip", at("2030-01-13T15:00:00Z"), t, now)).toBe("skip");
  });
  it("1º aviso desligado: continua sem aviso", () => {
    expect(editNotice("skip", at("2030-01-10T15:00:00Z"), { first: false, hours: 24 }, now)).toBe("skip");
  });
  it("a dona escolheu avisar: continua avisando", () => {
    expect(editNotice("now", at("2030-01-13T15:00:00Z"), t, now)).toBe("now");
  });
  it("sem horas configuradas usa o padrão", () => {
    expect(editNotice("skip", at("2030-01-10T15:00:00Z"), { first: true, hours: null }, now)).toBe("now");
  });
});
