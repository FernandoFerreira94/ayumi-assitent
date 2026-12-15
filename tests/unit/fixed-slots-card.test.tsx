import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn(), undoable: vi.fn() },
}));

const fixed = vi.hoisted(() => ({
  end: vi.fn(),
  resolve: vi.fn(),
  create: vi.fn(),
}));
const slot = {
  id: "s1",
  clientPackageId: "pkg1",
  serviceIds: ["corte"],
  label: "toda sexta, 18:00",
  rule: { weekday: 5, time: "18:00", everyWeeks: 1, startsOn: "2031-12-14" },
  serviceName: "Corte",
  used: 3,
  total: 4,
  done: 1,
  marked: 2,
  next: "2031-12-26T21:00:00.000Z",
  upcoming: 3,
  misses: [{ id: "m1", onDate: "2032-01-23", reason: "blocked" }],
};
const current = vi.hoisted(() => ({ slot: null as unknown }));
vi.mock("@/features/fixed-slots/actions", () => ({
  loadClientFixedSlot: () => Promise.resolve({ ok: true, data: current.slot }),
  previewFixedAction: ({ dates }: { dates: { date: string; time: string }[] }) =>
    Promise.resolve({ ok: true, data: dates.map((d) => ({ ...d, check: "free", suggestions: [] })) }),
  createFixedSlotAction: fixed.create,
  updateFixedSlotAction: vi.fn(),
  endFixedSlotAction: fixed.end,
  resolveMissAction: fixed.resolve,
}));

vi.mock("@/features/clients/actions", () => ({
  loadClientCard: () =>
    Promise.resolve({
      ok: true,
      data: {
        next: null,
        last: null,
        visits: 0,
        spentCents: 0,
        noShows: 0,
        history: [],
        averageGap: null,
        ret: null,
        wallet: { balanceCents: 0, moves: [] },
        packages: [],
        linkEnabled: false,
        fichas: [],
        waitlist: [],
        waitlistServices: [],
        waitlistServiceIds: [],
      },
    }),
  updateClient: vi.fn(),
  deleteClient: vi.fn(),
}));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [], validDays: 90 } }),
}));

import { FixedActions } from "@/features/fixed-slots/FixedSheets";
import { ClientRow } from "@/features/clients/ClientRow";
import { ClientsDesk } from "@/features/clients/ClientsDesk";
import { ClientFixedCard } from "@/features/fixed-slots/ClientFixedCard";
import { ClientPackages } from "@/features/wallet/ClientWallet";

Element.prototype.scrollTo ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

beforeEach(() => {
  current.slot = slot;
  fixed.end.mockReset().mockResolvedValue({ ok: true, data: { cancelled: 3 } });
  fixed.resolve.mockReset().mockResolvedValue({ ok: true, data: undefined });
  fixed.create.mockReset();
});

const packages = [
  {
    id: "pkg1",
    name: "Corte mensal",
    left: 4,
    total: 4,
    available: 4,
    services: [{ id: "corte", name: "Corte" }],
    expiresOn: "2032-03-13",
    payState: "paid" as const,
    until: "13/03",
    priceCents: 14000,
    paidCents: 14000,
    awaitingCents: null,
    linkAt: null,
  },
];

describe("card do horário na agenda", () => {
  it("mostra o selo e encerra perguntando pelos já marcados, com sim por padrão", async () => {
    const settled = vi.fn();
    render(<FixedActions clientId="c1" slot={{ slotId: "s1", label: "toda sexta, 18:00" }} onSettled={settled} />);
    expect(screen.getByText("↻ fixo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mudar o horário fixo/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Encerrar horário fixo" }));
    const box = await screen.findByRole("checkbox", { name: "Cancelar também os já marcados (3)?" });
    expect(box).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Encerrar" }));
    await waitFor(() => expect(fixed.end).toHaveBeenCalledWith({ id: "s1", cancelFuture: true }));
    await waitFor(() => expect(settled).toHaveBeenCalled());
  });
});

describe("ficha do cliente", () => {
  const card = (props: Partial<Parameters<typeof ClientFixedCard>[0]> = {}) => (
    <ClientFixedCard clientId="c1" packages={packages} nested={false} version={1} onChanged={() => {}} {...props} />
  );

  it("pacote com tudo marcado: aparece com o aviso, sem dizer que não há pacote nem oferecer o saldo", () => {
    render(
      <ClientPackages
        clientId="c1"
        clientName="João Silva"
        phone="(11) 99999-0000"
        packages={[{ ...packages[0]!, left: 0, available: 0, marked: 4 }]}
        nested={false}
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText("todas as sessões já marcadas")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum pacote valendo.")).not.toBeInTheDocument();
    expect(screen.queryByText("Enviar saldo")).not.toBeInTheDocument();
  });

  it("mostra a regra, as sessões feitas e marcadas e a próxima data", async () => {
    render(card());
    expect(await screen.findByText("Toda sexta, 18:00 · Corte")).toBeInTheDocument();
    expect(screen.getByText("1 de 4")).toBeInTheDocument();
    expect(screen.getByText("feitas · 2 marcadas")).toBeInTheDocument();
    expect(screen.getByText("26/12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Criar horário fixo" })).not.toBeInTheDocument();
    // Dias não marcados ficam um toque abaixo
    expect(screen.queryByRole("button", { name: "Pular" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /1 dia não marcado/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    await waitFor(() => expect(fixed.resolve).toHaveBeenCalledWith({ missId: "m1", action: "skip" }));
  });

  it("vindo do aviso (fixo=1), os dias já vêm abertos e dá para escolher outro", async () => {
    render(card({ openMisses: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Escolher outro" }));
    fireEvent.change(screen.getByLabelText("Novo horário"), { target: { value: "17:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Marcar" }));
    await waitFor(() =>
      expect(fixed.resolve).toHaveBeenCalledWith({ missId: "m1", action: { date: "2032-01-23", time: "17:00" } }),
    );
  });

  it("com pacote e sem horário fixo, só o link para criar", async () => {
    current.slot = null;
    render(card());
    fireEvent.click(await screen.findByRole("button", { name: "Criar horário fixo" }));
    expect(await screen.findByRole("button", { name: /^Fixar / })).toBeInTheDocument();
  });
});

describe("toque no aviso", () => {
  const client = { id: "c1", name: "João Silva", phone: "(11) 99999-0000", email: null };
  const open = (deepLink: { clientId: string; fixo: boolean; renovar?: string }) =>
    render(
      <ClientsDesk clients={[client]} summary={{ total: 1, gone: 0, fresh: 0, due: 0 }} deepLink={deepLink}>
        <ul>
          <ClientRow client={client} />
        </ul>
      </ClientsDesk>,
    );

  it("fixo=1 abre a ficha com os dias não marcados", async () => {
    open({ clientId: "c1", fixo: true });
    expect(await screen.findByRole("button", { name: "Pular" })).toBeInTheDocument();
  });

  it("renovar abre a ficha já na venda do pacote", async () => {
    open({ clientId: "c1", fixo: false, renovar: "t1" });
    expect(await screen.findByText("Vender pacote para João")).toBeInTheDocument();
  });
});
