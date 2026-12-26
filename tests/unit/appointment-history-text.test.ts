import { describe, expect, it } from "vitest";
import { historyEntry, keepSlotTogether, slotText, type EventRow } from "@/features/appointment-history/text";

const at = (iso: string) => new Date(`${iso}:00-03:00`);
const H14 = at("2026-12-24T14:00");
const H10 = at("2026-12-25T10:00");
const names = new Map([
  ["ana", "Ana"],
  ["bia", "Bia"],
]);

const row = (over: Partial<EventRow> = {}): EventRow => ({
  id: 1,
  appointmentId: "a1",
  kind: "created",
  authorKind: "staff",
  authorUserId: "u1",
  authorName: "Carla",
  fromStartsAt: null,
  toStartsAt: H14,
  fromProfessionalId: null,
  toProfessionalId: "ana",
  fromStatus: null,
  toStatus: "confirmed",
  createdAt: at("2026-12-23T14:05"),
  ...over,
});

const moved = { kind: "moved", fromStartsAt: H14, toStartsAt: H10, fromProfessionalId: "ana" } as const;
const title = (over: Partial<EventRow>) => historyEntry(row(over), names).title;
const who = (over: Partial<EventRow>) => historyEntry(row(over), names).who;

describe("histórico do horário: frases", () => {
  it("horário com dia e hora", () => {
    expect(slotText(H14)).toBe("qui 24/12 · 14h");
  });

  it("o horário escrito por slotText não quebra de linha no meio; o resto da frase continua quebrando", () => {
    const slot = slotText(H14);
    expect(keepSlotTogether(slot)).toBe(slot.replaceAll(" ", "\u00a0"));
    expect(keepSlotTogether(`De ${slot} para ${slotText(H10)}.`)).toBe(
      `De ${keepSlotTogether(slot)} para ${keepSlotTogether(slotText(H10))}.`,
    );
  });

  it("linha completa", () => {
    expect(historyEntry(row(), names)).toEqual({
      id: 1,
      kind: "created",
      title: "Marcado para qui 24/12 · 14h",
      who: "Por Carla",
      when: "23/12 às 14:05",
    });
  });

  it("mudou de horário, com e sem troca de profissional", () => {
    expect(title(moved)).toBe("Mudou de qui 24/12 · 14h para sex 25/12 · 10h");
    expect(title({ ...moved, toProfessionalId: "bia" })).toBe(
      "Mudou de qui 24/12 · 14h com Ana para sex 25/12 · 10h com Bia",
    );
  });

  it("passou de profissional", () => {
    const passed = { kind: "professional_changed", fromProfessionalId: "ana" } as const;
    expect(title({ ...passed, toProfessionalId: "bia" })).toBe("Passou de Ana para Bia");
    expect(title({ ...passed, toProfessionalId: null })).toBe("Passou de Ana para outra profissional");
    expect(title({ ...passed, fromProfessionalId: "sumiu", toProfessionalId: "bia" })).toBe(
      "Passou de outra profissional para Bia",
    );
  });

  it.each([
    ["confirmed", "Confirmado"],
    ["cancelled", "Cancelado"],
    ["reopened", "Voltou para a agenda"],
    ["approved", "Pedido aprovado"],
    ["refused", "Pedido recusado"],
    ["done", "Concluído"],
    ["no_show", "Marcado como falta"],
    ["resumed", "Reaberto"],
  ] as const)("%s", (kind, text) => {
    expect(title({ kind })).toBe(text);
  });

  it("confirmado que voltou a aguardar não é reabertura", () => {
    expect(title({ kind: "resumed", fromStatus: "confirmed", toStatus: "pending_confirmation" })).toBe(
      "Voltou para Aguardando confirmação",
    );
    expect(title({ kind: "resumed", fromStatus: "done", toStatus: "pending_confirmation" })).toBe("Reaberto");
  });

  it("quem fez", () => {
    expect(who({})).toBe("Por Carla");
    expect(who({ authorName: null })).toBe("Por alguém da equipe");
    expect(who({ authorKind: "client_link" })).toBe("Pelo cliente, no link");
    expect(who({ authorKind: "client_whatsapp" })).toBe("Pelo cliente, no WhatsApp");
    expect(who({ authorKind: "ai" })).toBe("Pela IA");
    expect(who({ authorKind: "system" })).toBe("Automático");
  });
});
