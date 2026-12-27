// Trava de produção (PreToolUse). Merge na main publica no Railway e aplica as migrations,
// então merge/push na main com migration, e migrate fora do banco _test local, pedem a sua
// confirmação. Evita acidente; não é barreira contra quem quiser burlar.
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const MIGRATIONS = "src/db/migrations/";
const MERGE = /\bgh\s+pr\s+merge\b|\/pulls\/\d+\/(merge\b|ccr\/auto_merge)/;
const PUSH = /\bgit\b[^;&|\n]*\bpush\b/;
const PUSH_MAIN = /\bgit\b[^;&|\n]*\bpush\b[^;&|\n]*[\s:]main(?=$|[\s"';&|])/;
const MIGRATE = /\bdb:migrate\b|scripts[\\/]migrate\.mjs/;
const LOCAL_TEST = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1):\d+\/\w+_test$/;

/** Motivo para pedir confirmação, ou null para seguir. */
export function decide({ tool_name = "", tool_input = {} }, ctx) {
  const command = String(tool_input.command ?? "");

  if (MIGRATE.test(command)) {
    const inline = command.match(/DATABASE_URL\s*=\s*["']?([^"'\s;]+)/)?.[1];
    const url = inline ?? ctx.url;
    if (/\brailway\b|\.env/.test(command) || (url && !LOCAL_TEST.test(url)))
      return "Este comando roda migrations fora do banco _test local (pode ser produção).";
  }

  const mcpMerge = /^mcp__.*(merge_pull_request|auto_merge)/.test(tool_name);
  const merge = mcpMerge || MERGE.test(command);
  const push = PUSH_MAIN.test(command) || (PUSH.test(command) && ctx.branch() === "main");
  if (!merge && !push) return null;

  const pr =
    tool_input.pullNumber ??
    tool_input.pull_number ??
    command
      .match(/\/pulls\/(\d+)|\bgh\s+pr\s+merge\s+(\d+)/)
      ?.slice(1)
      .find(Boolean);
  const files = ctx.files(merge ? pr : undefined);
  if (!files) return "Não consegui conferir se há migration. Merge na main vai para produção.";
  const found = files.filter((f) => f.startsWith(MIGRATIONS));
  if (!found.length) return null;
  return `Vai para produção e aplica migration no deploy: ${found.map((f) => f.slice(MIGRATIONS.length)).join(", ")}.`;
}

function context(cwd) {
  const run = (bin, args) => {
    try {
      return execFileSync(bin, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20_000 });
    } catch {
      return null;
    }
  };
  const lines = (out) => (out === null ? null : out.split("\n").filter(Boolean));
  return {
    url: process.env.DATABASE_URL,
    branch: () => run("git", ["branch", "--show-current"])?.trim() ?? "",
    files: (pr) => {
      if (pr)
        return lines(
          run("gh", [
            "api",
            `repos/{owner}/{repo}/pulls/${Number(pr)}/files?per_page=100`,
            "--paginate",
            "--jq",
            ".[].filename",
          ]),
        );
      run("git", ["fetch", "-q", "origin", "main"]);
      return lines(run("git", ["diff", "--name-only", "origin/main...HEAD"]));
    },
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const reason = decide(input, context(input.cwd || process.cwd()));
  if (reason)
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "ask",
          permissionDecisionReason: reason,
        },
      }),
    );
}
