import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PayoutChipView } from "@/features/payments/ui/PayoutChip";

describe("PayoutChipView", () => {
  it("Mercado Pago: só informa, sem atalho", () => {
    const html = renderToStaticMarkup(<PayoutChipView p={{ kind: "mercadopago" }} />);
    expect(html).toContain("Recebe pelo Mercado Pago");
    expect(html).not.toContain("href");
  });
  it("chave Pix mascarada", () => {
    const html = renderToStaticMarkup(<PayoutChipView p={{ kind: "pix", key: "CPF final 4725" }} />);
    expect(html).toContain("Recebe na sua chave Pix · CPF final 4725");
  });
  it("sem nada configurado: aviso com atalho para Pagamentos", () => {
    const html = renderToStaticMarkup(<PayoutChipView p={{ kind: "none" }} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Sem forma de receber");
    expect(html).toContain('href="/pagamentos?aba=configurar"');
    expect(html).toContain("Cadastrar");
  });
  it("Mercado Pago caído: pede para conectar", () => {
    const html = renderToStaticMarkup(<PayoutChipView p={{ kind: "mercadopago_off" }} />);
    expect(html).toContain("Mercado Pago desconectado");
    expect(html).toContain("Conectar");
  });
});
