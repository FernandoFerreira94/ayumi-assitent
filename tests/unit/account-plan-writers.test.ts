// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
/** Escrita de `tenants.plan` pelo Drizzle ou em SQL. */
const WRITES_PLAN = /update\(tenants\)\s*\.set\(\{[^}]*\bplan\b|update\s+tenants\s+(?:\w+\s+)?set\s[^`;]*\bplan\s*=/i;

describe("plano da conta (Individual ou Empresa)", () => {
  it("só o admin e o pagamento confirmado escrevem: nenhuma outra parte do código muda tenants.plan", () => {
    const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    const writers = files.filter((f) => WRITES_PLAN.test(readFileSync(join(SRC, f), "utf8")));
    expect(writers.map((f) => relative(SRC, join(SRC, f)).split(sep).join("/")).sort()).toEqual([
      "features/admin/account-plan-core.ts",
      // syncAccountPlan: o plano segue o que o Mercado Pago confirmou como pago; nunca uma troca de graça
      "features/billing/apply.ts",
    ]);
  });
});
