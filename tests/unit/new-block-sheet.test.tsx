import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/blocks/actions", () => ({ createBlock: vi.fn(), blockClashes: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const { NewBlockSheet } = await import("@/features/blocks/NewBlockSheet");
const { createBlock, blockClashes } = await import("@/features/blocks/actions");
const { notify } = await import("@/components/feedback/toast");

const create = vi.mocked(createBlock);
const clashes = vi.mocked(blockClashes);
const refused = { ok: false as const, code: "HAS_APPOINTMENTS" as const };
const done = { ok: true as const, data: { id: "b" } };
const seven = {
  ok: true as const,
  data: {
    total: 7,
    items: ["Ana", "Bia", "Carla", "Duda", "Eva"].map((name, i) => ({
      id: String(i),
      clientName: name,
      serviceName: "Corte",
      startsAt: new Date(`2027-01-${String(6 + i).padStart(2, "0")}T10:00:00-03:00`),
    })),
  },
};

/** O que foi mandado na chamada `n` do `createBlock`. */
const sent = (n = 0) => Object.fromEntries(create.mock.calls[n]![1]);
const click = async (el: HTMLElement) => act(async () => void fireEvent.click(el));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const mode = (name: string) => click(screen.getByRole("radio", { name }));
// Com o dia da semana: a grade também mostra o mesmo número do mês vizinho
const day = (name: string) => click(button(new RegExp(`^${name}`)));
const submit = (name: string) => click(button(name));

async function open(extra: Partial<Parameters<typeof NewBlockSheet>[0]> = {}) {
  render(<NewBlockSheet date="2027-01-04" today="2027-01-04" {...extra} />);
  await click(button("Bloquear"));
}

/** Vários dias, de 05/01 a 14/01. */
async function pickPeriod() {
  await mode("Vários dias");
  await day("5, terça");
  await day("14, quinta");
}

describe("folha Bloquear agenda", () => {
  beforeEach(() => {
    // vaul e a folha adaptativa perguntam a largura
    window.matchMedia = (q: string) =>
      ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
    vi.clearAllMocks();
    create.mockResolvedValue(done);
    clashes.mockResolvedValue(seven);
  });

  it("abre em Horário, com Início e Fim", async () => {
    await open();
    expect(screen.getByRole("radio", { name: "Horário" })).toBeChecked();
    expect(screen.getByLabelText("Início")).toBeInTheDocument();
    expect(screen.getByLabelText("Fim")).toBeInTheDocument();
  });

  it("Dia todo: sem Início e Fim, manda só o dia", async () => {
    await open();
    await mode("Dia todo");
    expect(screen.queryByLabelText("Início")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Fim")).not.toBeInTheDocument();
    await submit("Bloquear o dia todo");
    expect(sent()).toEqual({ mode: "days", date: "2027-01-04", reason: "" });
    expect(notify.success).toHaveBeenCalledWith("Dia bloqueado");
  });

  it("Vários dias: resume o período e manda o primeiro e o último dia", async () => {
    await open();
    await mode("Vários dias");
    expect(button("Escolha os dias")).toBeDisabled();
    await day("5, terça");
    expect(button("Escolha os dias")).toBeDisabled();
    await day("14, quinta");
    expect(screen.getByText("10 dias bloqueados")).toBeInTheDocument();
    expect(screen.getByText("De ter, 05/01 a qui, 14/01. Volta na sex, 15/01.")).toBeInTheDocument();
    await submit("Bloquear 10 dias");
    expect(sent()).toEqual({ mode: "days", date: "2027-01-05", endDate: "2027-01-14", reason: "" });
    expect(notify.success).toHaveBeenCalledWith("10 dias bloqueados");
  });

  it("com cliente marcado, mostra quem é; resolver depois reenvia forçando", async () => {
    create.mockResolvedValueOnce(refused);
    await open();
    await pickPeriod();
    await submit("Bloquear 10 dias");
    expect(clashes).toHaveBeenCalledWith("2027-01-05", "2027-01-14", "");
    expect(screen.getByText("7 clientes marcados nesses dias")).toBeInTheDocument();
    for (const name of ["Ana", "Bia", "Carla", "Duda", "Eva"]) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getByText("e mais 2")).toBeInTheDocument();
    await submit("Bloquear e resolver depois");
    expect(sent(1)).toEqual({ ...sent(0), force: "1" });
    expect(notify.success).toHaveBeenCalledWith("10 dias bloqueados");
  });

  it("Voltar mostra a folha com o período e o motivo preservados", async () => {
    create.mockResolvedValueOnce(refused);
    await open();
    await pickPeriod();
    fireEvent.change(screen.getByLabelText("Motivo (opcional)"), { target: { value: "Viagem" } });
    await submit("Bloquear 10 dias");
    await submit("Voltar");
    expect(screen.queryByText("7 clientes marcados nesses dias")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Motivo (opcional)")).toHaveValue("Viagem");
    expect(button("Bloquear 10 dias")).toBeEnabled();
  });

  it("em Horário só mostra a recusa de sempre", async () => {
    create.mockResolvedValueOnce(refused);
    await open();
    await click(screen.getAllByRole("button", { name: "Bloquear" }).at(-1)!);
    expect(screen.getByRole("alert")).toHaveTextContent("Há agendamentos nesse período");
    expect(clashes).not.toHaveBeenCalled();
  });

  it("trocar de modo com o aviso aberto fecha o aviso e o próximo envio vai sem force", async () => {
    create.mockResolvedValueOnce(refused);
    await open();
    await pickPeriod();
    await submit("Bloquear 10 dias");
    await mode("Dia todo");
    expect(screen.queryByText("7 clientes marcados nesses dias")).not.toBeInTheDocument();
    await submit("Bloquear o dia todo");
    expect(sent(1)).not.toHaveProperty("force");
  });

  it("trocar de pessoa com o aviso aberto fecha o aviso e o próximo envio vai sem force", async () => {
    create.mockResolvedValueOnce(refused);
    await open({ choices: [{ id: "p2", label: "Bia", color: "rosa" }] });
    await pickPeriod();
    await submit("Bloquear 10 dias");
    await click(screen.getByRole("radio", { name: /Bia/ }));
    expect(screen.queryByText("7 clientes marcados nesses dias")).not.toBeInTheDocument();
    await submit("Bloquear 10 dias");
    expect(sent(1)).toMatchObject({ professionalId: "p2" });
    expect(sent(1)).not.toHaveProperty("force");
  });
});
