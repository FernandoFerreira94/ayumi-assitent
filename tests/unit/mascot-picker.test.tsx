import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond } from "@/components/brand/bond-store";
import { notify } from "@/components/feedback/toast";
import { MascotPicker } from "@/features/salon/MascotPicker";
import { MascotChooser } from "@/features/salon/MascotChooser";
import { saveMascotFormal } from "@/features/salon/mascot-actions";

vi.mock("@/features/salon/mascot-actions", () => ({ saveMascot: vi.fn(), saveMascotFormal: vi.fn() }));
vi.mock("@/components/ui/AdaptiveSheet", () => ({
  SidePanelClose: () => null,
  SHEET_SCROLL: "",
  sheetClass: (_s: string, m: string) => m,
  useSheetSide: () => "bottom",
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));

// vaul pergunta pelo matchMedia ao abrir a folha; o jsdom não tem
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

const show = (days: number, kind: "gorila" | "caramelo" = "gorila") => {
  applyMascot(kind);
  setBond({ days, formal: false });
  render(<MascotPicker />);
  fireEvent.click(screen.getByRole("button", { name: "Trocar mascote e cores" }));
};

describe("intimidade em Meu perfil", () => {
  beforeEach(() => vi.mocked(saveMascotFormal).mockReset().mockResolvedValue({ ok: true, data: undefined }));

  it("mostra o nível e quanto falta", () => {
    show(12);
    expect(screen.getByText("Amigo")).toBeInTheDocument();
    expect(screen.getByText("Faltam 28 dias de uso para Íntimo")).toBeInTheDocument();
  });

  it("um dia no singular", () => {
    show(39);
    expect(screen.getByText("Falta 1 dia de uso para Íntimo")).toBeInTheDocument();
  });

  it("no último nível não conta dias", () => {
    show(40);
    expect(screen.getByText("Íntimo")).toBeInTheDocument();
    expect(screen.queryByText(/de uso para/)).toBeNull();
  });

  it("mascote sem voz não tem nível nem Mais formal", () => {
    show(40, "caramelo");
    expect(screen.queryByRole("switch", { name: "Mais formal" })).toBeNull();
  });

  it("liga Mais formal e volta se não salvar", async () => {
    show(12);
    await act(async () => void fireEvent.click(screen.getByRole("switch", { name: "Mais formal" })));
    expect(saveMascotFormal).toHaveBeenCalledWith(true);
    expect(screen.getByText("Sempre no jeito de recém-chegado")).toBeInTheDocument();
    vi.mocked(saveMascotFormal).mockResolvedValue({ ok: false, code: "UNKNOWN" });
    await act(async () => void fireEvent.click(screen.getByRole("switch", { name: "Mais formal" })));
    expect(screen.getByRole("switch", { name: "Mais formal" })).toHaveAttribute("aria-checked", "true");
    expect(notify.error).toHaveBeenCalledWith("UNKNOWN");
  });
});

describe("mascotes novos no seletor", () => {
  it("qualquer conta vê a Flor", () => {
    render(<MascotChooser current="bolha" onPick={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: "Feminino" }));
    expect(screen.getByRole("button", { name: /Flor/ })).toBeInTheDocument();
  });
});
