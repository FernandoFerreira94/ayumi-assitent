// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "../../src");

/** Funções que mudam o horário, por módulo: quem as chama numa transação precisa dizer quem fez. */
const WRITES: Record<string, string[]> = {
  "features/appointments/core": ["insertAppointment", "setStatus", "moveAppointment", "editAppointment", "editDetails", "autoConcludePast"],
  "features/consumption/conclude": ["concludeWithProducts"],
  "features/team/core": ["deactivateProfessional"],
  "features/deposit-proofs/core": ["acceptProof"],
  "features/public-booking/approval": ["approvePublicBooking", "refusePublicBooking"],
  "features/fixed-slots/core": ["bookAll", "createFixedSlot", "updateFixedSlot", "endFixedSlot", "resolveMiss"],
  "features/recent-actions/undo": ["undoAction"],
};

const AUTHOR = /staffAuthor\(|CLIENT_LINK|CLIENT_WHATSAPP|SYSTEM|\bAI\b/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : [],
  );

/** O arquivo importa (por `@/` ou caminho relativo) alguma função que muda o horário? */
function writes(file: string, code: string) {
  return [...code.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)].some(([, names, from]) => {
    const target = from!.startsWith("@/") ? join(SRC, from!.slice(2)) : resolve(dirname(file), from!);
    const fns = WRITES[relative(SRC, target).replaceAll("\\", "/")];
    return !!fns && names!.split(",").some((n) => fns.includes(n.trim().split(/\s+as\s+/)[0]!));
  });
}

describe("todo caminho que muda o horário diz quem fez", () => {
  it("quem abre a transação informa o autor", () => {
    const callers = sources(join(SRC, "features")).filter((f) => {
      const code = readFileSync(f, "utf8");
      return code.includes("withTenant(") && writes(f, code);
    });
    // Trava contra o teste passar por não achar nada
    expect(callers.length).toBeGreaterThanOrEqual(10);
    const missing = callers
      .filter((f) => !AUTHOR.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f).replaceAll("\\", "/"));
    expect(missing).toEqual([]);
  });
});
