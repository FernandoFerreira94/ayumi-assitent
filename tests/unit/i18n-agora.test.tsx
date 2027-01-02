// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// O provedor de verdade: o resto da suíte usa o tradutor em português de tests/setup
vi.unmock("next-intl");
const { useTranslations } = await import("next-intl");
const { BaseMessages } = await import("@/i18n/ClientMessages");
const { agora } = await import("@/i18n/agora");

function Voltar() {
  return <p>{useTranslations("comum")("voltar")}</p>;
}

describe("o que fica fora das partes dinâmicas segue o idioma da página", () => {
  afterEach(() => (document.documentElement.lang = "pt-BR"));

  it("troca os textos quando o <html lang> muda, e o tradutor solto acompanha", async () => {
    document.documentElement.lang = "es";
    render(
      <BaseMessages>
        <Voltar />
      </BaseMessages>,
    );
    await screen.findByText("Volver");
    expect(agora("comum")("voltar")).toBe("Volver");
    document.documentElement.lang = "en";
    await screen.findByText("Back");
    document.documentElement.lang = "pt-BR";
    await waitFor(() => expect(agora("comum")("voltar")).toBe("Voltar"));
  });
});
