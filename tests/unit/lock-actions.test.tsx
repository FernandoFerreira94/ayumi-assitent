import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  confirmIdentity: vi.fn(),
  updateStatus: vi.fn(),
  conferirHorario: vi.fn(),
  deleteClient: vi.fn(),
  setServiceActive: vi.fn(),
  reservedInfo: vi.fn(),
  setRecurringStatus: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  undoable: vi.fn(),
}));

vi.mock("@/features/native/lock", () => ({ confirmIdentity: m.confirmIdentity, resetLock: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: m.error, success: m.success, undoable: m.undoable } }));
vi.mock("@/features/appointments/actions", () => ({ updateStatus: m.updateStatus, reservedInfo: m.reservedInfo }));
vi.mock("@/features/conferencia/actions", () => ({ conferirHorario: m.conferirHorario }));
// A espera de 500 ms da conferência tem teste próprio (conferencia.test.tsx)
vi.mock("@/lib/use-armado", () => ({ useArmado: () => () => true }));
vi.mock("@/features/finance/actions", () => ({ editRecurring: vi.fn(), setRecurringStatus: m.setRecurringStatus }));
vi.mock("@/features/finance/DueDayField", () => ({ DueDayField: () => null }));
vi.mock("@/features/finance/NewExpenseSheet", () => ({ NewExpenseSheet: () => null, input: "" }));
vi.mock("@/features/consumption/ui/UsedProductsSection", () => ({ ConcludeWithProductsSheet: () => null }));
vi.mock("@/features/consumption/ui/RecipeSection", () => ({ RecipeSection: () => null }));
vi.mock("@/features/messaging/ClientMessagesSheet", () => ({ ClientMessagesSheet: () => null }));
vi.mock("@/features/messaging/ChatSheet", () => ({ ChatGlyph: () => null, ChatSheet: () => null }));
vi.mock("@/features/fichas/ui/FichaHint", () => ({ FichaHint: () => null, askSaveDraft: vi.fn() }));
vi.mock("@/features/fichas/ui/FichaBlock", () => ({ FichaBlock: () => null }));
vi.mock("@/features/returns/ReturnPrompt", () => ({ cancelReturnPrompt: vi.fn(), openReturnPrompt: vi.fn() }));
vi.mock("@/features/fixed-slots/FixedSheets", () => ({ FixedActions: () => null }));
vi.mock("@/features/fixed-slots/ClientFixedCard", () => ({ ClientFixedCard: () => null }));
vi.mock("@/features/payments/ui/OnlineDepositStatus", () => ({ OnlineDepositStatus: () => null }));
vi.mock("@/features/payments/ui/ScheduledLinkRow", () => ({ ScheduledLinkRow: () => null }));
vi.mock("@/features/payments/ui/PixKeyLine", () => ({ PixKeyLineFor: () => null }));
vi.mock("@/features/appointments/PaymentSheet", () => ({ PaymentSheet: () => null }));
vi.mock("@/features/appointments/RescheduleOptions", () => ({ RescheduleOptions: () => null }));
vi.mock("@/features/appointments/EditDetailsSheet", () => ({ EditDetailsSheet: () => null }));
vi.mock("@/features/appointments/EditAppointmentSheet", () => ({ EditAppointmentSheet: () => null }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment: vi.fn() }));
vi.mock("@/features/appointment-history/AppointmentHistorySheet", () => ({ AppointmentHistorySheet: () => null }));
vi.mock("@/features/clients/actions", () => ({
  deleteClient: m.deleteClient,
  updateClient: vi.fn(),
  loadClientCard: vi.fn().mockResolvedValue({ ok: false, code: "NETWORK" }),
}));
vi.mock("@/features/clients/birthday-actions", () => ({ grantBirthdayGift: vi.fn() }));
vi.mock("@/features/waitlist/actions", () => ({ addToWaitlistAction: vi.fn(), removeFromWaitlistAction: vi.fn() }));
vi.mock("@/features/wallet/ClientWallet", () => ({ ClientPackages: () => null, ClientWallet: () => null }));
vi.mock("@/features/services/actions", () => ({
  saveService: vi.fn(),
  duplicateService: vi.fn(),
  reorderServices: vi.fn(),
  setServiceActive: m.setServiceActive,
  transferToSalon: vi.fn(),
  applyServicePrice: vi.fn(),
}));

import { AppointmentCard } from "@/features/appointments/AppointmentCard";
import { ReservedAsk } from "@/features/appointments/ReservedAsk";
import { DeleteSheet, type Client } from "@/features/clients/ClientRow";
import { RecurringCard } from "@/features/finance/RecurringCard";
import type { CatalogService } from "@/features/services/catalog";
import { ServicesCatalog } from "@/features/services/ServicesCatalog";

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

/** Espera a resposta da confirmação (e o que vem depois dela) terminar. */
const settle = () => act(async () => {});

beforeEach(() => {
  vi.clearAllMocks();
  m.confirmIdentity.mockResolvedValue(true);
  m.updateStatus.mockResolvedValue({ ok: true, data: { sync: { status: "off" }, wallet: null, told: false } });
  m.conferirHorario.mockResolvedValue({
    ok: true,
    data: {
      selo: "selo",
      wallet: null,
      horario: {
        id: "a1", clientId: "c1", clientName: "Maria Souza", service: "Escova", professionalId: null, professional: null,
        startsAt: "2090-01-10T17:00:00Z", endsAt: "2090-01-10T18:00:00Z", status: "confirmed", priceCents: 9000,
        paidCents: 0, temPacote: false, baixaCents: 0, awaitingOwner: false, hasPhone: true, cancelNoticeOn: true,
      },
    },
  });
  m.deleteClient.mockResolvedValue({ ok: true });
  m.setServiceActive.mockResolvedValue({ ok: true });
  m.setRecurringStatus.mockResolvedValue({ ok: true });
});

// Rede de segurança: nenhuma tela da lista pode ficar de fora
it.each([
  "appointments/AppointmentCard.tsx",
  "appointments/ReservedAsk.tsx",
  "recent-actions/RecentRow.tsx",
  "finance/RecurringCard.tsx",
  "fixed-slots/FixedSheets.tsx",
  "wallet/ui/PackagePayBadge.tsx",
  "billing/ui/CancelFlow.tsx",
  "clients/ClientRow.tsx",
  "clients/BulkSelect.tsx",
  "services/ServicesCatalog.tsx",
  "products/ui/ProductSheet.tsx",
  "finance/EditExpenseSheet.tsx",
  "finance/CategoryField.tsx",
  "hours/CustomSheet.tsx",
  "wallet/OfferControls.tsx",
  "team/ProfessionalSheet.tsx",
  "salon/DeleteAccountSheet.tsx",
])("%s pede a confirmação", (file) => {
  expect(readFileSync(resolve(process.cwd(), "src/features", file), "utf8")).toContain("confirmIdentity(");
});

describe("excluir cliente", () => {
  const client = { id: "c1", name: "Maria Souza", phone: "(12) 90000-0000", email: null } as Client;
  const tap = async () => {
    const close = vi.fn();
    render(<DeleteSheet client={client} open onOpenChange={close} />);
    fireEvent.click(await screen.findByRole("button", { name: "Excluir cliente" }));
    await settle();
    return close;
  };

  it("não confirmou: nada é excluído e a folha continua aberta", async () => {
    m.confirmIdentity.mockResolvedValue(false);
    const close = await tap();
    expect(m.confirmIdentity).toHaveBeenCalledWith("Excluir o cliente");
    expect(m.deleteClient).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Excluir cliente" })).toBeEnabled();
  });

  it("confirmou: exclui uma vez", async () => {
    await tap();
    expect(m.deleteClient).toHaveBeenCalledTimes(1);
    expect(m.deleteClient).toHaveBeenCalledWith("c1");
  });
});

describe("cancelar horário", () => {
  const base = {
    id: "a1", clientId: "c1", clientName: "Maria Souza", clientPhone: "+5511900000000", serviceId: "s1",
    serviceName: "Escova", date: "2090-01-10", start: "14:00", time: "14:00", minutes: 60, price: "R$ 90,00",
    status: "confirmed",
  };
  const show = (props: object = {}) =>
    render(<ul><AppointmentCard {...({ ...base, ...props } as unknown as React.ComponentProps<typeof AppointmentCard>)} /></ul>);
  const askCancel = () => fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  /** O botão do resumo só liga depois que o resumo carrega. */
  const cancelIt = async () => {
    const confirmar = await screen.findByRole("button", { name: "Cancelar horário" });
    await waitFor(() => expect(confirmar).toBeEnabled());
    fireEvent.click(confirmar);
    await settle();
  };

  it.each([
    ["com aviso ao cliente", {}],
    ["sem telefone", { clientPhone: "" }],
  ])("%s, não confirmou: nada muda e a pergunta continua aberta", async (_, props) => {
    m.confirmIdentity.mockResolvedValue(false);
    show(props);
    askCancel();
    await cancelIt();
    expect(m.confirmIdentity).toHaveBeenCalledWith("Cancelar o horário");
    expect(m.updateStatus).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancelar horário" })).toBeInTheDocument();
  });

  it.each([
    ["com aviso ao cliente", {}],
    ["sem telefone", { clientPhone: "" }],
  ])("%s, confirmou: cancela e fecha a pergunta", async (_, props) => {
    show(props);
    askCancel();
    await cancelIt();
    expect(m.updateStatus).toHaveBeenCalledTimes(1);
    expect(m.updateStatus).toHaveBeenCalledWith("a1", "cancelled", false, "selo");
    expect(screen.queryByRole("button", { name: "Cancelar horário" })).toBeNull();
  });

  it("Desfazer não pede confirmação", async () => {
    show();
    askCancel();
    await cancelIt();
    await waitFor(() => expect(m.undoable).toHaveBeenCalled());
    m.confirmIdentity.mockClear();
    await act(async () => m.undoable.mock.calls[0]![1]());
    expect(m.updateStatus).toHaveBeenLastCalledWith("a1", "confirmed", false);
    expect(m.confirmIdentity).not.toHaveBeenCalled();
  });

  it("Concluir não pede confirmação", async () => {
    show({ past: true, date: "2020-01-10" });
    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    await waitFor(() => expect(m.updateStatus).toHaveBeenCalledWith("a1", "done", false));
    expect(m.confirmIdentity).not.toHaveBeenCalled();
  });

  // A falha fica dentro do resumo: tentar de novo é tocar outra vez no botão dele
  it("Tentar de novo de um cancelamento que falhou pede outra vez", async () => {
    m.updateStatus.mockResolvedValueOnce({ ok: false, code: "NETWORK" });
    show();
    askCancel();
    await cancelIt();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    m.confirmIdentity.mockResolvedValue(false);
    await cancelIt();
    expect(m.confirmIdentity).toHaveBeenCalledTimes(2);
    expect(m.updateStatus).toHaveBeenCalledTimes(1);
  });
});

describe("excluir serviço", () => {
  const service: CatalogService = {
    id: "sob", name: "Sobrancelha", durationMin: 30, priceCents: 4000, priceFrom: false, bufferMin: 0, color: "lav",
    notes: null, bookable: true, showInSlots: true, returnDays: null, upcoming: 0, assignAll: true, ownerProfessionalId: null,
  };
  const tapTwice = async () => {
    render(<ServicesCatalog services={[service]} startWithNew={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Editar Sobrancelha" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Excluir" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Toque de novo para excluir" }));
    await settle();
  };

  it("não confirmou: o serviço continua na lista e a folha aberta", async () => {
    m.confirmIdentity.mockResolvedValue(false);
    await tapTwice();
    expect(m.confirmIdentity).toHaveBeenCalledWith("Excluir o serviço");
    expect(m.setServiceActive).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveAttribute("data-state", "open");
    expect(screen.getByRole("button", { name: "Editar Sobrancelha", hidden: true })).toBeInTheDocument();
  });

  it("confirmou: exclui", async () => {
    await tapTwice();
    expect(m.setServiceActive).toHaveBeenCalledWith("sob", false);
    expect(screen.queryByRole("button", { name: "Editar Sobrancelha", hidden: true })).toBeNull();
  });
});

describe("cancelar a reserva de outra cliente para usar o horário", () => {
  const tap = async (hasPhone: boolean, warn = false) => {
    m.reservedInfo.mockResolvedValue({
      ok: true,
      data: {
        client: "Maria", hasPhone, service: "Escova", startsAt: "2090-01-10T17:00:00Z", endsAt: "2090-01-10T18:00:00Z",
        leftCents: 2000, full: false, linkExpiresAt: null, linkAt: null,
      },
    });
    const onReplace = vi.fn();
    render(<ReservedAsk reservedId="r1" open onKeep={vi.fn()} onReplace={onReplace} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar reserva e agendar" }));
    if (hasPhone) {
      if (warn) fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(screen.getByRole("button", { name: "Cancelar reserva e agendar" }));
    }
    await settle();
    return onReplace;
  };

  it.each([
    ["com telefone", true],
    ["sem telefone", false],
  ])("%s, não confirmou: a reserva fica", async (_, hasPhone) => {
    m.confirmIdentity.mockResolvedValue(false);
    const onReplace = await tap(hasPhone);
    expect(m.confirmIdentity).toHaveBeenCalledWith("Cancelar a reserva");
    expect(onReplace).not.toHaveBeenCalled();
  });

  it.each([
    ["com telefone e aviso marcado", true, true],
    ["com telefone sem aviso", true, false],
    ["sem telefone", false, false],
  ])("%s, confirmou: troca uma vez", async (_, hasPhone, warn) => {
    const onReplace = await tap(hasPhone, warn);
    expect(m.confirmIdentity).toHaveBeenCalledTimes(1);
    expect(onReplace).toHaveBeenCalledTimes(1);
    expect(onReplace).toHaveBeenCalledWith(warn);
  });
});

describe("despesa fixa", () => {
  const tap = async (button: string) => {
    render(
      <RecurringCard
        rows={[{ id: "f1", name: "Aluguel", amountCents: 100000, category: "rent", dueDay: 5, status: "active", lastMonth: null }]}
        today="2090-01-10"
        viewing="2090-01"
        categories={[]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Editar Aluguel/ }));
    fireEvent.click(await screen.findByRole("button", { name: button }));
    await settle();
  };

  it("Encerrar sem confirmar: nada muda", async () => {
    m.confirmIdentity.mockResolvedValue(false);
    await tap("Encerrar");
    expect(m.confirmIdentity).toHaveBeenCalledWith("Encerrar a despesa fixa");
    expect(m.setRecurringStatus).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Encerrar" })).toBeEnabled();
  });

  it("Encerrar confirmado: encerra uma vez", async () => {
    await tap("Encerrar");
    expect(m.setRecurringStatus).toHaveBeenCalledTimes(1);
    expect(m.setRecurringStatus).toHaveBeenCalledWith("f1", "ended");
  });

  it("Tentar de novo de um encerramento que falhou pede outra vez", async () => {
    m.setRecurringStatus.mockResolvedValueOnce({ ok: false, code: "NETWORK" });
    await tap("Encerrar");
    m.confirmIdentity.mockResolvedValue(false);
    await act(async () => m.error.mock.calls[0]![1]());
    expect(m.confirmIdentity).toHaveBeenCalledTimes(2);
    expect(m.setRecurringStatus).toHaveBeenCalledTimes(1);
  });

  it("Pausar não pede confirmação", async () => {
    await tap("Pausar");
    expect(m.setRecurringStatus).toHaveBeenCalledWith("f1", "paused");
    expect(m.confirmIdentity).not.toHaveBeenCalled();
  });
});
