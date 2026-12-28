import { describe, expect, it } from "vitest";
import { guardReply } from "@/features/agenda-ia/guard";

describe("guarda do texto da IA", () => {
  const prices = new Set([4500]);
  it.each([
    "Prontinho, marquei para sexta às 15h",
    "Seu horário está confirmado.",
    "Já cancelei para você",
    "Veja em https://exemplo.com",
    "Me liga no 11 91234-5678",
    "a".repeat(501),
  ])("recusa %s", (t) => expect(guardReply(t, prices)).toBeNull());

  it("valor só o do catálogo", () => {
    expect(guardReply("Custa R$ 45,00", prices)).toBe("Custa R$ 45,00");
    expect(guardReply("Custa R$ 45,00", new Set())).toBeNull();
    expect(guardReply("Faço por 30 reais", prices)).toBeNull();
  });
  it("dizer qual é o horário já marcado passa", () => {
    expect(guardReply("Seu horário marcado é quinta às 14:00.", prices)).not.toBeNull();
    expect(guardReply("Seu horário foi marcado para quinta.", prices)).toBeNull();
    expect(guardReply("Seu horário marcado foi cancelado.", prices)).toBeNull();
  });
  it("resposta normal passa", () => {
    expect(guardReply("Tenho sexta às 15h ou 16h. Qual fica melhor?", prices)).not.toBeNull();
  });
});
