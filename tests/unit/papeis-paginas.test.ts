// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canOpenPath } from "@/features/team/access";

/** Página escondida de um papel tem de conferir o papel no servidor: o menu sumir não basta (caso: Agendamento online). */
const ROUTES = ["financeiro", "agendamentos", "servicos", "produtos", "ajustes/whatsapp", "ajustes/mensagens", "pagamentos", "ajustes/agendamento", "ajustes/agenda-automatica", "ajustes/plano", "equipe", "planos"];

describe("páginas por papel", () => {
  it.each(ROUTES)("/%s chama requireTenantFor", (r) => {
    expect(readFileSync(`src/app/(app)/${r}/page.tsx`, "utf8")).toContain(`requireTenantFor("/${r}")`);
  });
  it("Agendamento online é só da dona", () => {
    for (const role of ["admin", "professional", "reception"] as const) expect(canOpenPath(role, "/ajustes/agendamento")).toBe(false);
  });
});
