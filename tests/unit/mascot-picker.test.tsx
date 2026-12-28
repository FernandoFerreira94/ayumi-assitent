import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond } from "@/components/brand/bond-store";
import { notify } from "@/components/feedback/toast";
import { MascotPicker } from "@/features/salon/MascotPicker";
import { MascotChooser } from "@/features/salon/MascotChooser";
import { setGlassPreview } from "@/features/glass/useGlass";
import type { MascotKind } from "@/components/brand/mascots";
import { saveMascotFormal } from "@/features/salon/mascot-actions";

vi.mock("@/features/salon/mascot-actions", () => ({ saveMascot: vi.fn(), saveMascotFormal: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { error: vi.fn(), success: vi.fn() } }));

const show = (days: number, kind: "gorila" | "caramelo" = "gorila") => {
  applyMascot(kind);
  setBond({ days, formal: false });
  render(<MascotPicker />);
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
  afterEach(() => setGlassPreview(false));
  const abre = (current: MascotKind = "bolha") => {
    render(<MascotChooser current={current} onPick={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: "Feminino" }));
  };

  it("Flor só aparece com a prévia", () => {
    abre();
    expect(screen.queryByRole("button", { name: /Flor/ })).toBeNull();
    act(() => setGlassPreview(true));
    expect(screen.getByRole("button", { name: /Flor/ })).toBeInTheDocument();
  });

  it("quem já escolheu a Flor continua vendo", () => {
    abre("flor");
    expect(screen.getByRole("button", { name: /Flor/ })).toHaveAttribute("aria-pressed", "true");
  });
});
