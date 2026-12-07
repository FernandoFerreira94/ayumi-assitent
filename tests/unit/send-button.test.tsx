// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SendButton, sentToast, type SendState } from "@/features/messaging/ui/SendButton";

const noop = () => {};

describe("SendButton", () => {
  const cases: [SendState, boolean, string, boolean][] = [
    ["idle", true, "Reenviar", false],
    ["idle", false, "Enviar agora", false],
    ["sending", true, "Enviando…", true],
    ["done", true, "Mensagem enviada", true],
    ["failed", true, "Não foi enviada", true],
  ];
  it.each(cases)("estado %s (sent=%s) mostra %s", (state, sent, text, disabled) => {
    render(<SendButton state={state} sent={sent} disabled={false} onClick={noop} />);
    const b = screen.getByRole("button");
    expect(b.textContent).toContain(text);
    if (disabled) expect(b).toBeDisabled();
    else expect(b).not.toBeDisabled();
  });

  it("enviando marca aria-busy", () => {
    render(<SendButton state="sending" sent disabled={false} onClick={noop} />);
    expect(screen.getByRole("button").getAttribute("aria-busy")).toBe("true");
  });

  it("respeita disabled no estado idle", () => {
    render(<SendButton state="idle" sent disabled onClick={noop} />);
    expect(screen.getByRole("button")).toBeDisabled();
  });
});

describe("sentToast", () => {
  it("devolve os textos de cada caso", () => {
    const f = "Colinas";
    expect(sentToast("booking", false, f, false)).toBe("Mensagem de agendamento enviada para Colinas");
    expect(sentToast("booking", true, f, false)).toBe("Agendamento enviado de novo para Colinas");
    expect(sentToast("confirm", false, f, true)).toBe("Cobrança do sinal enviada para Colinas");
    expect(sentToast("confirm", true, f, true)).toBe("Cobrança do sinal enviada de novo para Colinas");
    expect(sentToast("confirm", false, f, false)).toBe("Pedido de confirmação enviado para Colinas");
    expect(sentToast("confirm", true, f, false)).toBe("Mensagem enviada de novo para Colinas");
  });
});
