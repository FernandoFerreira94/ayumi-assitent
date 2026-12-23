import { afterEach, describe, expect, it, vi } from "vitest";
import { meteredPort, type Reservation, type UsageMeter } from "@/features/messaging/metered";
import type { Notice } from "@/features/messaging/notice";
import {
  MessagingOfflineError,
  MessagingQuotaError,
  MessagingRejectedError,
  MessagingTransientError,
  type MessagingPort,
} from "@/features/messaging/port";
import { fakePort } from "../fake-port";

const to = "+5511987654321";
const lembrete: Notice = {
  kind: "lembrete",
  vars: { nome: "Ana", data: "amanhã", hora: "14:00", servico: "Corte", salao: "Studio" },
  text: "lembrete",
};
const aniversario: Notice = { kind: "aniversario", vars: { nome: "Ana" }, text: "parabéns" };

const fakeMeter = (reservation: Reservation = { ok: true, id: "u1" }) => ({
  reserve: vi.fn<UsageMeter["reserve"]>(async () => reservation),
  settle: vi.fn<UsageMeter["settle"]>(async () => {}),
});
const sender = () => vi.fn<MessagingPort["sendText"]>(async () => ({ id: "W1" }));
const failing = (e: Error) =>
  vi.fn<MessagingPort["sendText"]>(async () => {
    throw e;
  });

afterEach(() => vi.restoreAllMocks());

describe("peso de cada envio", () => {
  it.each([
    ["lembrete", "notice", (p: MessagingPort) => p.sendNotice(to, lembrete)],
    ["aniversário", "marketing", (p: MessagingPort) => p.sendNotice(to, aniversario)],
    ["Divulgação", "marketing", (p: MessagingPort) => p.sendPromo!(to, "promo")],
    ["texto", "notice", (p: MessagingPort) => p.sendText(to, "oi")],
    ["foto", "notice", (p: MessagingPort) => p.sendImage!(to, "aGk=", "")],
    ["vídeo", "notice", (p: MessagingPort) => p.sendVideo!(to, "https://exemplo.com/v.mp4", "")],
  ] as const)("%s conta como %s", async (_nome, kind, send) => {
    const meter = fakeMeter();
    const port = fakePort({ sendText: sender(), sendImage: async () => ({ id: "W1" }), sendVideo: async () => ({ id: "W1" }) });
    expect(await send(meteredPort(port, meter))).toEqual({ id: "W1" });
    expect(meter.reserve).toHaveBeenCalledExactlyOnceWith(kind);
    expect(meter.settle).toHaveBeenCalledExactlyOnceWith("u1", { status: "sent", externalId: "W1" });
  });

  it("Divulgação usa o sendPromo da porta quando ela tem um", async () => {
    const sendText = sender();
    const sendPromo = vi.fn(async () => ({ id: "P1" }));
    const port = { ...fakePort({ sendText }), sendPromo };
    expect(await meteredPort(port, fakeMeter()).sendPromo!(to, "promo")).toEqual({ id: "P1" });
    expect(sendPromo).toHaveBeenCalledWith(to, "promo");
    expect(sendText).not.toHaveBeenCalled();
  });

  it("porta sem foto e sem vídeo continua sem eles", () => {
    const port = meteredPort(fakePort({ sendText: sender() }), fakeMeter());
    expect(port.sendImage).toBeUndefined();
    expect(port.sendVideo).toBeUndefined();
  });
});

describe("sem saldo para enviar", () => {
  it.each(["no_balance", "paused"] as const)("%s: não chama a porta nem acerta", async (reason) => {
    const sendText = sender();
    const meter = fakeMeter({ ok: false, reason });
    const error = await meteredPort(fakePort({ sendText }), meter)
      .sendText(to, "oi")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MessagingQuotaError);
    // as filas tratam como "offline": devolvem o aviso sem contar como recusado
    expect(error).toBeInstanceOf(MessagingOfflineError);
    expect(error).toMatchObject({ reason, message: `quota:${reason}` });
    expect(sendText).not.toHaveBeenCalled();
    expect(meter.settle).not.toHaveBeenCalled();
  });

  it("reserva que falha: volta para a fila sem enviar", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const sendText = sender();
    const meter = fakeMeter();
    meter.reserve.mockRejectedValue(new Error("lock timeout"));
    const error = await meteredPort(fakePort({ sendText }), meter)
      .sendText(to, "oi")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MessagingTransientError);
    expect(error).toMatchObject({ message: "usage_reserve", notSent: true });
    expect(sendText).not.toHaveBeenCalled();
    expect(meter.settle).not.toHaveBeenCalled();
  });
});

describe("acerto depois de um envio que falhou", () => {
  it.each([
    ["recusado", new MessagingRejectedError("131026")],
    ["desconectado", new MessagingOfflineError("401")],
    ["transitório que não saiu", new MessagingTransientError("429", true)],
  ])("%s: devolve o saldo e sobe o mesmo erro", async (_nome, failure) => {
    const meter = fakeMeter();
    await expect(meteredPort(fakePort({ sendText: failing(failure) }), meter).sendText(to, "oi")).rejects.toBe(failure);
    expect(meter.settle).toHaveBeenCalledExactlyOnceWith("u1", { status: "released" });
  });

  it.each([
    ["transitório que pode ter saído", new MessagingTransientError("timeout")],
    ["erro sem classe", new Error("boom")],
  ])("%s: a reserva continua contando", async (_nome, failure) => {
    const meter = fakeMeter();
    await expect(meteredPort(fakePort({ sendText: failing(failure) }), meter).sendText(to, "oi")).rejects.toBe(failure);
    expect(meter.settle).not.toHaveBeenCalled();
  });
});

describe("acerto que falha no banco", () => {
  const brokenMeter = () => {
    const meter = fakeMeter();
    meter.settle.mockRejectedValue(new Error("connection terminated"));
    return meter;
  };

  it("depois do envio: devolve o id mesmo assim e só registra no log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await meteredPort(fakePort({ sendText: sender() }), brokenMeter()).sendText(to, "oi")).toEqual({ id: "W1" });
    expect(String(logged.mock.calls[0][0])).toContain("wa_usage_settle_failed");
    expect(String(logged.mock.calls[0][0])).not.toContain(to);
  });

  it("na devolução: sobe o erro do envio, não o do banco", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const failure = new MessagingRejectedError("131026");
    await expect(meteredPort(fakePort({ sendText: failing(failure) }), brokenMeter()).sendText(to, "oi")).rejects.toBe(failure);
  });
});
