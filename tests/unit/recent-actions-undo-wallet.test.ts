// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setStatus } from "@/features/appointments/core";
import { findRawAction } from "@/features/recent-actions/store";
import { groupActions, type ActionEvent, type ApptState } from "@/features/recent-actions/rules";
import { undoAction } from "@/features/recent-actions/undo";
import { ok } from "@/lib/errors";

vi.mock("@/features/appointments/core", () => ({
  afterPaymentChange: vi.fn(),
  depositPending: vi.fn(),
  moveAppointment: vi.fn(),
  setPayment: vi.fn(),
  setStatus: vi.fn(),
}));
vi.mock("@/features/recent-actions/store", () => ({ findRawAction: vi.fn(), busySpans: async () => [] }));
vi.mock("@/features/appointment-history/store", () => ({ professionalNames: async () => new Map() }));
vi.mock("@/features/blocks/core", () => ({ lockTenant: vi.fn() }));

const at = new Date("2026-12-20T09:00:00-03:00");
const startsAt = new Date("2026-12-24T10:00:00-03:00");
const endsAt = new Date("2026-12-24T11:00:00-03:00");

const state = (status: ApptState["status"]): ApptState => ({
  id: "A1",
  clientId: "C1",
  clientName: "Ana",
  hasPhone: false,
  serviceId: "S1",
  serviceName: "Gel",
  professionalId: null,
  startsAt,
  endsAt,
  blockedUntil: endsAt,
  status,
  lastEventId: 1,
  lastToldAt: null,
  depositRequestedCents: null,
  paidCents: 0,
  viaLink: false,
  creditSpent: false,
});
const event = (o: Partial<ActionEvent>): ActionEvent => ({
  id: 1,
  appointmentId: "A1",
  kind: "created",
  authorKind: "staff",
  authorUserId: "u1",
  authorName: "Carla",
  fromStartsAt: null,
  toStartsAt: startsAt,
  fromProfessionalId: null,
  toProfessionalId: null,
  fromStatus: null,
  toStatus: "pending_confirmation",
  createdAt: at,
  ...o,
});

/** Transação de mentira: toda consulta volta vazia */
const query: unknown = new Proxy(() => query, {
  get: (_, key) => (key === "then" ? (done: (rows: unknown[]) => void) => done([]) : query),
});
const tx = { select: () => query, transaction: (fn: (sp: unknown) => unknown) => fn(tx) } as never;
const me = { tenantId: "t1", userId: "u1", role: "owner", professionalId: null } as const;

const undo = (status: ApptState["status"], e: Partial<ActionEvent>) => {
  vi.mocked(findRawAction).mockResolvedValue({ action: groupActions([event(e)], [])[0]!, state: state(status) });
  return undoAction(tx, me, "e:1", false, new Date(at.getTime() + 60_000));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(setStatus).mockResolvedValue(ok({ wallet: { toCredit: 3000, retained: 0, sessionBack: false, late: false } }));
});

describe("Desfazer que cancela diz para onde foi o dinheiro, como o botão Cancelar", () => {
  it("desfazer Marcou", async () => {
    const r = await undo("pending_confirmation", {});
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.data.message).toMatch(/^Agendamento de Ana cancelado\. R\$\s30,00 virou crédito do cliente$/);
  });

  it("desfazer a reabertura volta para cancelado", async () => {
    const r = await undo("pending_confirmation", { kind: "reopened", fromStatus: "cancelled" });
    expect(r.ok && r.data.message).toContain("virou crédito do cliente");
  });

  it("crédito já usado: recusa com o motivo e não mexe no horário", async () => {
    vi.mocked(findRawAction).mockResolvedValue({
      action: groupActions([event({ kind: "cancelled", fromStatus: "confirmed", toStatus: "cancelled" })], [])[0]!,
      state: { ...state("cancelled"), creditSpent: true },
    });
    const r = await undoAction(tx, me, "e:1", false, new Date(at.getTime() + 60_000));
    expect(r).toMatchObject({ ok: false, code: "CREDIT_SPENT" });
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("sem dinheiro a mensagem não muda", async () => {
    vi.mocked(setStatus).mockResolvedValue(ok({ wallet: null }));
    const r = await undo("pending_confirmation", {});
    expect(r.ok && r.data.message).toBe("Agendamento de Ana cancelado");
  });
});
