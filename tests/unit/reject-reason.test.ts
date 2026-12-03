import { describe, expect, it } from "vitest";
import { REJECT_TEXT, rejectReason } from "@/features/payments/reject-reason";

describe("motivo do cartão recusado", () => {
  it("agrupa os códigos do Mercado Pago em poucos motivos que a cliente entende", () => {
    expect(rejectReason("cc_rejected_insufficient_amount")).toBe("funds");
    expect(rejectReason("insufficient_amount")).toBe("funds");
    expect(rejectReason("cc_rejected_bad_filled_security_code")).toBe("data");
    expect(rejectReason("required_call_for_authorize")).toBe("authorize");
    expect(rejectReason("cc_rejected_card_disabled")).toBe("blocked");
    expect(rejectReason("cc_rejected_duplicated_payment")).toBe("duplicate");
    expect(rejectReason("cc_rejected_high_risk")).toBe("generic");
    expect(rejectReason(undefined)).toBe("generic");
    expect(REJECT_TEXT.funds).toMatch(/limite/);
  });
});
