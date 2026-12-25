import { describe, expect, it } from "vitest";
import type { MessageSettings } from "@/features/reminders/core";
import { parseIntent } from "@/features/messaging/replies";
import { phoneConversation, SAMPLE_ANSWER, type ChatItem, type MessageDraft } from "@/features/reminders/preview";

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
      SAMPLE_ANSWER.confirm,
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

  it("respostas: o que a cliente escreve segue a aba aberta", () => {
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
      SAMPLE_ANSWER.reschedule,
      "replies*",
    ]);
  });

  it("2º aviso com 'Já confirmou' vem depois de ela confirmar", () => {
    const s = { ...base, secondHours: 3 };
    const draft: MessageDraft = { key: "second", on: true, preview: "x", tab: "confirm", confirmed: true };
    expect(shape(phoneConversation("second", s, salon, draft))).toEqual([
      "Ao agendar",
      "booking",
      "24 h antes",
      "first",
      SAMPLE_ANSWER.confirm,
      "replies",
      "3 h antes",
      "second*",
    ]);
  });
});

describe("resposta do cliente na conversa de exemplo", () => {
  it("é escrita com palavras que o app entende, sem número", () => {
    for (const [kind, text] of Object.entries(SAMPLE_ANSWER)) {
      expect(text).not.toMatch(/\d/);
      expect(parseIntent(text)).toBe(kind);
    }
  });
});
