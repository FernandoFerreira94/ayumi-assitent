import { afterEach, describe, expect, it, vi } from "vitest";
import { reportBillingProblem } from "@/features/billing/alert";

const notifyOwner = vi.hoisted(() => vi.fn());
vi.mock("@/features/admin/notify-owner", () => ({ notifyOwner }));

const ID = "11111111-1111-4111-8111-111111111111";

describe("reportBillingProblem", () => {
  afterEach(() => vi.restoreAllMocks());

  it("loga sempre, só com o id da linha, e avisa o admin uma vez por linha", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn().mockResolvedValue(undefined);
    await reportBillingProblem("billing_authorization_on_expired", ID, send);
    await reportBillingProblem("billing_authorization_on_expired", ID, send);
    expect(errors).toHaveBeenCalledTimes(2);
    expect(JSON.parse(errors.mock.calls[0][0] as string)).toMatchObject({ msg: "billing_authorization_on_expired", subscription: ID });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].body).toContain(ID);
  });

  it("aviso que falha não sobe e é tentado de novo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const send = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(undefined);
    await expect(reportBillingProblem("billing_authorization_not_ours", ID, send)).resolves.toBeUndefined();
    await reportBillingProblem("billing_authorization_not_ours", ID, send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("nenhum canal entregou (sem lançar): tenta de novo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    notifyOwner
      .mockResolvedValueOnce({ ntfy: false, pushed: false })
      .mockResolvedValue({ ntfy: true, pushed: false });
    for (let i = 0; i < 3; i++) await reportBillingProblem("billing_authorization_not_applied", ID);
    expect(notifyOwner).toHaveBeenCalledTimes(2);
  });
});
