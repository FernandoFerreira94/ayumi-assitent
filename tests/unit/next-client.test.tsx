// tests/unit/next-client.test.tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// As folhas (conversa, remarcar) chamam server actions: aqui só importa a ficha da cliente
vi.mock("@/features/messaging/ChatSheet", () => ({
  CHAT_BUTTON: "",
  ChatGlyph: () => null,
  ChatSheet: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
}));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({
  EditAppointmentSheet: () => <button type="button">Remarcar</button>,
}));

import { NextClient } from "@/features/dashboard/NextClient";
import type { NextInfo } from "@/features/dashboard/next";

const next = (spentCents: number | null) =>
  ({
    appointmentId: "a",
    clientId: "c",
    clientName: "Ana Costa",
    phone: "+5511999990000",
    serviceId: "s",
    serviceName: "Escova",
    serviceColor: "rosa",
    startsAt: new Date("2030-12-04T11:00:00-03:00"),
    endsAt: new Date("2030-12-04T12:00:00-03:00"),
    priceCents: 8000,
    status: "confirmed",
    current: false,
    visits: 2,
    noShows: 0,
    lastVisit: null,
    clientNotes: null,
    appointmentNotes: null,
    after: null,
    spentCents,
  }) as unknown as NextInfo;

/** "Já gastou" é dinheiro do salão: só aparece quando o servidor mandou o valor (dona); gerente recebe null. */
describe("NextClient e o Já gastou", () => {
  it("sem valor (gerente) não mostra o Já gastou", () => {
    render(<NextClient next={next(null)} isToday={false} />);
    expect(screen.getByText("Ana Costa")).toBeInTheDocument();
    expect(screen.queryByText("Já gastou")).toBeNull();
  });

  it("com valor, mesmo zero (dona), mostra o Já gastou", () => {
    render(<NextClient next={next(0)} isToday={false} />);
    expect(screen.getByText("Já gastou")).toBeInTheDocument();
  });
});
