import { describe, expect, it } from "vitest";
import { emptyClientsCopy } from "@/features/clients/filters";

/** Clientes sem ninguém: a profissional (recorte "só as dela") recebe o convite para agendar (decisão b da prancha). */
describe("emptyClientsCopy", () => {
  it("dona e gerente: cadastrar a primeira", () => {
    expect(emptyClientsCopy(false)).toEqual({
      title: "Nenhum cliente ainda",
      description: "Cadastre o primeiro cliente para começar a agendar.",
      book: false,
    });
  });
  it("profissional que vê só as dela: convite para agendar", () => {
    expect(emptyClientsCopy(true)).toEqual({
      title: "Nenhum cliente seu ainda",
      description: "Os clientes que você atender ou cadastrar aparecem aqui. Agende o primeiro.",
      book: true,
    });
  });
});
