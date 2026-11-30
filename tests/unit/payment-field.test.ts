import { describe, expect, it } from "vitest";
import { centsToField, fieldToCents } from "@/features/appointments/PaymentFields";

describe("campo do sinal", () => {
  it("centavos viram o mesmo texto da máscara e voltam iguais", () => {
    expect(centsToField(3000)).toBe("30,00");
    expect(centsToField(123456)).toBe("1.234,56");
    expect(fieldToCents(centsToField(123456))).toBe(123456);
    expect(fieldToCents("30,00")).toBe(3000);
  });
});
