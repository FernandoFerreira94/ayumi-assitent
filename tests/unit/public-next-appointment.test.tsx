// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingFlow } from "@/app/s/[slug]/BookingFlow";
import { NextAppointment } from "@/app/s/[slug]/NextAppointment";
import { SalonInfoCard } from "@/app/s/[slug]/SalonInfo";
import type { NextAppointment as Next } from "@/features/public-booking/home";
import type { SalonInfo } from "@/features/public-booking/salon-info";

vi.mock("@/app/s/[slug]/actions", () => ({}));
vi.mock("@/lib/use-media", () => ({ useIsWide: () => false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => cleanup());

const next: Next = {
  date: "2026-12-26",
  time: "08:30",
  service: "Escova modeladora",
  professional: null,
  durationMin: 90,
  priceCents: 9000,
  state: "confirmed",
  asked: null,
  actions: { reschedule: "now", swap: "now", cancel: true },
  depositAtRisk: 2700,
  pix: null,
};
const phone = "+5512999990000";
const address = "Rua das Flores, 120 - Centro, São José dos Campos - SP";

const show = (over: Partial<Next> = {}, contactPhone: string | null = phone, addr: string | null = address) => {
  const onChange = vi.fn();
  const view = render(<NextAppointment next={{ ...next, ...over }} contactPhone={contactPhone} address={addr} busy={false} onChange={onChange} />);
  return { onChange, ...view };
};
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href")!;
const waText = (name: string) => decodeURIComponent(href(name).split("?text=")[1]);

describe("NextAppointment", () => {
  it("confirmado, com telefone e endereço: as quatro ações e o pedido de cancelamento à vista", () => {
    const { onChange } = show();
    screen.getByRole("button", { name: "Remarcar" }).click();
    screen.getByRole("button", { name: "Trocar serviço" }).click();
    screen.getByRole("button", { name: "Pedir cancelamento" }).click();
    expect(onChange.mock.calls).toEqual([["reschedule"], ["swap"], ["cancel"]]);
    expect(href("WhatsApp")).toMatch(/^https:\/\/wa\.me\/5512999990000\?text=/);
    expect(href("Como chegar")).toContain(encodeURIComponent(address));
    for (const name of ["WhatsApp", "Como chegar"]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("target", "_blank");
      expect(screen.getByRole("link", { name })).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(screen.getByText("Sáb, 26/12 · 08:30")).toBeInTheDocument();
    expect(screen.getByText(/Escova modeladora · 90 min/)).toBeInTheDocument();
    // o valor do sinal em risco só aparece na folha de cancelar
    expect(screen.queryByText(/27,00/)).toBeNull();
  });

  it("sem ações, telefone nem endereço: nada de botão, link ou contêiner vazio", () => {
    const { container } = show({ state: "awaiting", actions: { reschedule: null, swap: null, cancel: false } }, null, null);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect([...container.querySelectorAll("div,p")].filter((el) => !el.textContent)).toEqual([]);
  });

  it("o WhatsApp abre com o texto do horário", () => {
    show();
    expect(waText("WhatsApp")).toBe("Oi! É sobre meu horário de sáb, 26/12 às 08:30.");
  });

  it("troca pelo WhatsApp vira link com o pedido pronto", () => {
    show({ actions: { reschedule: "request", swap: "whatsapp", cancel: true } });
    expect(screen.queryByRole("button", { name: "Trocar serviço" })).toBeNull();
    expect(waText("Trocar serviço")).toBe("Oi! Quero trocar o serviço do meu horário de sáb, 26/12 às 08:30.");
  });

  it.each<[Partial<Next>, string]>([
    [{ state: "confirmed" }, "Confirmado"],
    [{ state: "pending" }, "Aguardando confirmação"],
    [{ state: "awaiting" }, "Aguardando o ok do salão"],
    [{ state: "paying" }, "Aguardando pagamento"],
    [{ state: "asked_reschedule", asked: { date: "2026-12-29", time: "10:30" } }, "Você pediu ter, 29/12 às 10:30"],
    [{ state: "asked_reschedule", asked: { date: "2026-12-29", time: null } }, "Você pediu ter, 29/12"],
    [{ state: "asked_reschedule", asked: null }, "Você pediu para remarcar"],
    [{ state: "asked_cancel" }, "Você pediu para cancelar"],
  ])("situação %o: %s", (over, text) => {
    show(over);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

const info: SalonInfo = {
  openToday: true,
  todayText: "Atende hoje até 18:00",
  hours: [{ days: "Seg a sáb", time: "08:00 às 18:00" }],
  area: "Centro, São José dos Campos",
  instagram: "studioanalima",
  noticeHours: 24,
};
const empty: SalonInfo = { openToday: false, todayText: "Hoje não atende", hours: [], area: null, instagram: null, noticeHours: 0 };

describe("SalonInfoCard", () => {
  it("sem endereço mostra só bairro e cidade, sem mapa", () => {
    render(<SalonInfoCard info={info} address={null} />);
    expect(screen.getByText("Centro, São José dos Campos")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Centro/ })).toBeNull();
    expect(screen.getByText("Seg a sáb, 08:00 às 18:00")).toBeInTheDocument();
    expect(href("@studioanalima")).toBe("https://instagram.com/studioanalima");
    expect(screen.getByText("Mudanças até 24 h antes")).toBeInTheDocument();
  });

  it("com endereço mostra a linha completa com o link do mapa", () => {
    render(<SalonInfoCard info={info} address={address} />);
    const link = screen.getByRole("link", { name: address });
    expect(link.getAttribute("href")).toContain(encodeURIComponent(address));
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.queryByText("Centro, São José dos Campos")).toBeNull();
  });

  it("sem nenhum dado não renderiza", () => {
    const { container } = render(<SalonInfoCard info={empty} address={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sem prazo, a linha do prazo some", () => {
    render(<SalonInfoCard info={{ ...info, noticeHours: 0 }} address={null} />);
    expect(screen.queryByText(/Mudanças até/)).toBeNull();
  });
});

describe("página do link", () => {
  const page = (withNext: boolean) =>
    render(
      <BookingFlow
        slug="ana"
        salon="Studio Ana Lima"
        contactPhone={phone}
        windowDays={7}
        waitlistOn={false}
        services={[]}
        info={info}
        home={{ firstName: "Bia", next: withNext ? next : null, address, visits: [], total: 0 }}
        preselect={null}
      />,
    );

  it("com próximo horário: expediente no topo, 'Agendar outro horário' e o salão embaixo", () => {
    page(true);
    expect(screen.getByText("Atende hoje até 18:00")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Agendar outro horário" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sobre o salão" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remarcar" })).toBeInTheDocument();
  });

  it("sem próximo horário: 'Escolha o serviço'", () => {
    page(false);
    expect(screen.getByRole("heading", { name: "Escolha o serviço" })).toBeInTheDocument();
  });
});
