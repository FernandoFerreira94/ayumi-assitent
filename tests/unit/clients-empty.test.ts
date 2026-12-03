import { describe, expect, it } from "vitest";
import { emptyClientsCopy } from "@/features/clients/filters";

/** Clientes sem ninguém: a profissional (recorte "só as dela") recebe o convite para agendar (decisão b da prancha). */
describe("emptyClientsCopy", () => {
  it("dona e gerente: cadastrar a primeira", () => {
    expect(emptyClientsCopy(false)).toEqual({
      title: "Nenhuma cliente ainda",
      description: "Cadastre a primeira cliente para começar a agendar.",
      book: false,
    });
  });
  it("profissional que vê só as dela: convite para agendar", () => {
    expect(emptyClientsCopy(true)).toEqual({
      title: "Nenhuma cliente sua ainda",
      description: "As clientes que você atender ou cadastrar aparecem aqui. Agende a primeira.",
      book: true,
    });
  });
});
