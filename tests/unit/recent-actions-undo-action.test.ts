// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notifyReschedule } from "@/features/appointments/notify-reschedule";
import { sendBookingMessage } from "@/features/messaging/booking-send";
import { undoRecent } from "@/features/recent-actions/actions";
import { undoAction, type Undone } from "@/features/recent-actions/undo";
import { ok } from "@/lib/errors";
import { writableOrReadOnly } from "@/lib/writable";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db/client", () => ({ withTenant: (_id: string, fn: (tx: unknown) => unknown) => fn({}) }));
vi.mock("@/lib/tenant", () => ({ requireTenant: vi.fn(), isTenantReadOnly: vi.fn() }));
vi.mock("@/lib/writable", () => ({ writableOrReadOnly: vi.fn() }));
vi.mock("@/features/google/server", () => ({ syncAppointmentSafe: async () => "skipped" }));
vi.mock("@/features/appointments/notify-reschedule", () => ({ notifyReschedule: vi.fn() }));
vi.mock("@/features/messaging/booking-send", () => ({ sendBookingMessage: vi.fn() }));
vi.mock("@/features/recent-actions/store", () => ({ loadRecentActions: vi.fn() }));
vi.mock("@/features/recent-actions/undo", () => ({ undoAction: vi.fn() }));

const me = { ok: true, tenantId: "t1", userId: "u1", userName: "Carla", role: "owner", professionalId: null };

/** O que o desfazer devolveu: `send` só vem preenchido com "Avisar o cliente" marcado */
const undone = (send: Undone["send"]) =>
  vi.mocked(undoAction).mockResolvedValue(ok({ appointmentId: "a1", redoId: "e:2", message: "Feito", send }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(writableOrReadOnly).mockResolvedValue(me as never);
  vi.mocked(sendBookingMessage).mockResolvedValue("sent");
  undone(null);
});

describe("undoRecent", () => {
  it("conta só para consulta não desfaz", async () => {
    vi.mocked(writableOrReadOnly).mockResolvedValue({ ok: false } as never);
    expect(await undoRecent("e:1")).toMatchObject({ ok: false, code: "ACCOUNT_READ_ONLY" });
    expect(undoAction).not.toHaveBeenCalled();
  });

  it.each(["", "e:", "x:1", "p:123", "e:1; drop", "r:00000000-0000-0000-0000-00000000000g"])(
    "id inválido %j não chega ao banco",
    async (id) => {
      expect(await undoRecent(id)).toMatchObject({ ok: false, code: "VALIDATION" });
      expect(undoAction).not.toHaveBeenCalled();
    },
  );

  it("sem a caixa marcada nada é enviado", async () => {
    expect(await undoRecent("e:1")).toMatchObject({ ok: true, data: { notice: null, booking: null } });
    expect(vi.mocked(undoAction).mock.calls[0]![3]).toBe(false);
    expect(notifyReschedule).not.toHaveBeenCalled();
    expect(sendBookingMessage).not.toHaveBeenCalled();
  });

  it("com a caixa marcada, o resultado da mensagem volta para a tela", async () => {
    undone("booking");
    vi.mocked(sendBookingMessage).mockResolvedValue("failed");
    expect(await undoRecent("e:1", true)).toMatchObject({ ok: true, data: { booking: "failed" } });
    expect(vi.mocked(undoAction).mock.calls[0]![3]).toBe(true);
    expect(sendBookingMessage).toHaveBeenCalledWith("t1", "a1");
  });

  it("aviso de cancelamento desligado em Ajustes: a tela fica sabendo que nada saiu", async () => {
    undone("off");
    expect(await undoRecent("e:1", true)).toMatchObject({ ok: true, data: { notice: "off", booking: null } });
    expect(notifyReschedule).not.toHaveBeenCalled();
    expect(sendBookingMessage).not.toHaveBeenCalled();
  });
});
