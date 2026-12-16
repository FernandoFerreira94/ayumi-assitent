import { describe, expect, it } from "vitest";
import type { MessageKey } from "@/features/reminders/core";
import { insertToken, varsFor } from "@/features/reminders/template-insert";
import { TEMPLATE_MAX } from "@/features/reminders/text";

const labels = (k: MessageKey) => varsFor(k).map((v) => v.label);

describe("dados do texto", () => {
  it("dados na ordem da prancha", () => {
    expect(labels("first")).toEqual(["Nome", "Serviço", "Dia", "Hora", "Valor", "Local", "Endereço", "Mapa", "Profissional"]);
    expect(labels("deposit").slice(3, 6)).toEqual(["Hora", "Sinal", "Valor"]);
    expect(labels("replies")).toEqual(["Nome", "Dia", "Hora", "Local"]);
    expect(varsFor("first").find((v) => v.label === "Local")?.token).toBe("{estabelecimento}");
  });

  it("insere no cursor e troca a seleção", () => {
    expect(insertToken("Oi !", 3, 3, "{nome}")).toEqual({ text: "Oi {nome}!", caret: 9 });
    expect(insertToken("Oi Maria!", 3, 8, "{nome}")).toEqual({ text: "Oi {nome}!", caret: 9 });
  });

  it("não passa do limite", () => {
    expect(insertToken("a".repeat(TEMPLATE_MAX - 2), 0, 0, "{nome}")).toBeNull();
  });
});
