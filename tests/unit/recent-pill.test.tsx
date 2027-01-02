import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const open = vi.hoisted(() => vi.fn());
vi.mock("@/features/recent-actions/RecentActionsHost", () => ({ openRecentActions: open }));
vi.mock("@/lib/tenant", () => ({ requireTenant: vi.fn(), isTenantReadOnly: vi.fn() }));
vi.mock("@/db/client", () => ({ withTenant: vi.fn((_id: string, fn: (tx: unknown) => unknown) => fn("tx")) }));
vi.mock("@/features/recent-actions/store", () => ({ loadRecentActions: vi.fn() }));
vi.mock("@/lib/log", async (original) => ({ ...(await original<typeof import("@/lib/log")>()), log: vi.fn() }));

const duet = vi.hoisted(() => ({ on: false }));
vi.mock("@/features/duet/useDuet", () => ({ useDuet: () => duet.on }));
const falar = vi.hoisted(() => vi.fn());
vi.mock("@/features/duet/mascote", () => ({ falar }));

const { RecentPill } = await import("@/features/recent-actions/RecentPill");
const { RecentPillSlot } = await import("@/features/recent-actions/RecentPillSlot");
const { requireTenant, isTenantReadOnly } = await import("@/lib/tenant");
const { loadRecentActions } = await import("@/features/recent-actions/store");
const { log } = await import("@/lib/log");

const NOW = new Date("2026-12-26T15:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const action = (over: Partial<{ id: string; at: string; title: string; clientName: string | null }> = {}) => ({
  id: "e:1",
  at: ago(0),
  title: "Marcou Ana Souza",
  clientName: "Ana Souza",
  ...over,
});

const mount = async (ui: React.ReactElement) => {
  const view = render(ui);
  await act(async () => {});
  return view;
};
const tick = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const pill = () => screen.queryByRole("button", { name: /^Últimas ações:/ });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  sessionStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("no Duet", () => {
  beforeEach(() => void (duet.on = true));
  afterEach(() => void (duet.on = false));

  it("sem pílula: a Bubbly conta uma vez, e Desfazer abre o resumo da ação", async () => {
    const um = await mount(<RecentPill action={action()} readOnly={false} />);
    await tick(600);
    expect(pill()).toBeNull();
    expect(falar).toHaveBeenCalledTimes(1);
    const fala = falar.mock.calls[0][0];
    expect(fala).toMatchObject({ texto: "Marcou Ana", ms: 6000, acao: { rotulo: "Desfazer" } });
    fala.acao.fazer();
    expect(open).toHaveBeenCalledWith("e:1", true);
    um.unmount();
    await mount(<RecentPill action={action()} readOnly={false} />);
    await tick(600);
    expect(falar).toHaveBeenCalledTimes(1);
  });

  it("ação de antes não vira fala, nem a que já mostrou o próprio Desfazer", async () => {
    await mount(<RecentPill action={action({ at: ago(1) })} readOnly={false} />);
    await tick(600);
    const aviso = document.body.appendChild(document.createElement("li"));
    aviso.setAttribute("data-sonner-toast", "");
    aviso.innerHTML = "<button>Desfazer</button>";
    await mount(<RecentPill action={action({ id: "e:2" })} readOnly={false} />);
    await tick(600);
    aviso.remove();
    expect(falar).not.toHaveBeenCalled();
  });
});

describe("pílula", () => {
  it("mostra o primeiro nome e anuncia o nome completo", async () => {
    await mount(<RecentPill action={action()} readOnly={false} />);
    expect(pill()).toHaveAccessibleName("Últimas ações: Marcou Ana Souza");
    expect(pill()).toHaveTextContent(/^Marcou Ana$/);
  });

  it("linha de lote, sem cliente, mostra o título inteiro", async () => {
    await mount(<RecentPill action={action({ title: "Marcou 4 horários", clientName: null })} readOnly={false} />);
    expect(pill()).toHaveTextContent("Marcou 4 horários");
  });

  it("some 5 minutos depois de `at`, contados da ação e não da montagem", async () => {
    await mount(<RecentPill action={action({ at: ago(3) })} readOnly={false} />);
    await tick(2 * 60_000 - 1);
    expect(pill()).toBeInTheDocument();
    await tick(1);
    expect(pill()).not.toBeInTheDocument();
  });

  it("ação de 6 minutos atrás não aparece", async () => {
    await mount(<RecentPill action={action({ at: ago(6) })} readOnly={false} />);
    expect(pill()).not.toBeInTheDocument();
  });

  it("tocar abre a lista na ação, some e não volta para o mesmo id", async () => {
    const view = await mount(<RecentPill action={action()} readOnly={false} />);
    await act(async () => void fireEvent.click(pill()!));
    expect(open).toHaveBeenCalledWith("e:1");
    expect(pill()).not.toBeInTheDocument();
    view.unmount();
    await mount(<RecentPill action={action()} readOnly={false} />);
    expect(pill()).not.toBeInTheDocument();
  });

  it("de volta do segundo plano, com o timer parado, some se já venceu", async () => {
    await mount(<RecentPill action={action()} readOnly={false} />);
    vi.setSystemTime(new Date(NOW.getTime() + 6 * 60_000)); // o relógio anda, o timer não
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(pill()).not.toBeInTheDocument();
  });

  it("desligada na sessão (e2e das outras telas) não entra na página", async () => {
    sessionStorage.setItem("bubbly:ultimas-acoes:pilula", "off");
    await mount(<RecentPill action={action()} readOnly={false} />);
    expect(pill()).not.toBeInTheDocument();
  });

  it("ação nova aparece depois de a anterior ser tocada", async () => {
    const view = await mount(<RecentPill action={action()} readOnly={false} />);
    await act(async () => void fireEvent.click(pill()!));
    await act(async () => view.rerender(<RecentPill action={action({ id: "e:2", title: "Cancelou Ana Souza" })} readOnly={false} />));
    expect(pill()).toHaveTextContent("Cancelou Ana");
  });

  it("conta só para consulta e quem não fez nada não têm pílula", async () => {
    await mount(<RecentPill action={action()} readOnly />);
    await mount(<RecentPill action={null} readOnly={false} />);
    expect(pill()).not.toBeInTheDocument();
  });
});

describe("quem carrega a pílula", () => {
  const me = { tenantId: "t1", userId: "u1", role: "owner", professionalId: null };
  const load = async () => {
    const element = await RecentPillSlot();
    return element ? mount(element) : null;
  };

  beforeEach(() => {
    vi.mocked(requireTenant).mockResolvedValue(me as never);
    vi.mocked(isTenantReadOnly).mockResolvedValue(false);
  });

  it("pede só a ação mais nova, mesmo que ela esteja bloqueada", async () => {
    vi.mocked(loadRecentActions).mockResolvedValue([
      {
        id: "p:1",
        at: ago(1),
        title: "Ana Souza voltou para Aguardando confirmação",
        blocked: "Pagamento corrigido",
        appointment: { clientName: "Ana Souza" },
      } as never,
    ]);
    await load();
    expect(loadRecentActions).toHaveBeenCalledTimes(1);
    expect(loadRecentActions).toHaveBeenCalledWith("tx", me, NOW, 1);
    expect(pill()).toHaveTextContent("Ana voltou para Aguardando confirmação");
  });

  it("conta só para consulta nem consulta a lista", async () => {
    vi.mocked(isTenantReadOnly).mockResolvedValue(true);
    await load();
    expect(loadRecentActions).not.toHaveBeenCalled();
    expect(pill()).not.toBeInTheDocument();
  });

  it("falha ao carregar: sem pílula e com o erro no log", async () => {
    vi.mocked(loadRecentActions).mockRejectedValue(new Error("banco fora"));
    await expect(load()).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith("error", "recent_pill_failed", { tenantId: "t1", err: "Error" });
  });

  it("redirecionamento de quem perdeu o acesso continua valendo", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/sem-acesso;307;" });
    vi.mocked(requireTenant).mockRejectedValue(redirect);
    await expect(RecentPillSlot()).rejects.toBe(redirect);
  });
});
