import { describe, expect, it } from "vitest";
import type { MessageSettings } from "@/features/reminders/core";
import { phoneConversation, type ChatItem, type MessageDraft } from "@/features/reminders/preview";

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
const salon = { name: "Estabelecimento", address: "" };
const shape = (items: ChatItem[]) => items.map((i) => (i.kind === "out" ? `${i.key}${i.current ? "*" : ""}` : i.text));

describe("celular ao vivo da Central de mensagens (desktop)", () => {
  it("mostra a jornada e marca a mensagem aberta; 2º aviso desligado não aparece", () => {
    expect(shape(phoneConversation("first", base, salon, null))).toEqual([
      "Ao agendar",
      "booking",
      "24 h antes",
      "first*",
      "1",
      "replies",
    ]);
  });

  it("o balão aberto usa o rascunho do editor, ainda sem salvar", () => {
    const draft: MessageDraft = { key: "booking", on: true, preview: "Texto novo", tab: "confirm", confirmed: false };
    const out = phoneConversation("booking", base, salon, draft).find((i) => i.kind === "out" && i.current);
    expect(out).toMatchObject({ text: "Texto novo", off: false });
  });

  it("mensagem aberta e desligada aparece como desativada; remarcação mostra só o caminho dela", () => {
    const items = phoneConversation("reschedule", { ...base, rescheduleOn: false }, salon, null);
    expect(shape(items)).toEqual(["Ao agendar", "booking", "Quando você remarca", "reschedule*"]);
    expect(items.at(-1)).toMatchObject({ off: true });
  });

  it("respostas: o número da cliente segue a aba aberta", () => {
    const draft: MessageDraft = {
      key: "replies",
      on: true,
      preview: "Ok, vamos remarcar",
      tab: "reschedule",
      confirmed: false,
    };
    expect(shape(phoneConversation("replies", base, salon, draft))).toEqual([
      "Ao agendar",
      "booking",
      "24 h antes",
      "first",
      "2",
      "replies*",
    ]);
  });

  it("2º aviso com 'Já confirmou' vem depois da resposta 1", () => {
    const s = { ...base, secondHours: 3 };
    const draft: MessageDraft = { key: "second", on: true, preview: "x", tab: "confirm", confirmed: true };
    expect(shape(phoneConversation("second", s, salon, draft))).toEqual([
      "Ao agendar",
      "booking",
      "24 h antes",
      "first",
      "1",
      "replies",
      "3 h antes",
      "second*",
    ]);
  });
});
