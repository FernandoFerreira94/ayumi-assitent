import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let glass = true;
vi.mock("@/features/glass/useGlass", () => ({ useGlass: () => glass }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));
const save = vi.fn();
vi.mock("@/features/wallet/actions", () => ({ saveWalletSettingsAction: (_: unknown, fd: FormData) => save(Object.fromEntries(fd)) }));
const closePeriod = vi.fn();
vi.mock("@/features/payroll/actions", () => ({ closePeriod: () => closePeriod(), payPixCode: vi.fn(), removeAdjustment: vi.fn() }));
const wa = vi.hoisted(() => ({ disconnectWhatsapp: vi.fn(), whatsappStatus: vi.fn(), startWhatsappPairing: vi.fn(), renewWhatsappPairing: vi.fn() }));
vi.mock("@/features/whatsapp/actions", () => wa);
const google = vi.hoisted(() => ({ disconnectGoogle: vi.fn() }));
vi.mock("@/features/google/actions", () => google);
vi.mock("@/lib/auth-client", () => ({ authClient: { linkSocial: vi.fn() } }));
// A bolinha de verdade é arrastada no e2e: aqui, um toque vale o fim do caminho
vi.mock("@/components/liquid-glass/glass-slide-to-confirm", () => ({
  GlassSlideToConfirm: ({ children, errorLabel, onConfirm }: { children: string; errorLabel: string; onConfirm: () => Promise<void> }) => {
    const [failed, setFailed] = useState(false);
    return (
      <button type="button" onClick={() => void onConfirm().catch(() => setFailed(true))}>
        {failed ? errorLabel : children}
      </button>
    );
  },
}));

import { Pergunta } from "@/components/ui/Pergunta";
import { GoogleCard } from "@/features/google/GoogleCard";
import { WhatsAppCard } from "@/features/whatsapp/WhatsAppCard";
import { DueDayField } from "@/features/finance/DueDayField";
import { PayTeamSheet } from "@/features/payroll/ui/team/PayTeamSheet";
import type { TeamRow } from "@/features/payroll/team-view";
import { WalletSettingsForm } from "@/features/wallet/WalletSettingsForm";

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event("close"));
};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

beforeEach(() => {
  glass = true;
  vi.clearAllMocks();
  wa.whatsappStatus.mockResolvedValue({ ok: true, data: { state: "open" } });
});

it("Pergunta começa no Cancelar, e Cancelar só fecha", () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(
    <Pergunta titulo="Sair da conta?" texto="t" acao="Sair" ocupado={false} ocupadoLabel="Saindo…" onConfirm={onConfirm} onClose={onClose} />,
  );
  const cancelar = screen.getByRole("button", { name: "Cancelar" });
  expect(cancelar).toHaveFocus();
  fireEvent.click(cancelar);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});

describe("regras de pagamento", () => {
  const settings = {
    depositPct: 30,
    cancelNoticeHours: 24,
    packageValidDays: 90,
    lateCancelKeepsDeposit: true,
    noShowKeepsDeposit: true,
    noShowUsesSession: true,
    pixKey: null,
    cardFeeBps: 0,
  } as never;

  it("escolhe na lista curta, a frase muda e o valor vai no salvar", async () => {
    save.mockResolvedValue({ ok: true, data: null });
    render(<WalletSettingsForm settings={settings} />);
    fireEvent.click(screen.getByRole("button", { name: "Antecedência para virar crédito: 24h" }));
    const lista = screen.getByRole("listbox");
    const atual = screen.getByRole("option", { name: "24h" });
    expect(atual).toHaveFocus();
    fireEvent.keyDown(lista, { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "48h" })).toHaveFocus();
    fireEvent.click(screen.getByRole("option", { name: "48h" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByText(/Cancelou com 48 horas ou mais/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar pagamentos" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({ depositPct: "30", cancelNoticeHours: "48", packageValidDays: "90" });
  });

  it("sem a chave: a lista do aparelho, com o mesmo valor no salvar", async () => {
    glass = false;
    save.mockResolvedValue({ ok: true, data: null });
    render(<WalletSettingsForm settings={settings} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Sinal sugerido" }), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar pagamentos" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({ depositPct: "50", cancelNoticeHours: "24" });
  });
});

it("Vence todo dia: a grade abre por cima, anda com as setas e fecha com Esc sem trocar", () => {
  const { container } = render(<DueDayField defaultValue={5} />);
  const campo = screen.getByRole("button", { name: "Vence todo dia" });
  expect(screen.queryByRole("radiogroup")).toBeNull();
  fireEvent.click(campo);
  expect(screen.getByRole("radio", { name: "5" })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowDown" });
  expect(screen.getByRole("radio", { name: "12" })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("radiogroup")).toBeNull();
  expect(campo).toHaveFocus();
  fireEvent.click(campo);
  fireEvent.click(screen.getByRole("radio", { name: "31" }));
  expect(container.querySelector<HTMLInputElement>('input[name="dueDay"]')!.value).toBe("31");
});

describe("pagar profissional", () => {
  const row = (totalCents: number) =>
    ({
      professionalId: "p1",
      name: "Júlia",
      direction: "pay",
      bond: "partner",
      rate: "60%",
      periodLabel: "14 a 20 de dezembro",
      period: { start: "2026-12-14", end: "2026-12-20" },
      closable: true,
      closed: null,
      totalCents,
      draft: { bond: "partner", appointments: 1, receivedCents: 1000, shareCents: totalCents, rentCents: 0, heldCents: 0, adjustments: [], detail: { services: [] } },
    }) as unknown as TeamRow;
  const abrir = (total: number, onClosed = vi.fn()) => {
    render(<PayTeamSheet row={row(total)} payout={undefined} today="2026-12-25" waiting={false} open onClose={vi.fn()} onClosed={onClosed} onPay={vi.fn()} />);
    return onClosed;
  };

  it("desliza para pagar; se falhar, avisa e deixa deslizar de novo", async () => {
    closePeriod.mockResolvedValueOnce({ ok: false, code: "UNKNOWN" }).mockResolvedValueOnce({ ok: true, data: { lineId: "l1" } });
    const onClosed = abrir(600);
    fireEvent.click(await screen.findByRole("button", { name: "Deslize para pagar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Não deu. Deslize de novo" }));
    await waitFor(() => expect(onClosed).toHaveBeenCalledWith("l1"));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("total zero e conta sem a chave continuam com o botão", () => {
    abrir(0);
    expect(screen.getByRole("button", { name: "Encerrar período" })).toBeInTheDocument();
    glass = false;
    abrir(600);
    expect(screen.getByRole("button", { name: /^Pagar R\$/ })).toBeInTheDocument();
  });
});

describe("desconectar pergunta no meio da tela, com o cartão no lugar", () => {
  it("WhatsApp: Cancelar mantém ligado; Desconectar desliga", async () => {
    wa.disconnectWhatsapp.mockResolvedValue({ ok: true, data: null });
    render(<WhatsAppCard initial="open" />);
    fireEvent.click(screen.getByRole("switch", { name: "WhatsApp" }));
    const pergunta = screen.getByRole("alertdialog", { name: "Desconectar o WhatsApp?" });
    expect(screen.getByRole("switch", { name: "WhatsApp", hidden: true })).toBeInTheDocument();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(wa.disconnectWhatsapp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("switch", { name: "WhatsApp" }));
    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(wa.disconnectWhatsapp).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("Google como única entrada: a pergunta dá lugar ao aviso de criar senha", async () => {
    google.disconnectGoogle.mockResolvedValue({ ok: false, code: "VALIDATION" });
    render(<GoogleCard connected failed={false} />);
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    expect(await screen.findByRole("alertdialog", { name: "Crie uma senha antes de desconectar" })).toBeInTheDocument();
    // A primeira pergunta ainda some na tela, mas já saiu do teclado e do leitor
    expect(screen.queryByRole("alertdialog", { name: /Desconectar o Google/ })).toBeNull();
  });
});
