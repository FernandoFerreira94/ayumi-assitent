import { describe, expect, it } from "vitest";
import { isPastMove } from "@/features/appointments/reschedule-rules";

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
