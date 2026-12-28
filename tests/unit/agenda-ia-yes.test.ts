import { describe, expect, it } from "vitest";
import { isPlainYes } from "@/features/agenda-ia/yes";

describe("'sim' puro", () => {
  it.each(["sim", "Sim!", "pode confirmar", "isso", "ok", "fechado", "👍", "pode ser", "sim, por favor"])("aceita %s", (t) =>
    expect(isPlainYes(t)).toBe(true),
  );
  it.each(["sim, mas às 16h", "ok, e quanto custa?", "não", "sim?", "", "  ", "pode cancelar", "sim mas não nesse dia"])("recusa %s", (t) =>
    expect(isPlainYes(t)).toBe(false),
  );
});
