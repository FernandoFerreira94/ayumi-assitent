import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/db/client";
import { failReasonOf, failReasonOfCode, recordSendFailure } from "@/features/messaging/send-failures";
import {
  MessagingOfflineError,
  MessagingQuotaError,
  MessagingRejectedError,
  MessagingTransientError,
} from "@/features/messaging/port";

afterEach(() => vi.restoreAllMocks());

describe("motivo da falha de envio", () => {
  it("classifica as exceções da porta, com o saldo antes da mãe offline", () => {
    expect(failReasonOf(new MessagingQuotaError("no_balance"))).toBe("quota");
    expect(failReasonOf(new MessagingQuotaError("paused"))).toBe("quota");
    expect(failReasonOf(new MessagingOfflineError("x"))).toBe("offline");
    expect(failReasonOf(new MessagingRejectedError("x"))).toBe("rejected");
    expect(failReasonOf(new MessagingTransientError("x"))).toBe("transient");
    expect(failReasonOf(new Error("x"))).toBe("transient");
    expect(failReasonOf("x")).toBe("transient");
  });

  it("classifica o código do envio avulso", () => {
    expect(failReasonOfCode("WHATSAPP_OFFLINE")).toBe("offline");
    expect(failReasonOfCode("MESSAGES_EXHAUSTED")).toBe("quota");
    expect(failReasonOfCode("MESSAGES_PAUSED")).toBe("quota");
    expect(failReasonOfCode("WHATSAPP_INVALID_NUMBER")).toBe("rejected");
    expect(failReasonOfCode("WINDOW_CLOSED")).toBe("rejected");
    expect(failReasonOfCode("TEMPLATE_NOT_READY")).toBe("rejected");
    expect(failReasonOfCode("WHATSAPP_UNAVAILABLE")).toBe("transient");
    expect(failReasonOfCode("UNKNOWN")).toBe("transient");
  });
});

describe("registro da falha", () => {
  it("não lança quando a gravação falha e loga só o tipo do erro", async () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => {});
    const tx = { transaction: () => Promise.reject(new Error("+5511999990000")) } as unknown as Tx;
    await expect(
      recordSendFailure(tx, { tenantId: "t", appointmentId: "a", kind: "booking", reason: "offline", now: new Date() }),
    ).resolves.toBeUndefined();
    expect(out).toHaveBeenCalledOnce();
    expect(String(out.mock.calls[0]![0])).toContain("send_failure_record_failed");
    expect(String(out.mock.calls[0]![0])).not.toContain("5511");
  });
});
