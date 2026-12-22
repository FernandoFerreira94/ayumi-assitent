import { describe, expect, it } from "vitest";
import { briefBadge, groupsBrief } from "@/features/reminders/center";
import type { MessageSettings } from "@/features/reminders/core";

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

describe("aviso antes de conectar o WhatsApp", () => {
  it("resume os 3 grupos da Central na mesma ordem", () => {
    const g = groupsBrief(base);
    expect(g.map((x) => x.title)).toEqual(["Ao agendar", "Lembretes", "Mudanças no horário"]);
    // 2º aviso desligado por padrão (secondHours null); sinal pendente ligado
    expect(g[1]).toMatchObject({ on: 3, total: 4, edited: false });
    expect(g[0]).toMatchObject({ on: 1, total: 1 });
  });

  it("marca texto da dona e grupo desligado", () => {
    const g = groupsBrief({ ...base, reminderTemplate: "Oi {nome}!", cancelOn: false, rescheduleOn: false });
    expect(g[1].edited).toBe(true);
    expect(g[2]).toMatchObject({ on: 0, total: 2, edited: false });
  });

  it("escreve o selo", () => {
    expect(briefBadge({ on: 1, total: 1 })).toBe("Ligada");
    expect(briefBadge({ on: 2, total: 2 })).toBe("Ligadas");
    expect(briefBadge({ on: 1, total: 2 })).toBe("1 de 2 ligadas");
    expect(briefBadge({ on: 0, total: 1 })).toBe("Desligada");
    expect(briefBadge({ on: 0, total: 2 })).toBe("Desligadas");
  });
});
