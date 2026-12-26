import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PackageSalePlan } from "@/features/wallet/package-sale";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [], validDays: 90 } }),
  loadClientPackages: () =>
    Promise.resolve({ ok: true, data: { packages: [], boughtTemplateIds: [], pendingServiceIds: [] } }),
  loadRunningPromotions: () => Promise.resolve({ ok: true, data: [] }),
}));
const extras = vi.hoisted(() => vi.fn());
vi.mock("@/features/appointments/actions", () => ({
  bookingExtras: extras,
  bookingConflict: () => Promise.resolve({ ok: true, data: null }),
  bookingSlots: () => Promise.resolve({ ok: true, data: { slots: [] } }),
}));
vi.mock("@/features/clients/birthday-actions", () => ({
  loadBirthdayGift: () => Promise.resolve({ ok: true, data: null }),
}));
vi.mock("@/features/payments/actions", () => ({ payoutAction: () => Promise.resolve({ kind: "pix" }) }));

import { BookingSteps, type BookingStepsProps } from "@/features/appointments/BookingSteps";
import { bookingNotice } from "@/features/appointments/booking-notice";

Element.prototype.scrollTo ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

/** Relógio da trava de 500 ms na mão do teste. */
let agora = 1000;
const passa = (ms: number) => {
  agora += ms;
};

const message = (over = {}) => ({
  ok: true,
  data: { recentClientIds: [], linkEnabled: false, message: { connected: true, sends: true, packageLine: true, ...over } },
});

beforeEach(() => {
  agora = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => agora);
  extras.mockReset().mockResolvedValue(message());
});

const onSubmit = vi.fn<(fd: FormData) => void>();

function open(over: Partial<BookingStepsProps> = {}) {
  onSubmit.mockReset();
  return render(
    <BookingSteps
      formDomId="f"
      clients={[{ id: "c1", label: "Ana Souza", hint: "(11) 99999-0000" }]}
      services={[
        { id: "escova", label: "Escova", priceCents: 8000, durationMin: 60 },
        { id: "unha", label: "Unha", priceCents: 5000, durationMin: 60 },
      ]}
      date="2099-12-11"
      time="10:00"
      clientId="c1"
      serviceIds={["escova"]}
      depositPct={30}
      working={false}
      fieldErr={null}
      onSubmit={onSubmit}
      {...over}
    />,
  );
}

const bloco = () => screen.getByRole("group", { name: "Mensagem no WhatsApp", hidden: true });
const confirmar = () => screen.getByRole("button", { name: "Confirmar agendamento" });
const toca = () => fireEvent.click(confirmar());

describe("último passo do agendar", () => {
  it("botão 'Confirmar agendamento'; nos outros passos, 'Continuar'", async () => {
    open({ serviceIds: undefined, time: undefined });
    expect(screen.getByRole("button", { name: "Continuar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar agendamento" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Escova/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Quando?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeInTheDocument();
  });

  it("com prévia: bloco 'Ana recebe agora no WhatsApp' e 'Ver mensagem'", async () => {
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp"));
    expect(bloco()).toHaveTextContent("A confirmação do horário.");
    expect(screen.queryByRole("button", { name: /Ver o que/ })).toBeNull();
    fireEvent.click(within(bloco()).getByRole("button", { name: "Ver mensagem" }));
    expect(await screen.findByRole("dialog", { name: "O que Ana recebe" })).toBeInTheDocument();
  });

  it("sinal com link agendado: o bloco diz o dia e a hora do link", async () => {
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora"));
    fireEvent.click(screen.getByRole("button", { name: /^Sinal/, hidden: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Pronto" }));
    await waitFor(() => expect(bloco()).toHaveTextContent(/com o pedido do sinal de R\$\s24,00\./));
    fireEvent.click(screen.getByRole("button", { name: /^Sinal/, hidden: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Escolher dia" }));
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    await waitFor(() =>
      expect(bloco()).toHaveTextContent(/O link do sinal de R\$\s24,00 sai [a-zá]{3}, \d{1,2}\/\d{1,2} às \d{1,2}:\d{2}\./),
    );
    expect(bloco()).not.toHaveTextContent("com o pedido do sinal");
  });

  it("evento de fora: 'Avisar Ana agora' desmarcada no bloco, sem segunda pergunta; notifyClient='0'", async () => {
    open({ fromBlockId: "b1" });
    const caixa = await screen.findByRole("checkbox", { name: "Avisar Ana agora" });
    expect(caixa).not.toBeChecked();
    expect(bloco()).toContainElement(caixa);
    expect(bloco()).toHaveTextContent("Nenhuma mensagem é enviada agora.");
    expect(bloco()).toHaveTextContent("O 1º aviso, que pede a confirmação, sai sozinho no horário de sempre.");
    passa(500);
    toca();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0].get("notifyClient")).toBe("0");
  });

  it("evento de fora com a caixa marcada: avisa e manda notifyClient='1'", async () => {
    open({ fromBlockId: "b1" });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Avisar Ana agora" }));
    expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp");
    passa(500);
    toca();
    expect(onSubmit.mock.calls[0]![0].get("notifyClient")).toBe("1");
  });

  it("fora de evento de fora, o formulário não leva notifyClient", async () => {
    open();
    passa(500);
    toca();
    expect(onSubmit.mock.calls[0]![0].has("notifyClient")).toBe(false);
  });

  it("mensagem desligada em Ajustes: 'Nenhuma mensagem é enviada agora.'", async () => {
    extras.mockResolvedValue(message({ sends: false }));
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Nenhuma mensagem é enviada agora."));
    expect(within(bloco()).queryByRole("button", { name: "Ver mensagem" })).toBeNull();
  });

  it("sem internet ao conferir a mensagem: erro com 'Tentar de novo', sem ficar carregando", async () => {
    extras.mockRejectedValueOnce(new Error("rede"));
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Não deu para conferir o que sai no WhatsApp."));
    fireEvent.click(within(bloco()).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp"));
  });

  it("pausa: linha de aviso, sem PauseConfirm; um toque agenda", () => {
    const dia = { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" };
    open({ time: "12:00", week: Array.from({ length: 7 }, () => dia) });
    expect(screen.getByText(/pega sua pausa \(12:00 às 13:00\)/)).toBeInTheDocument();
    passa(500);
    toca();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("toque em até 500 ms depois de chegar no último passo não agenda", () => {
    open({ time: undefined });
    fireEvent.click(screen.getByRole("button", { name: /Outro horário/ }));
    passa(5000);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    // o segundo toque do duplo toque cai no botão que nasceu no mesmo lugar
    passa(499);
    toca();
    act(() => void fireEvent.submit(document.getElementById("f")!)); // Enter
    expect(onSubmit).not.toHaveBeenCalled();
    expect(confirmar()).toBeEnabled();
    passa(1);
    toca();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe("o que sai no WhatsApp (mesmas regras do servidor)", () => {
  const base = {
    connected: true,
    sends: true,
    future: true,
    fromBlock: false,
    tellNow: false,
    deposit: null,
    linkAt: null,
    plan: null,
  };
  const sinal = { cents: 3000, full: false };
  const plano: PackageSalePlan = {
    templateId: "t",
    mode: "full",
    via: "link",
    method: null,
    priceCents: 15000,
    depositCents: null,
    linkDate: null,
    linkTime: null,
    restDate: null,
    restTime: null,
  };

  it("mensagem desligada, mas com sinal pedido: o pedido sai", () => {
    const n = bookingNotice({ ...base, sends: false, deposit: sinal });
    expect(n.confirmation).toBe(true);
    expect(n.now).toMatch(/pedido do sinal de R\$\s30,00/);
  });

  it("horário que já passou ou WhatsApp desconectado: nada", () => {
    expect(bookingNotice({ ...base, future: false, deposit: sinal }).now).toBeNull();
    expect(bookingNotice({ ...base, connected: false, sends: false, deposit: sinal }).now).toBeNull();
  });

  it("pedido do total fala em pagamento", () => {
    expect(bookingNotice({ ...base, deposit: { cents: 8000, full: true } }).now).toContain("pedido do pagamento");
  });

  it("link do pacote sai mesmo com a mensagem desligada e sem marcar o aviso", () => {
    const n = bookingNotice({ ...base, fromBlock: true, plan: plano });
    expect(n.confirmation).toBe(false);
    expect(n.now).toMatch(/^O link do pacote, de R\$\s150,00\./);
  });

  it("pacote com link agendado e restante agendado: dizem quando", () => {
    const later = bookingNotice({ ...base, plan: { ...plano, mode: "later", linkDate: "2099-12-09", linkTime: "09:00" } });
    expect(later.later.join(" ")).toMatch(/O link do pacote, de R\$\s150,00, sai qua, 9\/12 às 0?9:00\./);
    const split = bookingNotice({
      ...base,
      plan: { ...plano, mode: "split", depositCents: 5000, restDate: "2099-12-09", restTime: "14:00" },
    });
    expect(split.now).toMatch(/O link do pacote, de R\$\s50,00/);
    expect(split.later.join(" ")).toMatch(/O link do restante do pacote, de R\$\s100,00, sai qua, 9\/12 às 14:00\./);
  });
});
