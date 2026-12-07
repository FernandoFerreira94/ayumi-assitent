import { describe, expect, it } from "vitest";
import { packageBalanceText, packageNudgeText } from "@/features/wallet/package-text";

const base = { firstName: "Ana", packageName: "Limpeza de pele", used: 3, total: 6 };

describe("packageBalanceText", () => {
  it("com validade e próxima sessão", () => {
    expect(
      packageBalanceText({ ...base, expiresOn: "2027-02-12", next: { date: "2026-12-10", time: "14:00" } }),
    ).toBe("Ana, seu pacote Limpeza de pele: 3 de 6 sessões usadas, restam 3. Vale até 12/02. Próxima sessão: 10/12 às 14h.");
  });
  it("sem validade e sem próxima termina em restam", () => {
    expect(packageBalanceText({ ...base, expiresOn: null, next: null })).toBe(
      "Ana, seu pacote Limpeza de pele: 3 de 6 sessões usadas, restam 3.",
    );
  });
  it("hora com minutos", () => {
    expect(packageBalanceText({ ...base, expiresOn: null, next: { date: "2026-12-10", time: "14:30" } })).toContain(
      "às 14h30.",
    );
  });
  it("tudo usado", () => {
    expect(packageBalanceText({ ...base, used: 6, expiresOn: null, next: null })).toBe(
      "Ana, seu pacote Limpeza de pele: todas as 6 sessões foram usadas.",
    );
  });
});

describe("packageNudgeText", () => {
  it("plural", () => {
    expect(packageNudgeText({ firstName: "Ana", packageName: "Limpeza de pele", left: 3, expiresOn: "2027-02-12" })).toBe(
      "Ana, você ainda tem 3 sessões de Limpeza de pele com a gente, válidas até 12/02. Quer marcar? 💜",
    );
  });
  it("singular", () => {
    expect(packageNudgeText({ firstName: "Ana", packageName: "Limpeza de pele", left: 1, expiresOn: null })).toContain(
      "1 sessão de",
    );
  });
});
