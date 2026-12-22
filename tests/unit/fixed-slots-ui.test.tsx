import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
const template = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Corte mensal",
  status: "running",
  serviceIds: ["corte"],
  services: [{ id: "corte", name: "Corte", priceCents: 4000 }],
  pricedCents: 14000,
  sessionsTotal: 4,
  saveCents: 2000,
  soldClients: 0,
  maxClients: null,
  startsOn: null,
  endsOn: null,
};
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [template], validDays: 90 } }),
  sellPackageAction: () =>
    Promise.resolve({ ok: true, data: { sessions: 4, expiresOn: "13/03", clientPackageId: "pkg1", link: null } }),
  packageLinkShortcutsAction: vi.fn(),
  resendPackageLinkAction: vi.fn(),
  createPackageTemplateAction: vi.fn(),
  updatePackageTemplateAction: vi.fn(),
}));
vi.mock("@/features/payments/actions", () => ({ payoutAction: () => Promise.resolve({ kind: "mercadopago" }) }));

type Dates = { dates: { date: string; time: string }[] };
const fixed = vi.hoisted(() => ({
  create: vi.fn(),
  bookAll: vi.fn(),
  freeTimes: vi.fn(),
  slot: null as unknown,
}));
vi.mock("@/features/fixed-slots/actions", () => ({
  loadClientFixedSlot: () => Promise.resolve({ ok: true, data: fixed.slot }),
  // A 2ª data está ocupada às 18:00; nos outros horários está livre
  previewFixedAction: ({ dates }: Dates) =>
    Promise.resolve({
      ok: true,
      data: dates.map((d, i) =>
        i === 1 && d.time === "18:00"
          ? { ...d, check: "busy", suggestions: ["17:00", "18:30"] }
          : { ...d, check: "free", suggestions: [] },
      ),
    }),
  freeTimesAction: (input: { dates: string[] }) => fixed.freeTimes(input),
  createFixedSlotAction: fixed.create,
  bookAllAction: fixed.bookAll,
}));
// Domingo fechado; nos outros dias, quatro horários livres
const freeTimes = ({ dates }: { dates: string[] }) =>
  Promise.resolve({
    ok: true,
    data: dates.map((date) => ({
      date,
      times: new Date(`${date}T12:00:00Z`).getUTCDay() === 0 ? [] : ["09:00", "17:00", "18:00", "18:30"],
    })),
  });

import { SellPackageSheet } from "@/features/wallet/PackageSheets";

Element.prototype.scrollTo ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

// O formulário abre no dia da semana de hoje e o domingo é fechado no mock: sem fixar a data, o teste
// mudava de resultado conforme o dia em que rodava (quebrou num domingo). Só o Date é fixado (segunda).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 21, 12, 0, 0) });
  fixed.slot = null;
  fixed.create.mockReset();
  fixed.bookAll.mockReset();
  fixed.freeTimes.mockReset();
  fixed.freeTimes.mockImplementation(freeTimes);
  fixed.create.mockResolvedValue({
    ok: true,
    data: { id: "s1", created: ["2031-12-19", "2031-12-26"], missed: [], message: "sent" },
  });
  fixed.bookAll.mockResolvedValue({ ok: true, data: { ids: ["a"], message: "skipped" } });
});

afterEach(() => {
  vi.useRealTimers();
});

async function sell() {
  render(<SellPackageSheet clientId="c1" clientName="João Silva" nested={false} onSold={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Vender pacote" }));
  fireEvent.click(await screen.findByRole("button", { name: "Vender" }));
}

async function go(option: RegExp) {
  await sell();
  await screen.findByText("Como ficam as sessões?");
  fireEvent.click(screen.getByRole("radio", { name: option }));
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  fireEvent.click(screen.getByRole("button", { name: "sexta" }));
  await pickTime("18:00");
}

async function pickTime(time: string) {
  const grid = await screen.findByRole("group", { name: "Horário" });
  fireEvent.click(within(grid).getByRole("button", { name: time }));
}

describe("Como ficam as sessões?", () => {
  it("oferece as três opções e Agendar depois fecha como hoje", async () => {
    await sell();
    await screen.findByText("Como ficam as sessões?");
    expect(screen.getByText(/João · Corte mensal · 4 sessões/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Agendar todas agora/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Horário fixo/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Agendar depois/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => expect(screen.queryByText("Como ficam as sessões?")).not.toBeInTheDocument());
  });

  it("horário fixo: botão com o ritmo, 3 próximas e a confirmação com a mensagem", async () => {
    await go(/Horário fixo/);
    const button = screen.getByRole("button", { name: "Fixar toda sexta, 18:00" });
    const next = await screen.findByRole("list", { name: "Próximas" });
    expect(within(next).getAllByRole("listitem")).toHaveLength(3);
    expect(within(next).getByText("Ocupado")).toBeInTheDocument();
    fireEvent.click(button);
    expect(await screen.findByText("Horário fixo criado")).toBeInTheDocument();
    expect(fixed.create).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: "c1",
        clientPackageId: "pkg1",
        serviceIds: ["corte"],
        rule: expect.objectContaining({ weekday: 5, time: "18:00", everyWeeks: 1 }),
      }),
    );
    expect(screen.getByText(/toda sexta, 18:00 · 2 já na agenda/)).toBeInTheDocument();
    expect(screen.getByText(/Oi, João! Seu horário fixo ficou toda sexta, 18:00 \(Corte\)/)).toBeInTheDocument();
  });

  it("agendar todas: Marcar as 4, Trocar mostra as sugestões e usa a escolhida", async () => {
    await go(/Agendar todas agora/);
    const mark = screen.getByRole("button", { name: "Marcar as 4" });
    fireEvent.click(await screen.findByRole("button", { name: "Trocar" }));
    expect(mark).toBeDisabled();
    const others = screen.getByRole("group", { name: "Outros horários" });
    expect(within(others).getByRole("button", { name: "17:00" })).toBeInTheDocument();
    fireEvent.click(within(others).getByRole("button", { name: "18:30" }));
    await waitFor(() => expect(mark).toBeEnabled());
    fireEvent.click(mark);
    expect(await screen.findByText("Sessões marcadas")).toBeInTheDocument();
    const { items } = fixed.bookAll.mock.calls[0]![0] as { items: { time: string }[] };
    expect(items.map((i) => i.time)).toEqual(["18:00", "18:30", "18:00", "18:00"]);
  });

  it("renovação de quem já tem horário fixo não pergunta de novo", async () => {
    fixed.slot = { id: "s1", clientPackageId: "pkg1" };
    await sell();
    // No jsdom a animação do vaul não termina: a folha fechada continua no DOM, com data-state="closed"
    await waitFor(() => expect(document.querySelector("[data-vaul-drawer]")).toHaveAttribute("data-state", "closed"));
    expect(screen.queryByText("Como ficam as sessões?")).not.toBeInTheDocument();
  });
  it("horário: só os livres, e o dia sem horário avisa e não deixa fixar", async () => {
    await go(/Horário fixo/);
    const grid = screen.getByRole("group", { name: "Horário" });
    expect(within(grid).getAllByRole("button").map((b) => b.textContent)).toEqual(["09:00", "17:00", "18:00", "18:30"]);
    fireEvent.click(screen.getByRole("button", { name: "domingo" }));
    expect(await screen.findByText("Sem horário livre nesse dia.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Fixar/ })).toBeDisabled();
  });

  it("trocar o dia sem o horário escolhido seleciona o primeiro livre", async () => {
    await go(/Horário fixo/);
    fixed.freeTimes.mockImplementation(({ dates }: { dates: string[] }) =>
      Promise.resolve({ ok: true, data: dates.map((date) => ({ date, times: ["10:00"] })) }),
    );
    fireEvent.click(screen.getByRole("button", { name: "segunda" }));
    expect(await screen.findByRole("button", { name: "Fixar toda segunda, 10:00" })).toBeEnabled();
  });

  it("falha ao buscar os horários mostra Tentar de novo", async () => {
    fixed.freeTimes.mockRejectedValueOnce(new Error("rede"));
    await sell();
    await screen.findByText("Como ficam as sessões?");
    fireEvent.click(screen.getByRole("radio", { name: /Horário fixo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("group", { name: "Horário" })).toBeInTheDocument();
  });
  it("cada data mostra dia e horário com ícones", async () => {
    await go(/Horário fixo/);
    const next = await screen.findByRole("list", { name: "Próximas" });
    const first = within(next).getAllByRole("listitem")[0]!;
    expect(within(first).getByText("18:00")).toBeInTheDocument();
    expect(first.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  });
});
