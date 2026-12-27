// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decide } from "../../.claude/hooks/guarda-producao.mjs";

const MIGRATION = "src/db/migrations/0999_x.sql";
const ctx = (files: string[] | null, branch = "claude/x", url?: string) => ({
  files: () => files,
  branch: () => branch,
  url,
});
const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } });

describe("trava de produção", () => {
  it.each([
    "gh pr merge 10 --squash",
    "gh api -X PUT repos/o/r/pulls/10/merge",
    "gh api -X PUT repos/o/r/pulls/10/ccr/auto_merge -f merge_method=squash",
    "git push origin main",
    "git push origin HEAD:main",
    "cd x && git -C y push origin main",
  ])("pede confirmação com migration: %s", (c) => {
    expect(decide(bash(c), ctx([MIGRATION]))).toBeTruthy();
    expect(decide(bash(c), ctx(["src/app/page.tsx"]))).toBeNull();
  });

  it("pede confirmação quando não consegue listar os arquivos", () => {
    expect(decide(bash("git push origin main"), ctx(null))).toBeTruthy();
  });

  it("push de outra branch passa; push simples estando na main não", () => {
    expect(decide(bash("git push -u origin claude/main-x"), ctx([MIGRATION]))).toBeNull();
    expect(decide(bash("git push"), ctx([MIGRATION], "main"))).toBeTruthy();
  });

  it("merge por ferramenta MCP", () => {
    const input = { tool_name: "mcp__github__merge_pull_request", tool_input: { pullNumber: 3 } };
    expect(decide(input, ctx([MIGRATION]))).toBeTruthy();
  });

  it("migrate só passa direto em banco local _test", () => {
    const local = "postgres://p:p@localhost:54331/assist_test";
    expect(decide(bash("pnpm db:migrate"), ctx([], "x", local))).toBeNull();
    expect(decide(bash(`DATABASE_URL=${local} pnpm db:migrate`), ctx([]))).toBeNull();
    expect(decide(bash("pnpm db:migrate"), ctx([], "x", "postgres://u:p@db.host:5432/railway"))).toBeTruthy();
    expect(decide(bash("railway run pnpm db:migrate"), ctx([], "x", local))).toBeTruthy();
  });
});
