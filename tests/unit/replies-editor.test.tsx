import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageSettings } from "@/features/reminders/core";
import { saveMessage } from "@/features/reminders/actions";
import { RepliesEditor } from "@/features/reminders/RepliesEditor";

vi.mock("@/features/reminders/actions", () => ({ saveMessage: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const s = {
  first: true,
  hours: 24,
  secondHours: null,
  fullName: false,
  packageLine: true,
  bookingOn: true,
  bookingTemplate: null,
  reminderTemplate: null,
  secondTemplate: null,
  rescheduleOn: true,
  rescheduleOfferAuto: true,
  rescheduleTemplate: null,
  cancelOn: true,
  cancelTemplate: null,
  replyOn: true,
  replyConfirm: "Meu texto de confirmado",
  replyReschedule: null,
  replyCancel: null,
  depositOn: true,
  depositTemplate: null,
} satisfies MessageSettings;

const open = (onToggle = vi.fn()) =>
  render(
    <RepliesEditor
      s={s}
      salon={{ name: "Estabelecimento", address: "" }}
      panel={false}
      onToggle={onToggle}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );

beforeEach(() => vi.mocked(saveMessage).mockClear());
afterEach(cleanup);

describe("folha das respostas", () => {
  it("três linhas e nenhum campo de texto", () => {
    open();
    for (const name of ["Confirmado", "Reagendar", "Cancelar"]) screen.getByRole("button", { name: `Editar ${name}` });
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("editar uma resposta envia as três", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Editar Cancelar" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Cancelado, {nome}" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(saveMessage).toHaveBeenCalled());
    const [key, fd] = vi.mocked(saveMessage).mock.calls[0];
    expect(key).toBe("replies");
    expect(fd.get("on")).toBe("1");
    expect(fd.get("cancel")).toBe("Cancelado, {nome}");
    expect(fd.get("confirm")).toBe("Meu texto de confirmado");
    expect(String(fd.get("reschedule")).length).toBeGreaterThan(0);
    await screen.findByRole("button", { name: "Editar Cancelar" });
  });

  it("Responder sozinho vale na hora", () => {
    const onToggle = vi.fn();
    open(onToggle);
    fireEvent.click(screen.getByRole("switch", { name: "Responder sozinho" }));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(saveMessage).not.toHaveBeenCalled();
  });
});
