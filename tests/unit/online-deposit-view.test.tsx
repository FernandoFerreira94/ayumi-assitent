import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OnlineDepositView } from "@/features/payments/ui/OnlineDepositStatus";
import type { OnlineCharge } from "@/features/payments/charge-actions";

const c = {
  kind: "deposit",
  state: "expired",
  method: null,
  amountCents: 3000,
  link: null,
  paidLabel: null,
  expiresLabel: "04/12 20:28",
} as OnlineCharge;

describe("OnlineDepositView", () => {
  it("sem canSend (horário fechado) não tem botão de novo link", () => {
    const html = renderToStaticMarkup(<OnlineDepositView c={c} pending={false} onResend={() => {}} canSend={false} />);
    expect(html).not.toContain("Mandar novo link");
    expect(html).not.toContain("O horário continua na agenda");
    expect(html).toContain("Sinal vencido");
  });
  it("com canSend tem o botão", () => {
    const html = renderToStaticMarkup(<OnlineDepositView c={c} pending={false} onResend={() => {}} canSend />);
    expect(html).toContain("Mandar novo link");
  });
});
