import { describe, expect, it } from "vitest";
import { planLabel, summarizeUsage, type UsageRow } from "@/features/admin/usage-rules";

const NOW = new Date("2026-11-16T15:00:00Z");
const DAY = 86_400_000;
const row = (p: Partial<UsageRow>): UsageRow => ({
  tenantId: "t",
  salonName: "S",
  ownerName: null,
  createdAt: NOW,
  lastSeenAt: null,
  whatsapp: false,
  plan: "individual",
  clients: 0,
  apptsMonth: 0,
  apptsCreatedMonth: 0,
  systemMsgsMonth: 0,
  phoneMsgsMonth: 0,
  failedMsgsMonth: 0,
  msgsInMonth: 0,
  ...p,
});

describe("summarizeUsage", () => {
  it("ativo = usou em até 7 dias; média de mensagens só entre os ativos", () => {
    const s = summarizeUsage(
      [
        row({ lastSeenAt: new Date(NOW.getTime() - DAY), whatsapp: true, apptsMonth: 10, apptsCreatedMonth: 4, systemMsgsMonth: 100 }),
        row({ lastSeenAt: new Date(NOW.getTime() - 7 * DAY), systemMsgsMonth: 50 }),
        row({ lastSeenAt: new Date(NOW.getTime() - 8 * DAY), systemMsgsMonth: 999 }),
        row({}),
      ],
      NOW,
    );
    expect(s).toEqual({ salons: 4, active7: 2, whatsapp: 1, apptsMonth: 10, apptsCreatedMonth: 4, systemMsgsMonth: 1149, phoneMsgsMonth: 0, msgsPerActive: 75 });
  });

  it("sem salão ativo, média é null", () => {
    expect(summarizeUsage([row({})], NOW).msgsPerActive).toBeNull();
  });
});

describe("plano na lista do /admin", () => {
  it("mostra Individual ou Empresa", () => {
    expect(planLabel("individual")).toBe("Individual");
    expect(planLabel("empresa")).toBe("Empresa");
  });
});
