import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/payments/actions", () => ({ payoutAction: vi.fn(() => Promise.resolve(null)) }));

import { PackagePaySheet } from "@/features/appointments/PackagePaySheet";
import {
  defaultPackagePlan,
  packageDiscount,
  packageToast,
  planDetail,
  planStillValid,
  planValue,
} from "@/features/appointments/package-pay";
import type { PackageSalePlan } from "@/features/wallet/package-sale";

window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const TPL = { id: "11111111-1111-4111-8111-111111111111", pricedCents: 15000 };
const onSave = vi.fn();
const onOpenChange = vi.fn();

function sheet(
  over: Partial<{
    canLink: boolean;
    noPhone: boolean;
    value: PackageSalePlan;
    payout: { kind: "mercadopago" } | { kind: "pix"; key: string };
  }> = {},
) {
  const canLink = over.canLink ?? true;
  render(
    <PackagePaySheet
      open
      onOpenChange={onOpenChange}
      totalCents={15000}
      depositPct={30}
      canLink={canLink}
      noPhone={over.noPhone}
      payout={over.payout ?? { kind: "mercadopago" }}
      today="2099-12-01"
      apptDate="2099-12-11"
      value={over.value ?? defaultPackagePlan(TPL, canLink)}
      onSave={onSave}
    />,
  );
}

beforeEach(() => vi.clearAllMocks());

describe("PackagePaySheet", () => {
  it("abre em Tudo agora, com o total e o link como padrão", () => {
    sheet();
    expect(screen.getByRole("button", { name: "Tudo agora" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("R$ 150,00", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mandar link" })).toHaveAttribute("aria-pressed", "true");
  });

  it("mostra por onde recebe (Mercado Pago ou chave Pix)", () => {
    sheet();
    expect(screen.getByText("Recebe pelo Mercado Pago")).toBeInTheDocument();
  });

  it("com chave Pix mostra a chave mascarada", () => {
    sheet({ payout: { kind: "pix", key: "CPF final 1234" } });
    expect(screen.getByText(/Recebe na sua chave Pix · CPF final 1234/)).toBeInTheDocument();
  });

  it("Sinal + restante sugere 30% e mostra o restante", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: "Sinal + restante" }));
    expect(screen.getByLabelText("Valor do sinal")).toHaveValue("45,00");
    expect(screen.getByText("R$ 105,00")).toBeInTheDocument();
    expect(screen.getByText(/sugestão 30%/)).toBeInTheDocument();
  });

  it("sinal igual ao total desabilita o Pronto", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: "Sinal + restante" }));
    fireEvent.change(screen.getByLabelText("Valor do sinal"), { target: { value: "15000" } });
    expect(screen.getByRole("button", { name: "Pronto" })).toBeDisabled();
  });

  it("Pronto no sinal devolve o plano com sinal e restante agendado no dia do atendimento", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: "Sinal + restante" }));
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "split",
        via: "link",
        depositCents: 4500,
        priceCents: 15000,
        restDate: "2099-12-11",
        restTime: "09:00",
      }),
    );
  });

  it("Já recebi pede a forma e grava como pago", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: "Já recebi" }));
    fireEvent.click(screen.getByRole("button", { name: "Dinheiro" }));
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mode: "full", via: "paid", method: "dinheiro" }));
  });

  it("Agendar um dia usa o atalho Dia do atendimento e manda o link nesse dia", () => {
    sheet();
    fireEvent.click(screen.getByRole("button", { name: "Agendar um dia" }));
    expect(screen.getByRole("button", { name: "Dia do atendimento" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "later", via: "link", linkDate: "2099-12-11", linkTime: "09:00" }),
    );
  });

  it("sem Mercado Pago não oferece link nem agendar, e explica", () => {
    sheet({ canLink: false });
    expect(screen.queryByRole("button", { name: "Mandar link" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Agendar um dia/ })).not.toBeInTheDocument();
    expect(screen.getByText("Para mandar link, conecte o Mercado Pago em Pagamentos.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ via: "paid", method: "pix" }));
  });

  it("sem telefone avisa que o cliente não tem WhatsApp", () => {
    sheet({ canLink: false, noPhone: true });
    expect(screen.getByText("O cliente não tem WhatsApp.")).toBeInTheDocument();
  });
});

const n = (s: string | null) => s?.replace(/\u00a0/g, " ");

describe("package-pay", () => {
  it("padrão: link com Mercado Pago, Pix já recebido sem", () => {
    expect(defaultPackagePlan(TPL, true)).toMatchObject({ mode: "full", via: "link", method: null, priceCents: 15000 });
    expect(defaultPackagePlan(TPL, false)).toMatchObject({ mode: "full", via: "paid", method: "pix" });
  });

  it("textos da linha do Conferir", () => {
    const d = defaultPackagePlan(TPL, true);
    expect(n(planValue(d).text)).toBe("Tudo agora · link de R$ 150,00");
    expect(n(planValue({ ...d, via: "paid", method: "pix" }).text)).toBe("Tudo agora · recebido · Pix");
    const split = { ...d, mode: "split" as const, depositCents: 4500, restDate: "2099-12-11", restTime: "09:00" };
    expect(n(planValue(split).text)).toBe("Sinal R$ 45,00 · resta R$ 105,00");
    expect(n(planDetail(split))).toBe("Link do sinal agora · link do restante sex, 11/12 · 9h");
  });

  it("escolha guardada deixa de valer sem link, com outro valor ou com dia passado", () => {
    const base = { templateId: TPL.id, priceCents: 15000, canLink: true, today: "2099-12-01", apptDate: "2099-12-11" };
    const later = {
      ...defaultPackagePlan(TPL, true),
      mode: "later" as const,
      linkDate: "2099-12-05",
      linkTime: "09:00",
    };
    expect(planStillValid(later, base)).toBe(true);
    expect(planStillValid(later, { ...base, canLink: false })).toBe(false);
    expect(planStillValid(later, { ...base, priceCents: 9000 })).toBe(false);
    expect(planStillValid(later, { ...base, today: "2099-12-06" })).toBe(false);
    expect(planStillValid(later, { ...base, apptDate: "2099-12-04" })).toBe(false);
  });
});

describe("packageToast", () => {
  const d = defaultPackagePlan(TPL, true);
  it("sem pacote vendido não avisa", () => expect(packageToast(null, null, "Ana")).toBeNull());
  it("link enviado", () =>
    expect(packageToast(d, "sent", "Ana")?.title).toBe("Agendado. Link do pacote enviado para Ana"));
  it("link agendado diz o dia e a hora", () => {
    const later = { ...d, mode: "later" as const, linkDate: "2099-12-11", linkTime: "09:00" };
    expect(packageToast(later, "scheduled", "Ana")?.title).toBe("Agendado. Link do pacote sai sex, 11/12 às 9:00");
  });
  it("pago na hora", () => {
    expect(packageToast({ ...d, via: "paid", method: "pix" }, null, "Ana")?.title).toBe("Agendado. Pacote pago");
  });
  it("falha do link vira aviso com o caminho do reenvio", () => {
    const t = packageToast(d, "send_failed", "Ana");
    expect(t?.kind).toBe("warning");
    expect(t?.description).toMatch(/ficha do cliente/);
  });
});

describe("packageDiscount", () => {
  it("sem desconto devolve o preço cheio", () => {
    expect(packageDiscount(15000, null)).toEqual({ discountCents: 0, priceCents: 15000, tooBig: false });
  });
  it("em reais abate do preço do pacote", () => {
    expect(packageDiscount(15000, { kind: "brl", value: 2500 })).toEqual({
      discountCents: 2500,
      priceCents: 12500,
      tooBig: false,
    });
  });
  it("em % é sobre o preço do pacote, arredondado ao centavo", () => {
    expect(packageDiscount(15000, { kind: "pct", value: 10 }).priceCents).toBe(13500);
    expect(packageDiscount(9999, { kind: "pct", value: 15 })).toMatchObject({ discountCents: 1500, priceCents: 8499 });
  });
  it("desconto que zera ou passa do pacote é erro e não aplica", () => {
    expect(packageDiscount(15000, { kind: "pct", value: 100 })).toEqual({
      discountCents: 0,
      priceCents: 15000,
      tooBig: true,
    });
    expect(packageDiscount(15000, { kind: "brl", value: 20000 }).tooBig).toBe(true);
  });
  it("desconto inválido não aplica", () => {
    expect(packageDiscount(15000, "invalid")).toEqual({ discountCents: 0, priceCents: 15000, tooBig: false });
  });
});
