import { describe, expect, it } from "vitest";
import { nudgeKind } from "@/features/wallet/package-nudge-rules";

const base = { left: 3, lastUseOn: "2026-10-01", soldOn: "2026-09-01", expiresOn: null, lastNudgeOn: null };
const today = "2026-12-07";

describe("nudgeKind", () => {
  it("sem sessões sobrando não avisa", () => expect(nudgeKind({ ...base, left: 0 }, today)).toBeNull());
  it("vence em 10 dias → expiring", () => expect(nudgeKind({ ...base, expiresOn: "2026-12-17" }, today)).toBe("expiring"));
  it("vence em exatos 15 dias → expiring", () => expect(nudgeKind({ ...base, expiresOn: "2026-12-22" }, today)).toBe("expiring"));
  it("40 dias sem uso e vence em 60 → idle", () =>
    expect(nudgeKind({ ...base, lastUseOn: "2026-10-28", expiresOn: "2027-02-05" }, today)).toBe("idle"));
  it("usou há 10 dias e vence longe → null", () =>
    expect(nudgeKind({ ...base, lastUseOn: "2026-11-27", expiresOn: "2027-06-01" }, today)).toBeNull());
  it("sem uso conta a partir da venda", () => {
    expect(nudgeKind({ ...base, lastUseOn: null, soldOn: "2026-10-01" }, today)).toBe("idle");
    expect(nudgeKind({ ...base, lastUseOn: null, soldOn: "2026-11-20" }, today)).toBeNull();
  });
  it("avisado há 20 dias → null", () => expect(nudgeKind({ ...base, lastNudgeOn: "2026-11-17" }, today)).toBeNull());
  it("avisado há 30 dias volta a valer", () => expect(nudgeKind({ ...base, lastNudgeOn: "2026-11-07" }, today)).toBe("idle"));
  it("vencido → null", () => expect(nudgeKind({ ...base, expiresOn: "2026-12-06" }, today)).toBeNull());
});
