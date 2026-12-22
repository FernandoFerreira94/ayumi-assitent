import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageSettings } from "@/features/reminders/core";
import { saveMessage } from "@/features/reminders/actions";
import { MessageEditor } from "@/features/reminders/MessageEditor";

vi.mock("@/features/reminders/actions", () => ({ saveMessage: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));

const base: MessageSettings = {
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
  replyConfirm: null,
  replyReschedule: null,
  replyCancel: null,
  depositOn: true,
  depositTemplate: null,
};

const open = (over: Partial<MessageSettings> = {}) =>
  render(
    <MessageEditor
      k="first"
      s={{ ...base, ...over }}
      salon={{ name: "Estabelecimento", address: "" }}
      panel={false}
      onClose={() => {}}
      onSaved={() => {}}
    />,
  );

async function save(): Promise<FormData> {
  fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(saveMessage).toHaveBeenCalled());
  return vi.mocked(saveMessage).mock.calls[0][1];
}

beforeEach(() => vi.mocked(saveMessage).mockClear());
afterEach(cleanup);

describe("folha de uma mensagem", () => {
  it("1º aviso: sem switch e sem respostas", () => {
    open();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Quando o cliente responde")).toBeNull();
  });

  it("36 h abre em Outro", async () => {
    open({ hours: 36 });
    expect(screen.getByRole("radio", { name: "Outro" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: "Horas antes" }).value).toBe("36");
    expect((await save()).get("hours")).toBe("36");
  });

  it("atalho troca as horas", async () => {
    open();
    fireEvent.click(screen.getByRole("radio", { name: "48 h" }));
    expect((await save()).get("hours")).toBe("48");
  });

  it("mensagem desligada continua desligada", async () => {
    open({ first: false });
    screen.getByText("Desativada: o cliente não recebe. Ligue na lista.");
    expect((await save()).get("on")).toBe("");
  });

  it("Voltar ao texto original só com texto mudado", () => {
    open();
    expect(screen.queryByRole("button", { name: "Voltar ao texto original" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Mensagem" }), { target: { value: "Oi!" } });
    screen.getByRole("button", { name: "Voltar ao texto original" });
  });

  it("Ver como chega", () => {
    open();
    const button = screen.getByRole("button", { name: "Ver como chega" });
    expect(screen.queryByText("Não confirmou")).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    screen.getByRole("radio", { name: "Não confirmou" });
  });
});
