import { describe, expect, it } from "vitest";
import { keptMessage, looseNote, looseRequestTitle } from "@/features/loose-requests/text";

describe("looseRequestTitle", () => {
  it("usa o primeiro nome e o pedido", () => {
    expect(looseRequestTitle("Bia Souza", "reschedule")).toBe("Bia quer remarcar");
    expect(looseRequestTitle("Bia Souza", "cancel")).toBe("Bia quer cancelar");
  });
});

describe("texto do alerta conforme o lembrete", () => {
  it("lembrete por sair", () => {
    expect(looseNote(false)).toBe("O aviso de confirmação não sai enquanto você não resolver.");
    expect(keptMessage(false)).toBe("O aviso de confirmação sai normalmente.");
  });
  it("lembrete já enviado", () => {
    expect(looseNote(true)).toBe("O aviso de confirmação deste horário já foi enviado.");
    expect(keptMessage(true)).toBe("O horário volta a aguardar confirmação.");
  });
});
