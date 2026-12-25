import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useActionState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let glass = true;
vi.mock("@/features/glass/useGlass", () => ({ useGlass: () => glass }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

import { SaveButton } from "@/components/feedback/SaveButton";
import { useSalvo } from "@/components/feedback/useSalvo";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const servidor = vi.fn<() => Promise<boolean>>();
const fechou = vi.fn();

function Cadastro({ barra = false }: { barra?: boolean }) {
  const { salvar, salvo } = useSalvo();
  const [, action] = useActionState(async () => {
    if (await servidor()) {
      await salvo("Cliente cadastrado");
      fechou();
    } else toast.error("UNKNOWN");
    return null;
  }, null);
  return (
    <form action={action} onSubmit={(e) => barra && e.preventDefault()}>
      <input aria-label="Nome" name="name" required defaultValue="" />
      <SaveButton pendingLabel="Salvando…" glassLabel="Salvar cliente" savedLabel="Cliente salvo" salvar={salvar}>
        Salvar
      </SaveButton>
    </form>
  );
}
const nome = () => fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana" } });
const botao = () => screen.findByRole("button", { name: "Salvar cliente" });

beforeEach(() => {
  glass = true;
  vi.clearAllMocks();
});

describe("salvar no vidro", () => {
  it("mostra o salvo no botão, sem aviso no topo, e só depois fecha", async () => {
    servidor.mockResolvedValue(true);
    render(<Cadastro />);
    nome();
    const b = await botao();
    fireEvent.click(b);
    await waitFor(() => expect(b).toHaveAttribute("data-state", "success"));
    expect(fechou).not.toHaveBeenCalled();
    await waitFor(() => expect(fechou).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(toast.success).not.toHaveBeenCalled();
    expect(servidor).toHaveBeenCalledTimes(1);
  });

  it("falhou: o aviso fica, o botão convida a tentar de novo e a segunda vez salva", async () => {
    servidor.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<Cadastro />);
    nome();
    const b = await botao();
    fireEvent.click(b);
    // O nome do botão não muda; a falha é anunciada à parte
    await waitFor(() => expect(screen.getAllByRole("status").map((e) => e.textContent)).toContain("Não salvou. Tentar de novo"));
    expect(toast.error).toHaveBeenCalledTimes(1);
    // O React limpa o formulário no fim da ação
    nome();
    fireEvent.click(b);
    await waitFor(() => expect(fechou).toHaveBeenCalledTimes(1), { timeout: 2500 });
  });

  it("campo obrigatório vazio: nem começa a girar", async () => {
    render(<Cadastro />);
    const b = await botao();
    fireEvent.click(b);
    expect(b).toHaveAttribute("data-state", "idle");
    expect(servidor).not.toHaveBeenCalled();
  });

  it("formulário barrou o envio: volta ao começo sem dizer que falhou", async () => {
    render(<Cadastro barra />);
    nome();
    const b = await botao();
    fireEvent.click(b);
    expect(b).toHaveAttribute("data-state", "pending");
    await waitFor(() => expect(b).toHaveAttribute("data-state", "idle"), { timeout: 1500 });
    expect(b).toHaveAccessibleName("Salvar cliente");
  });
});

it("sem a chave: aviso no topo e fecha na hora, como sempre", async () => {
  glass = false;
  servidor.mockResolvedValue(true);
  render(<Cadastro />);
  nome();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Salvar" })));
  expect(toast.success).toHaveBeenCalledWith("Cliente cadastrado");
  expect(fechou).toHaveBeenCalledTimes(1);
});
